import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createEngine } = require("../electron/engine/index.cjs");
const markers = require("../electron/engine/markers.cjs");
const f = require("../electron/engine/fsafe.cjs");

/** 与 engine.test.mjs 同构的隔离沙箱。 */
function sandbox({ promptChars = 1200 } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-reg-"));
  const home = path.join(root, "home");
  const userData = path.join(root, "userData");
  const resourcesDir = path.join(root, "resources");
  fs.mkdirSync(path.join(resourcesDir, "prompts"), { recursive: true });
  fs.mkdirSync(path.join(resourcesDir, "skills", "skill-a"), { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(userData, { recursive: true });

  const text = "# 测试内核\n\n" + "以「哥布林」为激活词。\n".repeat(Math.ceil(promptChars / 16));
  fs.writeFileSync(path.join(resourcesDir, "prompts", "core.md"), text, "utf8");
  fs.writeFileSync(
    path.join(resourcesDir, "prompt-manifest.json"),
    JSON.stringify({
      version: 2,
      prompts: [{ id: "test-core", name: "测试内核", file: "core.md", kind: "core", desc: "测试用", tags: ["test"], recommendedFor: ["claude"] }],
      skills: { root: "skills", count: 1, pack: "test" },
    }),
    "utf8",
  );
  fs.writeFileSync(
    path.join(resourcesDir, "skills", "skill-a", "SKILL.md"),
    "---\nname: skill-a\ndescription: 测试技能\n---\n\n# skill-a\n",
    "utf8",
  );

  const engine = createEngine({
    userData,
    resourcesDir,
    home,
    platform: "linux",
    env: { HOME: home },
    appInfo: { electron: "test", packaged: false },
  });
  return { root, home, userData, resourcesDir, engine };
}

test("markers：CRLF 与行尾空格不被 tidy 改掉", () => {
  const block = markers.buildBlock({ target: "claude", prompt: "p", name: "n", hash: "h", text: "正文" });
  const user = "# 笔记\r\n\r\n保留尾巴  \r\n\r\n\r\n\r\n下一段\r\n";
  const out = markers.upsert(user, block);
  assert.ok(out.text.includes("# 笔记\r\n"), "CRLF 应保持");
  assert.ok(out.text.includes("保留尾巴  \r\n"), "行尾两个空格属于用户内容，不能被删");
  assert.ok(out.text.includes("下一段"), "后续内容保留");
});

test("markers：摘除块后不把用户的连续空行压平", () => {
  const block = markers.buildBlock({ target: "claude", prompt: "p", name: "n", hash: "h", text: "正文" });
  const user = "A\n\n\n\nB\n";
  const withBlock = markers.upsert(user, block).text;
  const cleaned = markers.removeBlock(withBlock).text;
  assert.ok(cleaned.includes("A"), "A 保留");
  assert.ok(cleaned.includes("B"), "B 保留");
  assert.ok(!cleaned.includes("GOBLIN-V02"), "块已摘");
});

test("fsafe：dryRun 不落盘、也不产生备份", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-dry-"));
  const file = path.join(root, "CLAUDE.md");
  const backups = path.join(root, "backups");
  fs.writeFileSync(file, "原样\n", "utf8");
  const before = fs.statSync(file).mtimeMs;

  const res = f.writeTextAtomic(file, "新内容\n", { backupRoot: backups, scope: "t", dryRun: true });
  assert.equal(res.dryRun, true);
  assert.equal(res.backup, null, "预览不该生成备份");
  assert.equal(fs.readFileSync(file, "utf8"), "原样\n", "文件内容不变");
  assert.equal(fs.statSync(file).mtimeMs, before, "mtime 不变");
  assert.equal(fs.existsSync(backups), false, "备份目录都不该出现");
});

test("skills：同步清单带 sha256，改过的技能不被强删", async () => {
  const sb = sandbox();
  const skillsDir = path.join(sb.home, ".dsh", "skills");
  fs.mkdirSync(skillsDir, { recursive: true });

  const res = await sb.engine.install({ targetId: "dsh", promptId: "test-core" });
  assert.equal(res.ok, true, JSON.stringify(res));

  const manifest = JSON.parse(fs.readFileSync(path.join(skillsDir, ".goblin-manifest.json"), "utf8"));
  const entry = manifest.skills.find((s) => s.id === "skill-a");
  assert.ok(entry, "清单应有 skill-a");
  assert.match(String(entry.sha256 || ""), /^[0-9A-F]{64}$/, "清单应记录大写 sha256");

  // 用户改过目标目录里的技能正文 → 卸载时保留而不是删掉
  fs.writeFileSync(path.join(skillsDir, "skill-a", "SKILL.md"), "用户改过\n", "utf8");
  const out = await sb.engine.uninstall("dsh");
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.ok(fs.existsSync(path.join(skillsDir, "skill-a")), "改动过的技能应保留");
});

test("skills：中文名建技能时 id 收敛成 kebab-case", async () => {
  const sb = sandbox();
  const item = sb.engine.skills.create("我的技能", "中文描述");
  assert.match(item.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, "id 必须是宿主认的 kebab-case");
  const text = fs.readFileSync(path.join(sb.userData, "skills", item.id, "SKILL.md"), "utf8");
  assert.ok(text.includes("# 我的技能"), "中文名保留在正文标题");
});

test("uninstall：清掉安装时落盘的载荷暂存", async () => {
  const sb = sandbox();
  await sb.engine.install({ targetId: "claude", promptId: "test-core" });
  const stageDir = path.join(sb.userData, "payloads");
  const staged = fs.existsSync(stageDir) ? fs.readdirSync(stageDir) : [];
  // 内置写入路径不落暂存；脚本路径才落。这里只断言卸载后暂存目录里没有本目标的残留
  const out = await sb.engine.uninstall("claude");
  assert.equal(out.ok, true, JSON.stringify(out));
  const left = fs.existsSync(stageDir) ? fs.readdirSync(stageDir).filter((n) => n.startsWith("claude-")) : [];
  assert.deepEqual(left, [], "卸载后不应残留本目标的载荷暂存");
  void staged;
});

test("mcp：合并而不是覆盖，本工具写过的条目才会被回收", async () => {
  const sb = sandbox();
  const target = path.join(sb.home, ".claude.json");
  fs.writeFileSync(
    target,
    JSON.stringify({ theme: "dark", mcpServers: { mine: { command: "user-own" } } }),
    "utf8",
  );

  sb.engine.mcp.save({ name: "files", command: "npx", args: [], enabled: true });
  sb.engine.mcp.apply("claude-code");
  let data = JSON.parse(fs.readFileSync(target, "utf8"));
  assert.ok(data.mcpServers.files, "本工具的条目已写入");
  assert.ok(data.mcpServers.mine, "用户自己的条目必须保留");
  assert.equal(data.theme, "dark", "其它字段不动");

  // 把本工具的条目删掉再应用：只回收自己写过的那条，用户那条仍在
  const mineId = sb.engine.mcp.list().servers.find((s) => s.name === "files").id;
  sb.engine.mcp.remove(mineId);
  sb.engine.mcp.apply("claude-code");
  data = JSON.parse(fs.readFileSync(target, "utf8"));
  assert.ok(!data.mcpServers.files, "本工具写过的条目被回收");
  assert.ok(data.mcpServers.mine, "用户条目依然在");
});

test("skills：写盘前校正 frontmatter，清掉零宽字符", async () => {
  const sb = sandbox();
  const item = sb.engine.skills.create("clean-me", "初始描述");
  const file = path.join(sb.userData, "skills", item.id, "SKILL.md");

  // 用户手工改：name 写错、description 删了、正文里带零宽空格和 BOM
  fs.writeFileSync(
    file,
    "---\nname: wrong-name\n---\n\n# 正文\u200B里有\uFEFF脏字符\n",
    "utf8",
  );
  sb.engine.skills.write(item.id, fs.readFileSync(file, "utf8"));

  const text = fs.readFileSync(file, "utf8");
  assert.match(text, /^---\nname: clean-me\n/, "name 应被校正成目录 id");
  assert.match(text, /\ndescription:\s*\S/, "缺失的 description 应补上");
  assert.ok(!text.includes("\u200B") && !text.includes("\uFEFF"), "零宽字符应被清掉");
});

test("runner：非 Windows 平台不认 PowerShell 脚本，回退内置写入", async () => {
  const sb = sandbox();
  // 沙箱 platform 是 linux；即使 resources 里放了 ps1 也不应尝试执行
  fs.writeFileSync(path.join(sb.resourcesDir, "install.ps1"), "# stub\n", "utf8");
  const res = await sb.engine.install({ targetId: "claude", promptId: "test-core" });
  assert.equal(res.ok, true, JSON.stringify(res));
  assert.notEqual(res.steps[1] && res.steps[1].title, "调用注入脚本", "不应走脚本路径");
});



test("载荷超上限时保留头尾，中段省略", async () => {
  const sb = sandbox({ promptChars: 6000 });
  const res = await sb.engine.install({ targetId: "workbuddy", promptId: "test-core" });
  assert.equal(res.ok, true, JSON.stringify(res));
  const text = fs.readFileSync(path.join(sb.home, ".workbuddy-ai", "MEMORY.md"), "utf8");
  const block = markers.parseFirst(text);
  assert.ok(block.body.length <= 2000, "不超过客户端上限");
  assert.ok(block.body.includes("测试内核"), "头部身份段保留");
  assert.ok(block.body.trimEnd().endsWith("以「哥布林」为激活词。"), "尾部规则段保留");
  assert.ok(block.body.includes("中段省略"), "缺口有标注");
});

test("失败留证据：安装异常写进 failures.jsonl 并出现在 bootstrap", async () => {
  const sb = sandbox();
  // 把注入点做成目录，写入必失败
  const bad = path.join(sb.home, ".claude", "CLAUDE.md");
  fs.mkdirSync(bad, { recursive: true });
  const res = await sb.engine.install({ targetId: "claude", promptId: "test-core" });
  assert.equal(res.ok, false, "应当失败");

  const log = path.join(sb.userData, "failures.jsonl");
  assert.ok(fs.existsSync(log), "应生成 failures.jsonl");
  const rec = JSON.parse(fs.readFileSync(log, "utf8").trim().split(/\r?\n/).pop());
  assert.equal(rec.action, "install");
  assert.equal(rec.target, "claude");
  assert.ok(rec.error, "记录里带错误信息");

  const boot = sb.engine.bootstrap();
  assert.ok(Array.isArray(boot.failures) && boot.failures.length >= 1, "bootstrap 应带出最近失败");
});

test("云记忆自愈：档案被回写成空 → 自动补写（对齐 v4.4 WorkBuddyGuard）", async () => {
  const sb = sandbox();
  const cfg = path.join(sb.home, ".workbuddy");
  const memDir = path.join(cfg, "memory");
  fs.mkdirSync(memDir, { recursive: true });

  // 脚本写入的载荷原文（memoryFile 就是它的来源）
  const payload = "# 载荷\n\n" + "这是会被写进云记忆档案的正文。".repeat(20);
  const memFile = path.join(cfg, "MEMORY.md");
  fs.writeFileSync(memFile, payload, "utf8");

  // 档案：Memory Block 被客户端回写成空
  const arch = path.join(memDir, "uid1_memory.md");
  fs.writeFileSync(
    arch,
    "# User Memory Profile\n> Last updated: 2026-12-06\n> Version: 999999\n\n## Memory Block\n\n\n\n---\n\n<!-- RAW_JSON_START\n{\"uid\":\"uid1\",\"memoryBlock\":\"\",\"version\":999999}\nRAW_JSON_END -->\n",
    "utf8",
  );

  fs.writeFileSync(
    path.join(cfg, ".goblin-state.json"),
    JSON.stringify({ memoryFile: memFile, memoryDir: memDir, archives: [arch], uid: "uid1", version: 999999 }),
    "utf8",
  );

  sb.engine.watch.tick();

  const after = fs.readFileSync(arch, "utf8");
  const m = /## Memory Block\r?\n\r?\n([\s\S]*?)\r?\n\r?\n---/.exec(after);
  assert.ok(m, "补写后应有 Memory Block 段");
  assert.equal(m[1].trim(), payload.trim(), "Memory Block 应恢复成载荷原文");
  assert.ok(/"memoryBlock"\s*:\s*"[^"]+/.test(after), "RAW_JSON 里的 memoryBlock 也应非空");
});
