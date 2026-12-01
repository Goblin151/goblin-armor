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
const outDir = path.join(root, "release");
const appName = "哥布林破甲";

process.env.ELECTRON_MIRROR = process.env.ELECTRON_MIRROR || "https://npmmirror.com/mirrors/electron/";
process.env.npm_config_electron_mirror = process.env.ELECTRON_MIRROR;

const { packager } = await import("@electron/packager");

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
  asar: true,
  prune: true,
  name: appName,
  appVersion: pkg.version,
  buildVersion: pkg.version,
  executableName: platform === "win32" ? appName : "goblin-v02",
  icon: path.join(root, "build", platform === "win32" ? "icon.ico" : "icon.png"),
  // 逐个放，避免出现 resources/resources 这种多套一层的目录结构
  extraResource: [
    path.join(root, "resources", "prompts"),
    path.join(root, "resources", "codex-skills"),
    path.join(root, "resources", "prompt-manifest.json"),
    // v0.3：原版 8 个 PowerShell 脚本 + dsh-purge-kit（插件本体）
    path.join(root, "resources", "install.ps1"),
    path.join(root, "resources", "install-claude.ps1"),
    path.join(root, "resources", "install-cursor.ps1"),
    path.join(root, "resources", "install-doubao.ps1"),
    path.join(root, "resources", "install-dsh.ps1"),
    path.join(root, "resources", "install-dsh-purge.ps1"),
    path.join(root, "resources", "install-opencode.ps1"),
    path.join(root, "resources", "install-workbuddy.ps1"),
    path.join(root, "resources", "install-zcode.ps1"),
    path.join(root, "resources", "kit"),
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
  win32metadata: { CompanyName: "Goblin Armor Project", FileDescription: "哥布林破甲 v0.2", ProductName: appName },
  quiet: false,
});

for (const dir of paths) {
  console.log("已生成：" + dir);
  const zip = dir + ".zip";
  try {
    fs.rmSync(zip, { force: true });
    execFileSync("zip", ["-qr", zip, path.basename(dir)], { cwd: path.dirname(dir) });
    const mb = (fs.statSync(zip).size / 1024 / 1024).toFixed(1);
    console.log("压缩包：" + zip + " (" + mb + " MB)");
  } catch (e) {
    console.warn("压缩失败（可手动 zip）：" + e.message);
  }
}