#!/usr/bin/env node
/*
  就地更新（免打包、免解压）。

  改完源码后不用再出 188 MB 的 zip：把当前的 `electron/` + `dist/` 打成 app.asar，
  直接覆盖到已安装目录的 `resources/app.asar`，重启工具即可生效。

  用法：
    node scripts/deploy-local.mjs                      # 自动找安装目录，只打包 + 打印计划（dry-run）
    node scripts/deploy-local.mjs --apply              # 真的覆盖（会先备份旧 asar）
    node scripts/deploy-local.mjs --apply --restart    # 覆盖后重新拉起工具（会先结束正在跑的进程）
    node scripts/deploy-local.mjs --target "D:\\x\\goblin-armor-v0.21.2-win32-x64" --apply

  约定：
    · 只碰 `resources/app.asar`，不碰 exe / locales / resources 里其它文件
    · 覆盖前把旧 asar 备份成 `app.asar.bak-<时间戳>`，回滚就是把它改回来
    · dist 不存在时报错（先 npm run build），避免把空前端塞进去
*/

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const argOf = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] || "" : "";
};

const APPLY = has("--apply");
const RESTART = has("--restart");
const EXE = "goblin-armor.exe";

function say(m) {
  console.log("[deploy] " + m);
}

/** 正在运行的 goblin-armor.exe → 它的目录 */
function runningInstallDir() {
  try {
    const out = execFileSync(
      "powershell",
      ["-NoProfile", "-Command", "Get-CimInstance Win32_Process -Filter \"Name='goblin-armor.exe'\" | Select-Object -ExpandProperty ExecutablePath"],
      { encoding: "utf8", windowsHide: true, timeout: 15000 },
    );
    const first = String(out || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0];
    return first ? path.dirname(first) : "";
  } catch {
    return "";
  }
}

/** ~/Downloads/download 下版本号最大的解压目录 */
function newestDownloadDir() {
  const base = path.join(os.homedir(), "Downloads", "download");
  let names = [];
  try {
    names = fs.readdirSync(base, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return "";
  }
  const cands = names
    .filter((n) => /^goblin-armor-v\d/.test(n))
    .map((n) => ({ n, v: (n.match(/v(\d+(?:\.\d+)*)/) || [])[1] || "0" }))
    .sort((a, b) => {
      const pa = a.v.split(".").map(Number);
      const pb = b.v.split(".").map(Number);
      for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const d = (pb[i] || 0) - (pa[i] || 0);
        if (d) return d;
      }
      return 0;
    });
  for (const c of cands) {
    const dir = path.join(base, c.n);
    if (fs.existsSync(path.join(dir, EXE))) return dir;
  }
  return "";
}

function validInstallDir(dir) {
  return !!dir && fs.existsSync(path.join(dir, EXE)) && fs.existsSync(path.join(dir, "resources"));
}

/** 组装 asar 源目录：仓库的 electron/ + dist/ + package.json */
function stageAsar() {
  if (!fs.existsSync(path.join(root, "dist", "index.html"))) {
    throw new Error("缺 dist/index.html —— 先跑 npm run build（或 vite build）再就地更新");
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-asar-"));
  for (const rel of ["electron", "dist", "check-wb.cjs", "LICENSE"]) {
    const from = path.join(root, rel);
    if (!fs.existsSync(from)) continue;
    fs.cpSync(from, path.join(tmp, rel), { recursive: true });
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  // app.asar 里的 package.json 只留 Electron 需要的字段，别把 devDependencies 塞进去
  const slim = {
    name: pkg.name,
    productName: pkg.productName,
    version: pkg.version,
    description: pkg.description,
    main: pkg.main,
    author: pkg.author,
    license: pkg.license,
    type: pkg.type,
  };
  fs.writeFileSync(path.join(tmp, "package.json"), JSON.stringify(slim, null, 2) + "\n", "utf8");
  return tmp;
}

function main() {
  let target = argOf("--target") || runningInstallDir() || newestDownloadDir();
  if (!validInstallDir(target)) {
    throw new Error(
      "找不到安装目录（需要一个含 " + EXE + " 与 resources\\ 的目录）。用 --target <目录> 指定。",
    );
  }
  target = path.resolve(target);
  const asarPath = path.join(target, "resources", "app.asar");
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const backup = asarPath + ".bak-" + stamp;

  say("安装目录：" + target);
  say("目标 asar：" + asarPath + (fs.existsSync(asarPath) ? "（" + (fs.statSync(asarPath).size / 1024 / 1024).toFixed(1) + " MB）" : "（不存在）"));

  const staged = stageAsar();
  const built = path.join(os.tmpdir(), "goblin-app-" + stamp + ".asar");
  say("打包：" + staged + " → " + built);
  // Windows 上 npx 是 .cmd，直接 execFileSync("npx") 会 ENOENT；用 shell 解析
  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  execFileSync(npx, ["--yes", "@electron/asar", "pack", staged, built], {
    stdio: "inherit",
    windowsHide: true,
    shell: process.platform === "win32",
  });
  const size = fs.statSync(built).size;
  say("新 asar：" + (size / 1024 / 1024).toFixed(1) + " MB");

  if (!APPLY) {
    say("dry-run：加 --apply 才会覆盖（会先备份旧 asar）");
    say("预览产物：" + built);
    return;
  }

  const running = runningInstallDir() === target;
  if (running && !RESTART) {
    throw new Error("工具正在从这个目录运行，先关掉它再加 --apply（或加 --restart 让我结束+重启）");
  }
  if (running && RESTART) {
    say("结束正在运行的 goblin-armor（3 个进程）...");
    try {
      execFileSync("taskkill", ["/IM", EXE, "/F"], { stdio: "ignore", windowsHide: true });
      execFileSync("powershell", ["-NoProfile", "-Command", "Start-Sleep -Milliseconds 800"], { stdio: "ignore", windowsHide: true });
    } catch {
      /* 没进程时 taskkill 返回非 0，忽略 */
    }
  }

  if (fs.existsSync(asarPath)) {
    fs.copyFileSync(asarPath, backup);
    say("旧 asar 已备份：" + path.basename(backup));
  }
  fs.copyFileSync(built, asarPath);
  say("已覆盖：" + asarPath);

  if (RESTART) {
    /*
      Windows 上不能直接 spawn GUI exe：从非交互会话（比如工具链的 bash）启动 Electron，
      窗口创建会失败 → 触发 window-all-closed → app.quit()，表现为「启动即退、退出码 0」。
      交给 explorer 代理，等于用户双击，落在交互桌面上。
    */
    const exePath = path.join(target, EXE);
    say("重新拉起（explorer 代理）：" + exePath);
    if (process.platform === "win32") {
      // explorer.exe 无论成功与否都返回 1，别让它把整条部署判成失败
      try {
        execFileSync("explorer.exe", [exePath], { windowsHide: false });
      } catch {
        /* explorer 的退出码不可信，忽略 */
      }
    } else {
      spawn(exePath, [], { detached: true, stdio: "ignore" }).unref();
    }
  } else {
    say("启动（或重启）" + EXE + " 即可看到新版本。");
  }
  say("回滚：把 " + path.basename(backup) + " 改名回 app.asar");
}

try {
  main();
} catch (e) {
  console.error("[deploy] 失败：" + String((e && e.message) || e));
  process.exit(1);
}
