import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createEngine } = require("../electron/engine/index.cjs");

/**
 * 手动定位：客户端装在非默认位置时，用户指定一次路径就长期生效。
 * 覆盖三件事：
 *   1. 默认路径不存在 → 目标显示缺失；
 *   2. setPointPath 指向真实文件 → 目标变干净（文件存在）、候选里能看到；
 *   3. 清除覆盖 → 回到默认路径。
 */
function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-locate-"));
  const home = path.join(root, "home");
  const userData = path.join(root, "userData");
  const resourcesDir = path.join(root, "resources");
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(resourcesDir, "prompts"), { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  const engine = createEngine({ userData, resourcesDir, home, platform: "win32", env: { ...process.env, HOME: home, USERPROFILE: home }, appInfo: {} });
  return { root, home, engine };
}

test("默认路径不存在时目标为 missing，候选列表覆盖多个安装位置", () => {
  const { engine } = sandbox();
  const t = engine.targets().find((x) => x.id === "workbuddy");
  assert.equal(t.state, "missing");
  const cands = engine.candidatePaths("workbuddy");
  assert.ok(cands.length >= 4, "应列出多个候选路径");
  assert.ok(cands.every((c) => c.exists === false), "此时都不存在");
  assert.ok(cands.some((c) => c.path.includes("AppData")), "应包含 AppData 位置");
});

test("手动定位后目标立即可见，安装点走自定义路径", () => {
  const { home, engine } = sandbox();
  const custom = path.join(home, "D", "WorkBuddy", "MEMORY.md");
  fs.mkdirSync(path.dirname(custom), { recursive: true });
  fs.writeFileSync(custom, "# 用户自己的记忆\n", "utf8");

  const before = engine.targets().find((x) => x.id === "workbuddy");
  assert.equal(before.state, "missing");

  const t = engine.setPointPath("workbuddy", "memory", custom);
  assert.equal(t.overridden, true, "应标记为已手动定位");
  assert.ok(t.points.some((p) => p.overridden === true), "注入点应标记 overridden");
  const after = engine.targets().find((x) => x.id === "workbuddy");
  assert.notEqual(after.state, "missing", "定位后不应再是 missing");

  const cands = engine.candidatePaths("workbuddy");
  assert.ok(cands.some((c) => c.path.includes("D") && c.exists), "候选里应出现自定义路径且存在");
});

test("清除覆盖后回到默认路径", () => {
  const { home, engine } = sandbox();
  const custom = path.join(home, "custom", "MEMORY.md");
  fs.mkdirSync(path.dirname(custom), { recursive: true });
  fs.writeFileSync(custom, "# x\n", "utf8");
  engine.setPointPath("workbuddy", "memory", custom);
  const cleared = engine.setPointPath("workbuddy", "memory", "");
  assert.equal(cleared.overridden, false, "清除后不应再标记");
  assert.equal(engine.targets().find((x) => x.id === "workbuddy").state, "missing");
});

test("拒绝相对路径", () => {
  const { engine } = sandbox();
  assert.throws(() => engine.setPointPath("workbuddy", "memory", "relative/MEMORY.md"), /绝对路径/);
});
