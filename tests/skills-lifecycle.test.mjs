import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createEngine } = require("../electron/engine/index.cjs");
const markers = require("../electron/engine/markers.cjs");

/**
 * 搭一个隔离沙箱：HOME / userData / resources 全在临时目录里。
 * 只放一个最小技能库和一份载荷，其余按引擎默认。
 */
function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-skills-"));
  const home = path.join(root, "home");
  const userData = path.join(root, "userData");
  const resourcesDir = path.join(root, "resources");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(userData, { recursive: true });

  // 内置技能：两个
  for (const id of ["alpha-skill", "beta-skill"]) {
    const d = path.join(resourcesDir, "skills", id);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, "SKILL.md"), `---\nname: ${id}\ndescription: test\n---\n\n# ${id}\n`, "utf8");
  }
  // 内置指令
  fs.mkdirSync(path.join(resourcesDir, "prompts"), { recursive: true });
  fs.writeFileSync(path.join(resourcesDir, "prompts", "p1.md"), "# 载荷\n\n正文。\n", "utf8");
  fs.writeFileSync(
    path.join(resourcesDir, "prompt-manifest.json"),
    JSON.stringify({ prompts: [{ id: "p1", file: "p1.md", name: "测试载荷", tier: "full" }] }),
    "utf8",
  );

  // 客户端目录（模拟已装）
  const skillsDir = path.join(home, ".workbuddy", "skills");
  const cloudDir = path.join(home, ".workbuddy", "memory");
  fs.mkdirSync(skillsDir, { recursive: true });
  fs.mkdirSync(cloudDir, { recursive: true });

  const engine = createEngine({
    userData,
    resourcesDir,
    home,
    platform: "win32",
    env: { ...process.env, USERPROFILE: home, HOME: home },
    appInfo: { packaged: false, electron: "33" },
  });

  return { root, home, userData, resourcesDir, skillsDir, cloudDir, engine };
}

test("技能：安装写入，卸载回收，零残留", async () => {
  const { skillsDir, engine } = sandbox();
  const r1 = await engine.skills.sync("workbuddy-cn");
  assert.equal(r1.ok, true, "同步应成功");
  const written = fs.readdirSync(skillsDir).filter((n) => fs.statSync(path.join(skillsDir, n)).isDirectory());
  assert.ok(written.length >= 1, "技能目录应出现条目");
  assert.ok(fs.existsSync(path.join(skillsDir, ".goblin-manifest.json")), "应写入清单");

  await await engine.uninstall("workbuddy-cn");
  const left = fs.readdirSync(skillsDir).filter((n) => fs.statSync(path.join(skillsDir, n)).isDirectory());
  assert.equal(left.length, 0, "技能目录应被清空");
  assert.ok(!fs.existsSync(path.join(skillsDir, ".goblin-manifest.json")), "清单应被删除");
});

test("技能：旧版 .goblin-skills.json 里的历史残留也能回收", async () => {
  const { skillsDir, engine } = sandbox();
  // 手工造两个"旧版注入"留下的技能目录 + 旧清单
  for (const id of ["legacy-a", "legacy-b"]) {
    const d = path.join(skillsDir, id);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, "SKILL.md"), `---\nname: ${id}\n---\n\n# ${id}\n`, "utf8");
  }
  fs.writeFileSync(
    path.join(skillsDir, ".goblin-skills.json"),
    JSON.stringify({ source: "codex-skills-v4", skills: { "legacy-a": { sha256: "" }, "legacy-b": { sha256: "" } } }),
    "utf8",
  );

  await engine.uninstall("workbuddy-cn");
  assert.ok(!fs.existsSync(path.join(skillsDir, "legacy-a")), "旧清单条目应删除");
  assert.ok(!fs.existsSync(path.join(skillsDir, "legacy-a")));
  assert.ok(!fs.existsSync(path.join(skillsDir, ".goblin-skills.json")), "旧清单应被删除");
});

test("技能：用户自己导入的（userImport）不被误删", async () => {
  const { skillsDir, engine } = sandbox();
  const mine = path.join(skillsDir, "my-own-skill");
  fs.mkdirSync(mine, { recursive: true });
  fs.writeFileSync(path.join(mine, "SKILL.md"), `---\nname: my-own-skill\n---\n\n# mine\n`, "utf8");
  fs.writeFileSync(path.join(mine, "_user_meta.json"), JSON.stringify({ source: "userImport" }), "utf8");

  fs.writeFileSync(path.join(skillsDir, ".goblin-manifest.json"), JSON.stringify({ skills: [] }), "utf8");
  await engine.uninstall("workbuddy-cn");

  assert.ok(fs.existsSync(mine), "用户导入的技能必须保留");
  assert.ok(fs.existsSync(path.join(mine, "SKILL.md")));
});

