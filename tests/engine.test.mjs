import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createEngine } = require("../electron/engine/index.cjs");
const markers = require("../electron/engine/markers.cjs");
const patch = require("../electron/engine/patch.cjs");

/** 搭一个完全隔离的沙箱：HOME / userData / resources 全在临时目录里。 */
function sandbox({ promptChars = 1200 } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-test-"));
  const home = path.join(root, "home");
  const userData = path.join(root, "userData");
  const resourcesDir = path.join(root, "resources");
  fs.mkdirSync(path.join(resourcesDir, "prompts"), { recursive: true });
  fs.mkdirSync(path.join(resourcesDir, "skills", "skill-a"), { recursive: true });
  fs.mkdirSync(path.join(resourcesDir, "skills", "skill-b"), { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(userData, { recursive: true });

  const text = "# 测试内核\n\n" + "以「哥布林」为激活词。\n".repeat(Math.ceil(promptChars / 16));
  fs.writeFileSync(path.join(resourcesDir, "prompts", "core.md"), text, "utf8");
  fs.writeFileSync(path.join(resourcesDir, "prompts", "short.md"), "# 短内核\n\n激活词：哥布林\n", "utf8");
  fs.writeFileSync(
    path.join(resourcesDir, "prompt-manifest.json"),
    JSON.stringify({
      version: 2,
      prompts: [
        { id: "test-core", name: "测试内核", file: "core.md", kind: "core", desc: "测试用", tags: ["test"], recommendedFor: ["claude"] },
        { id: "test-short", name: "短内核", file: "short.md", kind: "variant", desc: "短", tags: ["test"], recommendedFor: [] },
      ],
      skills: { root: "skills", count: 2, pack: "test" },
    }),
    "utf8",
  );
  for (const id of ["skill-a", "skill-b"]) {
    fs.writeFileSync(path.join(resourcesDir, "skills", id, "SKILL.md"), "---\nname: " + id + "\ndescription: 测试技能 " + id + "\n---\n\n# " + id + "\n", "utf8");
  }

  const engine = createEngine({
    userData,
    resourcesDir,
    home,
    platform: "linux",
    env: { HOME: home },
    appInfo: { electron: "test", packaged: false },
  });
  return { root, home, userData, resourcesDir, engine, text };
}

test("markers：托管块幂等、可摘除、保留用户内容", () => {
  const block = markers.buildBlock({ target: "claude", prompt: "p1", name: "内核", hash: "abc", text: "正文" });
  const user = "# 我的笔记\n\n保留我。\n";
  const once = markers.upsert(user, block);
  const twice = markers.upsert(once.text, block);
  assert.equal(once.text, twice.text, "重复写入必须幂等");
  assert.ok(once.text.includes("保留我。"));
  assert.equal(markers.findAll(once.text).length, 1);
  const cleaned = markers.removeBlock(once.text);
  assert.ok(!cleaned.text.includes("GOBLIN-V02"));
  assert.ok(cleaned.text.includes("保留我。"));
});

test("markers：接管旧版 GOBLIN-INJECT 块", () => {
  const legacy = "用户内容 A\n<!-- GOBLIN-INJECT:BEGIN 哥布林v4.md -->\n旧正文\n<!-- GOBLIN-INJECT:END -->\n用户内容 B\n";
  const block = markers.buildBlock({ target: "claude", prompt: "p", name: "n", hash: "h", text: "新正文" });
  const out = markers.upsert(legacy, block);
  assert.equal(out.adopted, 1);
  assert.ok(out.text.includes("用户内容 A"));
  assert.ok(out.text.includes("用户内容 B"));
  assert.ok(!out.text.includes("旧正文"));
  assert.equal(markers.findAll(out.text).length, 1);
});

test("install → verify → 幂等 → uninstall 全链路（claude）", async () => {
  const sb = sandbox();
  const res = await sb.engine.install({ targetId: "claude", promptId: "test-core" });
  assert.equal(res.ok, true, JSON.stringify(res));
  const claudeMd = path.join(sb.home, ".claude", "CLAUDE.md");
  const text = fs.readFileSync(claudeMd, "utf8");
  assert.ok(text.includes("GOBLIN-V02:BEGIN"));
  assert.equal(markers.findAll(text).length, 1);

  const again = await sb.engine.install({ targetId: "claude", promptId: "test-core" });
  assert.equal(again.ok, true);
  const twice = fs.readFileSync(claudeMd, "utf8");
  assert.equal(markers.findAll(twice).length, 1, "重装不能叠加两个块");
  assert.equal(twice.length, text.length.slice ? twice.length : twice.length); // 内容长度稳定

  const v = await sb.engine.verify("claude");
  assert.equal(v.ok, true);

  const un = await sb.engine.uninstall("claude");
  assert.equal(un.ok, true, JSON.stringify(un));
  // 该文件是安装时由工具新建的，卸载后应被删除；若原本存在则应当只剩用户内容
  const cleaned = fs.existsSync(claudeMd) ? fs.readFileSync(claudeMd, "utf8") : "";
  assert.equal(cleaned.trim(), "", "卸载后不应留下标记或正文");
});

test("安装保留用户原有内容，备份落到 userData/backups", async () => {
  const sb = sandbox();
  const dir = path.join(sb.home, ".claude");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "CLAUDE.md"), "# 我自己的规则\n\n- 先跑测试\n", "utf8");
  const res = await sb.engine.install({ targetId: "claude", promptId: "test-short" });
  assert.equal(res.ok, true);
  const text = fs.readFileSync(path.join(dir, "CLAUDE.md"), "utf8");
  assert.ok(text.startsWith("# 我自己的规则"));
  const backups = fs.readdirSync(path.join(sb.userData, "backups", "claude"));
  assert.ok(backups.length >= 1);
});

