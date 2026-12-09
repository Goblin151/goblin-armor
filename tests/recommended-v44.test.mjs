import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createEngine } = require("../electron/engine/index.cjs");

/**
 * 「推荐注入」锁到桌面版 v4.4。
 *
 * v4.4 每个目标页顶上那一条 recommended 版本：
 *   codex        → 顶尖破甲 V5            （v4.4 是 gpt-6-astra-v1 双提示词，main 不分发 → 哥布林v5.md）
 *   zcode        → ZCode 破甲 V4          → 哥布林v4.md
 *   cursor       → Cursor 破甲 V4         → 哥布林v4.md
 *   claude       → Claude 破甲 V4         → 哥布林v4-claude.md
 *   workbuddy    → WorkBuddy 国际版 V4    → 哥布林v4.md
 *   workbuddy-cn → WorkBuddy 国内版 V4    → 哥布林v4.md
 *   dsh          → dsh-purge 破甲插件     → dsh-purge-plugin.md
 *   opencode     → （v4.4 无此目标）      → 哥布林v0.2-内核.md
 *
 * 界面按 `prompts.find(p => p.recommendedFor.includes(targetId))` 取第一份，
 * 所以「每个目标只许一份推荐」是硬约束，两个徽标打架就是这条用例挂掉。
 */

const V44 = {
  codex: "goblin-v5",
  zcode: "goblin-v4",
  cursor: "goblin-v4",
  claude: "goblin-v4-claude",
  workbuddy: "goblin-v4",
  "workbuddy-cn": "goblin-v4",
  dsh: "dsh-purge-plugin",
  opencode: "goblin-v02-core",
};

function manifest() {
  return JSON.parse(fs.readFileSync(new URL("../resources/prompt-manifest.json", import.meta.url), "utf8"));
}

test("prompt-manifest 的 recommendedFor 与 v4.4 一致（每目标唯一）", () => {
  const prompts = manifest().prompts;
  const pick = {};
  for (const p of prompts) {
    for (const target of p.recommendedFor || []) {
      assert.equal(pick[target], undefined, "目标 " + target + " 被两份提示词同时推荐：" + pick[target] + " 与 " + p.id);
      pick[target] = p.id;
    }
  }
  for (const [target, promptId] of Object.entries(V44)) {
    assert.equal(pick[target], promptId, target + " 的推荐应为 " + promptId + "，实际 " + pick[target]);
  }
  // 不允许出现 V44 之外的目标（八个枚举值封顶）
  const extra = Object.keys(pick).filter((t) => !(t in V44));
  assert.deepEqual(extra, []);
});

test("不再带「推荐」徽标的提示词，tags 里也不能留「推荐」二字", () => {
  for (const p of manifest().prompts) {
    const tagged = (p.tags || []).includes("推荐");
    const recommended = (p.recommendedFor || []).length > 0;
    assert.equal(tagged, recommended, p.id + " 的 tags 与 recommendedFor 不一致");
  }
});

test("引擎读到的提示词列表与清单推荐一致（UI 取 first match 的路径）", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-rec-"));
  const resourcesDir = path.join(root, "resources");
  fs.mkdirSync(path.join(resourcesDir, "prompts"), { recursive: true });
  const prompts = manifest().prompts;
  for (const p of prompts) {
    fs.writeFileSync(path.join(resourcesDir, "prompts", p.file), "# " + p.name + "\n\n正文\n", "utf8");
  }
  fs.copyFileSync(new URL("../resources/prompt-manifest.json", import.meta.url), path.join(resourcesDir, "prompt-manifest.json"));

  const engine = createEngine({
    userData: path.join(root, "userData"),
    resourcesDir,
    home: path.join(root, "home"),
    platform: "win32",
    env: { ...process.env, HOME: path.join(root, "home"), USERPROFILE: path.join(root, "home") },
    appInfo: {},
  });

  const list = engine.prompts.list();
  for (const [target, promptId] of Object.entries(V44)) {
    const hit = list.find((p) => (p.recommendedFor || []).includes(target));
    assert.ok(hit, target + " 没有任何推荐");
    assert.equal(hit.id, promptId, target + " 界面上会选中 " + hit.id + "，期望 " + promptId);
  }
});
