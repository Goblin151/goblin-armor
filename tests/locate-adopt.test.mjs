import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { locateTarget } = require("../electron/engine/locate.cjs");
const { createEngine } = require("../electron/engine/index.cjs");

/**
 * 客户端定位 + 自动采用。
 *
 * 出过的事：客户端装在非默认位置（虚拟机、便携版、国内版数据目录叫 .workbuddy 而不是
 * .workbuddy-ai、Codex 被 CODEX_HOME 指到别的盘）时，工具只会照着默认路径找，
 * 找不到就只剩「手动选择文件」一条路 —— 每次装一台机器都要手点。
 *
 * 这里锁三件事：
 *   1 定位器从 环境变量 / 注册表 / 快捷方式 / 进程 / 便携目录 反推出数据目录
 *   2 默认注入点不存在、探测候选存在时，引擎**自动采用**，不需要用户点
 *   3 用户显式定位过的不被覆盖
 */

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "goblin-locate-"));
}

function makeEngine(home, resourcesDir) {
  return createEngine({
    userData: path.join(home, "userData"),
    resourcesDir,
    home,
    platform: "win32",
    env: { HOME: home, USERPROFILE: home, APPDATA: path.join(home, "AppData/Roaming"), LOCALAPPDATA: path.join(home, "AppData/Local") },
  });
}

test("定位：环境变量 + 默认目录 + 注册表 InstallLocation 都能命中数据目录", () => {
  const root = tmp();
  const home = path.join(root, "home");
  const dataDir = path.join(home, ".workbuddy");
  fs.mkdirSync(path.join(dataDir, "memory"), { recursive: true });
  fs.writeFileSync(path.join(dataDir, "MEMORY.md"), "# 记忆\n", "utf8");

  const appDir = path.join(root, "Programs", "WorkBuddy");
  fs.mkdirSync(path.join(appDir, "cli"), { recursive: true });
  fs.writeFileSync(path.join(appDir, "WorkBuddy.exe"), "MZ", "utf8");
  fs.writeFileSync(path.join(appDir, "cli", "product.json"), JSON.stringify({ dataFolderName: ".workbuddy" }), "utf8");

  const located = locateTarget({
    targetId: "workbuddy-cn",
    home,
    env: { HOME: home },
    platform: "win32",
    windows: { registry: [{ name: "WorkBuddy 5.12.3", location: appDir, icon: "" }], shortcuts: [], processes: {} },
  });

  assert.equal(located.installed, true, JSON.stringify(located));
  assert.equal(located.exe.toLowerCase().endsWith("workbuddy.exe"), true);
  const dirs = located.dataDirs.map((d) => d.dir);
  assert.ok(dirs.includes(path.normalize(dataDir)), "默认数据目录应被识别：" + JSON.stringify(dirs));
  assert.ok(located.pointCandidates.some((c) => c.exists && /MEMORY\.md$/i.test(c.path)));
});

test("定位：CODEX_HOME 指到别的盘时按环境变量走", () => {
  const root = tmp();
  const home = path.join(root, "home");
  const codexHome = path.join(root, "D-drive", ".codex");
  fs.mkdirSync(codexHome, { recursive: true });
  fs.writeFileSync(path.join(codexHome, "config.toml"), "", "utf8");

  const located = locateTarget({
    targetId: "codex",
    home,
    env: { HOME: home, CODEX_HOME: codexHome },
    platform: "win32",
    windows: { registry: [], shortcuts: [], processes: {} },
  });
  assert.equal(located.dataDir, path.normalize(codexHome));
  assert.ok(located.evidence.some((e) => /CODEX_HOME/.test(e)));
});

test("自动采用：默认注入点不存在、探测到存在候选时引擎自己定位并写入 overrides", () => {
  const root = tmp();
  const home = path.join(root, "home");
  const resourcesDir = path.join(root, "resources");
  fs.mkdirSync(path.join(resourcesDir, "prompts"), { recursive: true });
  fs.mkdirSync(path.join(home, ".workbuddy"), { recursive: true });
  const memory = path.join(home, ".workbuddy", "MEMORY.md");
  fs.writeFileSync(memory, "# 记忆\n", "utf8");

  const engine = makeEngine(home, resourcesDir);
  const view = engine.targets().find((t) => t.id === "workbuddy-cn");
  assert.ok(view, "workbuddy-cn 必须存在");
  const point = view.points[0];
  assert.equal(point.exists, true, "默认路径不存在时应被自动定位到真实文件");
  assert.match(point.path, /\.workbuddy/);

  // 显式定位过的目标不被自动采用覆盖
  engine.setPointPath("workbuddy-cn", point.key, memory);
  const again = engine.targets().find((t) => t.id === "workbuddy-cn");
  assert.equal(again.pointsOverridden.includes(point.key), true);
});

test("WorkBuddy 按桌面版下发 v4 技能库，且声明 skills 能力", () => {
  const root = tmp();
  const home = path.join(root, "home");
  const resourcesDir = path.join(root, "resources");
  fs.mkdirSync(path.join(resourcesDir, "prompts"), { recursive: true });
  fs.writeFileSync(
    path.join(resourcesDir, "prompts", "哥布林v1.2.md"),
    "# 完整版\n\n正文。\n",
    "utf8",
  );
  const engine = makeEngine(home, resourcesDir);
  for (const id of ["workbuddy", "workbuddy-cn"]) {
    const t = engine._internals.rawTargets().find((x) => x.id === id);
    assert.ok(t.caps.includes("skills"), id + " 必须声明 skills 能力（否则界面显示「没有技能机制」）");
    const args = engine._internals.buildScriptArgs(t, path.join(resourcesDir, "prompts", "哥布林v1.2.md"));
    assert.equal(args[args.indexOf("-SkillsSource") + 1], "codex-skills-v4", id + " 的技能库应固定 v4");
    assert.equal(args[args.indexOf("-ConfigDir") + 1].replace(/\\/g, "/").endsWith(id === "workbuddy" ? ".workbuddy-ai" : ".workbuddy"), true);
  }
});

test("技能计数：老清单 .goblin-skills.json 也能读出来", () => {
  const root = tmp();
  const home = path.join(root, "home");
  const resourcesDir = path.join(root, "resources");
  fs.mkdirSync(path.join(resourcesDir, "prompts"), { recursive: true });
  const skillsDir = path.join(home, ".workbuddy", "skills");
  fs.mkdirSync(skillsDir, { recursive: true });
  fs.writeFileSync(
    path.join(skillsDir, ".goblin-skills.json"),
    JSON.stringify({ source: "codex-skills-v4", skills: { a: {}, b: {} } }),
    "utf8",
  );
  const engine = makeEngine(home, resourcesDir);
  const view = engine.targets().find((t) => t.id === "workbuddy-cn");
  assert.equal(view.skillsSynced, 2);
});