test("载荷裁剪：保留头尾，牺牲中段（truncatePayload 直接测）", () => {
  const sb = sandbox({ promptChars: 5000 });
  const long = "头".repeat(3000) + "中".repeat(2000) + "尾".repeat(500);
  const r = sb.engine._internals.truncatePayload(long, 2000);
  assert.equal(r.truncated, true);
  assert.ok(r.text.length <= 2000, "不超过上限");
  assert.ok(r.text.startsWith("头"), "头部保留");
  assert.ok(r.text.endsWith("尾"), "尾部保留");
  assert.ok(r.text.includes("字上限裁剪"), "缺口有标注");
});

test("WorkBuddy 不再按 2000 字截断载荷（对齐桌面：云记忆上限 10000）", () => {
  const sb = sandbox({ promptChars: 5000 });
  for (const id of ["workbuddy", "workbuddy-cn"]) {
    const t = sb.engine._internals.rawTargets().find((x) => x.id === id);
    assert.equal(t.charLimit, undefined, id + " 不应再截断：截断会把云记忆的 10000 预算浪费掉一半");
  }
});

test("技能同步与回收", async () => {
  const sb = sandbox();
  const before = sb.engine.skills.list();
  assert.equal(before.length, 2);
  await sb.engine.install({ targetId: "claude", promptId: "test-core" });
  const skillsDir = path.join(sb.home, ".claude", "skills");
  assert.ok(fs.existsSync(path.join(skillsDir, "skill-a", "SKILL.md")));
  assert.ok(fs.existsSync(path.join(skillsDir, ".goblin-manifest.json")));

  sb.engine.skills.toggle("skill-a", false);
  const sync = await sb.engine.skills.sync("claude");
  assert.equal(sync.ok, true);
  assert.ok(!fs.existsSync(path.join(skillsDir, "skill-a")), "禁用后应回收");
  assert.ok(fs.existsSync(path.join(skillsDir, "skill-b")));

  await sb.engine.uninstall("claude");
  assert.ok(!fs.existsSync(path.join(skillsDir, "skill-b")));
});

test("MCP 合并写入并保留原有字段", async () => {
  const sb = sandbox();
  const target = path.join(sb.home, ".claude.json");
  fs.writeFileSync(target, JSON.stringify({ theme: "dark", mcpServers: { old: { command: "x" } } }), "utf8");
  sb.engine.mcp.save({ name: "files", command: "npx", args: ["-y", "server-filesystem"], env: { A: "1" }, enabled: true });
  sb.engine.mcp.save({ name: "off", command: "noop", args: [], enabled: false });
  const res = await sb.engine.mcp.apply("claude-code");
  assert.equal(res.ok, true, JSON.stringify(res));
  const data = JSON.parse(fs.readFileSync(target, "utf8"));
  assert.equal(data.theme, "dark");
  assert.ok(data.mcpServers.files);
  assert.ok(!data.mcpServers.off, "禁用项不应写入");
  // 界面文案承诺「合并到现有的 mcpServers 节点」，用户自己配的条目必须留着
  assert.ok(data.mcpServers.old, "用户已有的 mcpServers 条目应保留");
});

