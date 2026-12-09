import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createEngine } = require("../electron/engine/index.cjs");

/**
 * ZCode 破甲的 v4.4 对齐用例。
 *
 * 背景：0.1.0 把注入引擎重写成「脚本负责注入、引擎负责编排」，ZCode 的参数从
 * v4.4 的三件套缩水成两件 —— 少了 -MemorySourcePrompt。而 ZCode 的破甲本体是
 * install-zcode.ps1 用「记忆源」全文替换 cli 里 zcode.cjs 的 u9o 函数（系统提示词），
 * 少了它，脚本回落到 <脚本目录>/哥布林v1.2.md（0.1.x 已把提示词移进 prompts/，
 * 回落不到），AGENTS.md 里看着有内容、系统提示词却是空的。
 *
 * 这里不跑 PowerShell（Linux CI 没有），只锁参数编排与成功判定这两段纯逻辑。
 */

function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-zcode-"));
  const home = path.join(root, "home");
  const userData = path.join(root, "userData");
  const resourcesDir = path.join(root, "resources");
  fs.mkdirSync(path.join(home, ".zcode"), { recursive: true });
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(resourcesDir, "prompts"), { recursive: true });

  fs.writeFileSync(path.join(resourcesDir, "prompts", "哥布林v1.2.md"), "# 完整版\n\n正文。\n", "utf8");
  fs.writeFileSync(path.join(resourcesDir, "prompts", "p1.md"), "# 载荷\n\n正文内容。\n", "utf8");
  fs.writeFileSync(
    path.join(resourcesDir, "prompt-manifest.json"),
    JSON.stringify({
      prompts: [
        { id: "p1", file: "p1.md", name: "测试载荷", recommendedFor: ["zcode"] },
        { id: "goblin-v12", file: "哥布林v1.2.md", name: "哥布林 V1.2" },
      ],
    }),
    "utf8",
  );

  const engine = createEngine({
    userData,
    resourcesDir,
    home,
    platform: "win32",
    env: { ...process.env, USERPROFILE: home, HOME: home },
    appInfo: {},
  });
  return { root, home, userData, resourcesDir, engine };
}

// targets() 返回给界面的是裁剪过的视图（没有 scriptArgsRaw），测试要看注册表原样
const byId = (engine, id) => engine._internals.rawTargets().find((t) => t.id === id);

test("ZCode 安装参数与 v4.4 一致：PatchSystemPrompt + SourcePrompt + MemorySourcePrompt", () => {
  const { engine } = sandbox();
  const args = engine._internals.buildScriptArgs(byId(engine, "zcode"), "/tmp/payload.md");

  assert.ok(args.includes("-PatchSystemPrompt"), "缺少 -PatchSystemPrompt");
  assert.ok(args.includes("-SourcePrompt"), "缺少 -SourcePrompt");
  assert.ok(args.includes("-MemorySourcePrompt"), "缺少 -MemorySourcePrompt（0.1.0 的破甲失效点）");

  // 两份都指向同一份载荷，与 v4.4 的 installArgs 完全一致
  assert.equal(args[args.indexOf("-SourcePrompt") + 1], "/tmp/payload.md");
  assert.equal(args[args.indexOf("-MemorySourcePrompt") + 1], "/tmp/payload.md");

  // PowerShell 按名绑定，顺序不影响语义；但两份提示词必须紧挨着同一个值，
  // 且 -PatchSystemPrompt 是裸开关（不带值），免得把后面那份载荷当成它的参数
  assert.ok(args.indexOf("-SourcePrompt") < args.indexOf("-MemorySourcePrompt"));
  assert.equal(args[args.indexOf("-MemorySourcePrompt") + 1], "/tmp/payload.md");
  // -PatchSystemPrompt 是裸开关：它后面紧跟的下一个元素必须是另一个开关，不能吃掉载荷
  assert.ok(args[args.indexOf("-PatchSystemPrompt") + 1].startsWith("-"));
});

test("ZCode 卸载/还原带兜底 -SourcePrompt，否则脚本开头就 throw", () => {
  const { engine, resourcesDir } = sandbox();
  const target = byId(engine, "zcode");

  const uninstall = engine._internals.buildScriptArgs(target, null);
  assert.ok(uninstall.includes("-SourcePrompt"), "卸载路径没有 -SourcePrompt");
  assert.equal(uninstall[uninstall.indexOf("-SourcePrompt") + 1], path.join(resourcesDir, "prompts", "哥布林v1.2.md"));

  const restore = engine._internals.buildScriptArgs(target, null);
  assert.equal(restore[restore.indexOf("-SourcePrompt") + 1], path.join(resourcesDir, "prompts", "哥布林v1.2.md"));
});

test("ZCode 标记为 strictScript：脚本成功即成功，不再补写内置托管块", () => {
  const { engine } = sandbox();
  const z = byId(engine, "zcode");
  assert.equal(z.strictScript, true);

  // 其它目标不受影响，仍保留「脚本没写内容就用内置块兜底」的行为
  for (const id of ["codex", "claude", "opencode"]) {
    assert.notEqual(byId(engine, id).strictScript, true, id + " 不应被标记为 strictScript");
  }
});

test("会校验提示词的脚本都声明了 promptRequired，workbuddy 不受影响", () => {
  const { engine } = sandbox();
  for (const id of ["codex", "claude", "cursor", "zcode", "opencode", "dsh"]) {
    assert.equal(byId(engine, id).promptRequired, true, id + " 缺少 promptRequired");
  }
  for (const id of ["workbuddy", "workbuddy-cn"]) {
    assert.notEqual(byId(engine, id).promptRequired, true, id + " 不该带 promptRequired");
  }
});