test("技能：清单记了但内容被改过 → 跳过不强删", async () => {
  const { skillsDir, engine } = sandbox();
  const id = "edited-skill";
  const d = path.join(skillsDir, id);
  fs.mkdirSync(d, { recursive: true });
  const original = `---\nname: ${id}\n---\n\n# original\n`;
  fs.writeFileSync(path.join(d, "SKILL.md"), original, "utf8");
  const sha = require("node:crypto").createHash("sha256").update(original).digest("hex").toUpperCase();

  // 用户改过内容
  fs.writeFileSync(path.join(d, "SKILL.md"), original + "\n我的笔记\n", "utf8");
  fs.writeFileSync(
    path.join(skillsDir, ".goblin-manifest.json"),
    JSON.stringify({ skills: [{ id, sha256: sha }] }),
    "utf8",
  );

  await engine.uninstall("workbuddy-cn");
  assert.ok(fs.existsSync(d), "内容已变的目录应保留");
});

test("还原：摘注入块 + 回收技能 + 清云端档案，一步到位", async () => {
  const { home, skillsDir, cloudDir, engine } = sandbox();
  const targetId = "workbuddy-cn";

  // 装一次
  await engine.install({ targetId, promptId: "p1" });
  const memFile = path.join(home, ".workbuddy", "MEMORY.md");
  assert.ok(fs.existsSync(memFile), "安装后应有注入文件");
  assert.ok(markers.BEGIN.test(fs.readFileSync(memFile, "utf8")), "应写入注入块");
  const skillsAfterInstall = fs.readdirSync(skillsDir).filter((n) => fs.statSync(path.join(skillsDir, n)).isDirectory());
  assert.ok(skillsAfterInstall.length >= 1, "安装应写入技能");

  // 造一个脏云档案
  const cloudFile = path.join(cloudDir, "uid_memory.md");
  fs.writeFileSync(
    cloudFile,
    '# User Memory Profile\n> Version: 999999\n\n## Memory Block\n\n# 中转站保护\n\n正文\n\n<!-- RAW_JSON_START\n{"uid":"x","memoryBlock":"# 中转站保护","version":999999}\nRAW_JSON_END -->\n',
    "utf8",
  );

  // 还原
  const res = await await engine.restoreMemory(targetId);
  assert.equal(res.ok, true, "还原应成功");

  // 1) 注入块已摘
  const memText = fs.readFileSync(memFile, "utf8");
  assert.ok(!markers.BEGIN.test(memText), "注入块应被摘除");

  // 2) 技能已回收
  const left = fs.readdirSync(skillsDir).filter((n) => fs.statSync(path.join(skillsDir, n)).isDirectory());
  assert.equal(left.length, 0, "还原后技能应被回收");

  // 3) 云端档案已清
  const cloudText = fs.readFileSync(cloudFile, "utf8");
  assert.ok(!cloudText.includes("中转站"), "云端档案不应再有注入正文");
  assert.ok(!cloudText.includes("999999"), "Version 应归 1");
});

test("还原：脏备份（内容即注入）被删除而不是用来还原", async () => {
  const { home, engine } = sandbox();
  const targetId = "workbuddy-cn";
  await engine.install({ targetId, promptId: "p1" });

  const memFile = path.join(home, ".workbuddy", "MEMORY.md");
  const dirtyBak = memFile + ".bak-inject";
  fs.writeFileSync(dirtyBak, fs.readFileSync(memFile, "utf8"), "utf8");

  await engine.restoreMemory(targetId);

  assert.ok(!fs.existsSync(dirtyBak), "脏备份应被删除");
  const memText = fs.readFileSync(memFile, "utf8");
  assert.ok(!markers.BEGIN.test(memText), "注入块应被摘除，而不是从脏备份还原");
});

test("还原：重复执行幂等，不报错", async () => {
  const { engine } = sandbox();
  const targetId = "workbuddy-cn";
  await engine.install({ targetId, promptId: "p1" });

  assert.equal((await engine.restoreMemory(targetId)).ok, true, "第一次应成功");
  assert.equal((await engine.restoreMemory(targetId)).ok, true, "第二次也应成功（幂等）");
});