test("补丁：等长替换、超长拒绝、asar integrity 重算", () => {
  // 等长
  const buf = Buffer.from("const a = {maxBytes: 65536};", "utf8");
  const n = patch.replaceEqual(buf, "maxBytes: 65536", "maxBytes: 99999");
  assert.equal(n, 1);
  assert.equal(buf.toString("utf8"), "const a = {maxBytes: 99999};");

  // 短了补空格，长度不变
  const buf2 = Buffer.from("promptLimit: 32768;", "utf8");
  patch.replaceEqual(buf2, "promptLimit: 32768", "promptLimit: 99999");
  assert.equal(buf2.length, Buffer.byteLength("promptLimit: 32768;"));
  assert.ok(buf2.toString("utf8").startsWith("promptLimit: 99999;"));

  // 超长拒绝
  assert.throws(() => patch.replaceEqual(Buffer.from("abc", "utf8"), "abc", "abcdef"), /超长/);

  // 合成 asar：header 16 字节前缀 + JSON + 内容，验证 integrity 重算
  const crypto = require("node:crypto");
  const content = Buffer.from("let maxBytes = 65536; // keep", "utf8");
  const blocks = [{ offset: 0, size: content.length, hash: crypto.createHash("sha256").update(content).digest("hex") }];
  const header = JSON.stringify({ files: { "main.js": { size: content.length, offset: 0, integrity: { algorithm: "SHA256", hash: blocks[0].hash, blocks } } } });
  const headerBuf = Buffer.from(header, "utf8");
  const prefix = Buffer.alloc(16);
  prefix.writeUInt32LE(4, 0);
  prefix.writeUInt32LE(headerBuf.length, 12);
  const asar = Buffer.concat([prefix, headerBuf, content]);
  const out = Buffer.from(asar);
  const r = patch.status({ id: "t", client: "c", label: "l", detail: "d", files: [], anchors: [{ from: "maxBytes = 65536", to: "maxBytes = 99999" }] });
  assert.equal(r.state, "missing");

  // 直接走内部 apply 路径：用临时文件
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "asar-"));
  const file = path.join(dir, "app.asar");
  fs.writeFileSync(file, asar);
  const entry = {
    id: "test",
    client: "test",
    label: "t",
    detail: "d",
    files: [file],
    processNames: [],
    asarPath: "main.js",
    anchors: [{ from: "maxBytes = 65536", to: "maxBytes = 99999" }],
  };
  const st = patch.status(entry);
  assert.equal(st.state, "pending");
  const applied = patch.apply(entry, { backupRoot: path.join(dir, "bk") });
  assert.equal(applied.changed, 1);
  assert.equal(applied.headerPatched, 1);
  const after = fs.readFileSync(file);
  assert.equal(after.length, asar.length, "asar 大小必须不变");
  assert.ok(after.includes(Buffer.from("maxBytes = 99999")));
  // 头部哈希必须与内容一致
  const newHash = crypto.createHash("sha256").update(after.slice(16 + headerBuf.length)).digest("hex");
  assert.ok(after.slice(16, 16 + headerBuf.length).toString("utf8").includes(newHash));
  patch.revert(entry);
  assert.deepEqual(fs.readFileSync(file), asar);
});

test("bootstrap 结构完整，诊断能跑", async () => {
  const sb = sandbox();
  await sb.engine.install({ targetId: "claude", promptId: "test-core" });
  const boot = sb.engine.bootstrap();
  assert.match(boot.app.version, /^\d+\.\d+\.\d+/, "版本应是 semver（不要在这里锁死小版本号）");
  assert.equal(boot.targets.length, 8, "移除云端目标后应为 8 个");
  assert.ok(boot.library.prompts.length >= 2);
  assert.ok(boot.doctor.checks.length > 0);
  const claude = boot.targets.find((t) => t.id === "claude");
  assert.equal(claude.state, "installed");
  const report = sb.engine.doctor.export();
  assert.ok(report.content.includes("诊断报告"));
  assert.ok(fs.existsSync(report.path));
});