#!/usr/bin/env node
/*
  便携版打包。

  不用 electron-builder：它打 Windows 目标要在 Linux 上装 wine，这里只需要
  「electron 运行时 + 我们的 app.asar + resources」，@electron/packager 正好够用，
  产物就是双击即用的目录（再压成 zip）。

  用法：
    node scripts/pack.mjs win32 x64
    node scripts/pack.mjs linux x64
    node scripts/pack.mjs darwin arm64
*/
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const [platform = process.platform === "win32" ? "win32" : process.platform, arch = "x64"] = process.argv.slice(2);

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
// 每个版本单独一个输出目录，避免新版把旧包覆盖掉、事后分不清手上这个是什么版本
const outDir = path.join(root, "release", (process.env.PLAIN_PACK === "1" ? "plain-v" : "v") + pkg.version);
// 命名规范见 docs/NAMING.md：对外一律 ASCII slug，中文只出现在展示名（窗口标题 / 资源段）
const slug = "goblin-armor";// 产物目录 / 压缩包 / exe 名
const appName = "哥布林破甲";// 展示名：窗口标题、托盘、Windows 资源段 ProductName

process.env.ELECTRON_MIRROR = process.env.ELECTRON_MIRROR || "https://npmmirror.com/mirrors/electron/";
process.env.npm_config_electron_mirror = process.env.ELECTRON_MIRROR;

const { packager } = await import("@electron/packager");

// PLAIN_PACK=1：不打图标、不改版本资源、不用 asar。
// 用来排查「exe 一启动就 0x80000003」这类崩溃——变量只剩代码本身。
const PLAIN = process.env.PLAIN_PACK === "1";

if (!fs.existsSync(path.join(root, "dist", "index.html"))) {
  console.error("缺少 dist/index.html，先跑 npm run build");
  process.exit(1);
}

const paths = await packager({
  ...(process.env.ELECTRON_ZIP_DIR ? { electronZipDir: process.env.ELECTRON_ZIP_DIR } : {}),
  dir: root,
  out: outDir,
  platform,
  arch,
  overwrite: true,
  asar: PLAIN ? false : true,
  prune: true,
  name: slug,
  appVersion: pkg.version,
  buildVersion: pkg.version,
  executableName: slug,
  ...(PLAIN ? {} : { icon: path.join(root, "build", platform === "win32" ? "icon.ico" : "icon.png") }),
  // 逐个放，避免出现 resources/resources 这种多套一层的目录结构
  extraResource: [
    path.join(root, "resources", "prompts"),
    path.join(root, "resources", "codex-skills"),
    // 桌面 v4.4 的技能集：codex / claude / zcode / workbuddy 都按 -SkillsSource codex-skills-v4 下发
    path.join(root, "resources", "codex-skills-v4"),
    path.join(root, "resources", "prompt-manifest.json"),
    path.join(root, "resources", "skill-categories.json"),
    // v0.3：原版 8 个 PowerShell 脚本 + dsh-purge-kit（插件本体）
    path.join(root, "resources", "install.ps1"),
    path.join(root, "resources", "install-claude.ps1"),
    path.join(root, "resources", "install-cursor.ps1"),
    path.join(root, "resources", "install-dsh.ps1"),
    path.join(root, "resources", "install-dsh-purge.ps1"),
    path.join(root, "resources", "install-opencode.ps1"),
    path.join(root, "resources", "install-workbuddy.ps1"),
    path.join(root, "resources", "install-zcode.ps1"),
    path.join(root, "resources", "dsh-purge-kit"),
    path.join(root, "resources", "dsh-lazy-pack-v5"),
    path.join(root, "resources", "scripts"),
    path.join(root, "assets", "icon.png"),
  ],
  ignore: [
    /^\/src/,
    /^\/node_modules/,
    /^\/resources/,
    /^\/assets/,
    /^\/build/,
    /^\/index\.html/,
    /^\/vite\.config\.ts/,
    /^\/tsconfig\.json/,
    /^\/README\.md/,
    /^\/CHANGELOG\.md/,
    /^\/package-lock\.json/,
    /^\/tests/,
    /^\/docs/,
    /^\/recon/,
    /^\/release/,
    /^\/dist\/assets\/.*\.map$/,
    /^\/scripts/,
    /^\/\.git/,
    /^\/\.shots/,
    /^\/node_modules\/\.cache/,
    /^\/release\/.*\.zip$/,
  ],
  appCopyright: "Goblin Armor Project",
  win32metadata: PLAIN ? undefined : { CompanyName: "Goblin Armor Project", FileDescription: appName + " v" + pkg.version, ProductName: appName },
  quiet: false,
});

for (const rawDir of paths) {
  // @electron/packager 输出 <slug>-<platform>-<arch>，这里补上版本号：
  // goblin-armor-v0.1.0-win32-x64/ 与同名 .zip，解压后一眼能看出是哪个版本
  const dirSuffix = "-" + platform + "-" + arch;
  const dir = path.join(path.dirname(rawDir), slug + "-v" + pkg.version + dirSuffix);
  if (dir !== rawDir) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.renameSync(rawDir, dir);
  }
  console.log("已生成：" + dir);
  const zip = dir + ".zip";
  try {
    fs.rmSync(zip, { force: true });
    if (process.platform === "win32") {
      // Windows 上没有 zip 命令，用系统自带压缩
      execFileSync(
        "powershell",
        ["-NoProfile", "-Command", `Compress-Archive -LiteralPath '${dir}' -DestinationPath '${zip}' -Force`],
        { stdio: "inherit" },
      );
    } else {
      execFileSync("zip", ["-qr", zip, path.basename(dir)], { cwd: path.dirname(dir) });
    }
    const mb = (fs.statSync(zip).size / 1024 / 1024).toFixed(1);
    console.log("压缩包：" + zip + " (" + mb + " MB)");
  } catch (e) {
    console.warn("压缩失败（可手动压缩）：" + e.message);
  }
}

/*
  路径长度警告。

  实测：同一份 exe，放在 104 字符的深路径下启动即崩（0x80000003，崩在 Electron
  初始化的代码段），复制到 34 字符的短路径就正常。Windows 的 260 字符限制 Electron
  默认不开长路径支持，而它内部会拼 userData / 缓存 / asar 路径，叠加就超了。

  所以产物不要留在 release/ 深层目录里直接跑，解压到 C:\ 或桌面。
*/
const sample = path.join(outDir, slug + "-v" + pkg.version + "-" + platform + "-" + arch, slug + (platform === "win32" ? ".exe" : ""));
if (sample.length > 90) {
  console.log("");
  console.log("⚠ 产物路径偏长（" + sample.length + " 字符）：");
  console.log("  " + sample);
  console.log("  Electron 在长路径下可能一启动就崩（0x80000003），崩在初始化阶段、没有界面。");
  console.log("  运行前请把整个目录复制到短路径，例如 C:\\" + appName + "\\ 或桌面。");
}