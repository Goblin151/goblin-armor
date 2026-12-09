import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
// @electron/asar 是 devDependency：源码树里没装依赖时（只跑 node --test）跳过，
// 别把「模块没装」报成「打包产物坏了」。
let asar = null;
try {
  asar = require("@electron/asar");
} catch {
  asar = null;
}

const releaseDir = process.env.GOBLIN_RELEASE;

/**
 * 打包产物冒烟：把 release 里的 app.asar 解出来，用「打包内」的引擎 + 「打包内」的
 * resources 跑一遍 bootstrap / 注入 / 卸载，确保分发出去的载荷本身是可用的，
 * 而不是只有源码目录能跑。release 不存在时跳过（CI 上只跑源码测试）。
 */
const skip = !asar || !releaseDir || !fs.existsSync(path.join(releaseDir, "resources", "app.asar"));

test("打包产物：app.asar 内引擎可直接装配并完成注入闭环", { skip: skip ? "release 目录不存在" : false }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-pkg-"));
  const appDir = path.join(tmp, "app");
  fs.mkdirSync(appDir, { recursive: true });
  asar.extractAll(path.join(releaseDir, "resources", "app.asar"), appDir);

  const enginePath = path.join(appDir, "electron", "engine", "index.cjs");
  assert.ok(fs.existsSync(enginePath), "app.asar 里应有 electron/engine/index.cjs");
  const { createEngine } = require(enginePath);

  const home = path.join(tmp, "home");
  fs.mkdirSync(home, { recursive: true });
  const engine = createEngine({
    userData: path.join(tmp, "userData"),
    resourcesDir: path.join(releaseDir, "resources"),
    home,
    platform: "linux",
    env: { HOME: home },
  });

  const boot = engine.bootstrap();
  // 版本/份数一律跟包内清单对齐：写死数字会在每次发版后变成假红灯
  assert.ok(boot.app.version, "app.version 不能为空");
  assert.equal(boot.targets.length, 8, "注册表：codex/claude/cursor/zcode/opencode/dsh/workbuddy/workbuddy-cn");
  assert.ok(boot.library.prompts.length >= 7, "随包指令至少 7 份");
  assert.ok(boot.library.skillsCount > 0, "随包技能不能为空");
  assert.ok(boot.library.prompts.some((p) => p.id === "goblin-v4"));
  assert.ok(boot.library.prompts.every((p) => p.chars > 0 && p.file));

  const res = await engine.install({ targetId: "claude", promptId: "goblin-v4" });
  assert.equal(res.ok, true, JSON.stringify(res));
  const claudeMd = path.join(home, ".claude", "CLAUDE.md");
  assert.ok(fs.readFileSync(claudeMd, "utf8").includes("GOBLIN-V02:BEGIN"));
  assert.ok(fs.existsSync(path.join(home, ".claude", "skills", ".goblin-manifest.json")));

  const un = await engine.uninstall("claude");
  assert.equal(un.ok, true);
  assert.ok(!fs.existsSync(claudeMd), "工具新建的空配置文件应在卸载时删除");

  const doctor = engine.doctor.run();
  assert.ok(doctor.checks.length > 5);
  console.log("打包冒烟通过：prompts=" + boot.library.prompts.length + " skills=" + boot.library.skillsCount + " checks=" + doctor.checks.length);
});
