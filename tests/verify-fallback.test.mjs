import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createEngine } = require("../electron/engine/index.cjs");

/**
 * 两个线上 bug 的回归测试：
 *   1. 注册表里不应再有「没有本地注入点」的目标（空 points 会被回读误判）；
 *   2. Codex 新版脚本把正文写进 managed-prompts/*.md 而不是 AGENTS.md 时，
 *      回读要认这条落盘路径，不能报「未找到完整注入」。
 */
function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-verify-"));
  const home = path.join(root, "home");
  const userData = path.join(root, "userData");
  const resourcesDir = path.join(root, "resources");
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(resourcesDir, "prompts"), { recursive: true });
  fs.mkdirSync(path.join(home, ".codex", "managed-prompts"), { recursive: true });
  const engine = createEngine({ userData, resourcesDir, home, platform: "win32", env: { ...process.env, HOME: home, USERPROFILE: home }, appInfo: {} });
  return { root, home, engine };
}

test("注册表守卫：任何目标都必须有本地注入点", () => {
  const { engine } = sandbox();
  const empty = engine.targets().filter((t) => !Array.isArray(t.points) || t.points.length === 0);
  assert.deepEqual(empty.map((t) => t.id), [], "不应存在 points 为空的目标（云端目标已从注册表移除）");
});

test("Codex：正文在 managed-prompts 落盘时，回读应认作已注入", async () => {
  const { home, engine } = sandbox();
  const body = "# 哥布林载荷\n\n这是一段用于回读校验的正文内容，长度超过八个字符。\n";
  fs.writeFileSync(path.join(home, ".codex", "managed-prompts", "codex-goblin-v12.md"), body, "utf8");
  // AGENTS.md 故意不写：模拟没带 -InjectAgents 的那条脚本路径
  const r = await engine.verify("codex");
  assert.equal(r.verified.found, true, "应通过 managed-prompts 回读命中");
  assert.equal(r.verified.via, "script-file", "命中来源应为脚本落盘");
  assert.match(r.verified.note, /managed-prompts|codex-goblin-v12/);
});

test("Codex：两处都没有内容时仍然判失败（不能假阳性）", async () => {
  const { engine } = sandbox();
  const r = await engine.verify("codex");
  assert.equal(r.verified.found, false, "空的 AGENTS.md 与空目录应判失败");
  assert.equal(r.ok, false);
});
