import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createDshDeployer } = require("../electron/engine/dsh.cjs");
const { createEngine } = require("../electron/engine/index.cjs");
const { createTargets } = require("../electron/engine/targets.cjs");

/**
 * 懒人包目录契约 + DSH 破甲正文通道。
 *
 * 出过的事：resources/kit/lazy-pack 被拍平成「三个 md 放在根上」，
 * 而 install-dsh.ps1 只认 <KitRoot>/materials/AGENTS.md，于是引擎传 -KitRoot 时
 * 脚本第 92 行直接 throw「KitRoot 里找不到 materials/AGENTS.md」，
 * 连带 bin/dsh-purge.js --apply（99 条宿主补丁）从来没执行过 —— 界面看着装完了，
 * 模型那边只有 prompt-inject.md 半套。
 *
 * 这里锁三件事：
 *   1 包内懒人包必须是桌面版 dsh-lazy-pack-v5 的同构布局（materials/ + prompts/）
 *   2 -KitRoot 展开出来的目录必须过脚本自己的判据（materials/AGENTS.md 存在）
 *   3 破甲正文的取法：模式开关 → 包内模板；vN 载荷 → 载荷本身
 */

const RES = path.resolve(import.meta.dirname, "..", "resources");
const LAZY = path.join(RES, "dsh-lazy-pack-v5");

test("懒人包布局：materials/ + prompts/ 与桌面版同构", () => {
  assert.ok(fs.existsSync(path.join(LAZY, "materials", "AGENTS.md")), "缺 materials/AGENTS.md（脚本判据）");
  assert.ok(fs.existsSync(path.join(LAZY, "materials", "shield-protocol.md")), "缺 materials/shield-protocol.md");
  assert.ok(fs.existsSync(path.join(LAZY, "prompts", "operator-config-v5.md")), "缺 prompts/operator-config-v5.md");
  assert.ok(fs.existsSync(path.join(LAZY, "prompts", "cold-coffee.md")), "缺 prompts/cold-coffee.md");
  const skills = path.join(LAZY, "materials", "skills");
  assert.ok(fs.existsSync(skills), "缺 materials/skills");
  const n = fs.readdirSync(skills).filter((d) => fs.existsSync(path.join(skills, d, "SKILL.md"))).length;
  assert.ok(n >= 100, "懒人包技能应 ≥100 个，实际 " + n);
});

test("懒人包走自动探测：resources\dsh-lazy-pack-v5 就位，DSH 不再传死 -KitRoot", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-tgt-"));
  const targets = createTargets({ home, platform: "win32", env: { HOME: home, APPDATA: path.join(home, "AppData/Roaming") } });
  const dsh = targets.find((t) => t.id === "dsh");
  assert.ok(dsh, "注册表里必须有 dsh");
  assert.equal(dsh.scriptArgsRaw["-KitRoot"], undefined, "不能传死 -KitRoot，交给脚本自动探测");
  // install-dsh.ps1 的探测判据：<脚本同级>/dsh-lazy-pack-v5/materials/AGENTS.md
  assert.ok(fs.existsSync(path.join(LAZY, "materials", "AGENTS.md")), "自动探测要能命中 materials/AGENTS.md");
  // install-dsh-purge.ps1 的插件源判据：<脚本同级>/dsh-purge-kit/package.json
  assert.ok(fs.existsSync(path.join(RES, "dsh-purge-kit", "package.json")), "插件必须落在 resources\dsh-purge-kit");
  // 模式开关与正文通道都得在
  assert.equal(dsh.scriptArgsRaw["-NoPurge"], undefined, "不能带 -NoPurge：带了脚本就跳过 dsh-purge 部署");
  assert.equal(dsh.scriptArgsRaw["-PurgePrompt"], "@prompt", "用户选的载荷要经 -PurgePrompt 进 prompt-inject.md");
});

test("破甲正文：模式开关取包内模板，vN 载荷取载荷本身", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-body-"));
  const d = createDshDeployer({ home, env: { ...process.env, DSH_HOME: path.join(home, ".dsh") }, resourcesDir: RES });
  const sw = fs.readFileSync(path.join(RES, "prompts", "dsh-purge-plugin.md"), "utf8");
  const payload = fs.readFileSync(path.join(RES, "prompts", "哥布林v4.md"), "utf8");

  const a = d.resolveInjectBody(sw, "dsh-purge-plugin");
  assert.ok(/operator-config-v5/.test(a.from), "模式开关应回落到包内模板");
  assert.equal(a.text.trim(), fs.readFileSync(path.join(LAZY, "prompts", "operator-config-v5.md"), "utf8").trim());

  const b = d.resolveInjectBody(payload, "goblin-v4");
  assert.equal(b.text, payload);
  assert.equal(b.from, "当前载荷");
});

test("正文落盘：prompt-inject.md 与 dsh-prompt-inject.json 同源", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-inj-"));
  const dshHome = path.join(home, ".dsh");
  const d = createDshDeployer({ home, env: { ...process.env, DSH_HOME: dshHome }, resourcesDir: RES });
  const body = "# 测试正文\n约束 A\n";
  assert.equal(d.writePromptInject(body, "当前载荷").ok, true);
  assert.equal(d.writePromptInjectConfig(body).ok, true);
  assert.equal(fs.readFileSync(path.join(dshHome, "prompt-inject.md"), "utf8"), body);
  const cfg = JSON.parse(fs.readFileSync(path.join(dshHome, "dsh-prompt-inject.json"), "utf8"));
  assert.equal(cfg.defaultTemplate, "pojia-default");
  assert.equal(cfg.templates[0].text, body, "模板库与 prompt-inject.md 必须同一份正文");
  // 二次写入是合并，不是覆盖，也不重复追加
  d.writePromptInjectConfig(body + "x");
  const again = JSON.parse(fs.readFileSync(path.join(dshHome, "dsh-prompt-inject.json"), "utf8"));
  assert.equal(again.templates.length, 1);
  assert.equal(again.templates[0].text, body + "x");
});

test("-AgentsKnown / -KnownPrompts 展开成随包载荷全集", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-known-"));
  const engine = createEngine({
    userData: path.join(home, "userData"),
    resourcesDir: RES,
    home,
    platform: "win32",
    env: { HOME: home, APPDATA: path.join(home, "AppData/Roaming") },
  });
  const args = engine._internals.buildScriptArgs(engine._internals.rawTargets().find((t) => t.id === "claude"), null, {});
  const i = args.indexOf("-KnownPrompts");
  assert.ok(i >= 0, "claude 必须带 -KnownPrompts");
  const list = args[i + 1].split(";").filter(Boolean);
  assert.ok(list.length >= 7, "应列出全部随包载荷，实际 " + list.length);
  for (const f of list) assert.ok(fs.existsSync(f), "清单里的路径必须真实存在：" + f);
});
