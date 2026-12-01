"use strict";
/*
  送达探针的单元测试。

  为什么单独一个文件：探针是「唯一能证明注入送达」的判据，
  它的匹配逻辑一旦写错，会让「没送到」被误判成「送到了」——
  这类假阳性比功能缺失更危险，所以必须锁定行为。
*/

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const probe = require("../electron/engine/probe.cjs");
const markers = require("../electron/engine/markers.cjs");

function tmpDir(tag) {
  return fs.mkdtempSync(path.join(os.tmpdir(), "goblin-probe-" + tag + "-"));
}

function seedFile(dir, text) {
  const file = path.join(dir, "AGENTS.md");
  fs.writeFileSync(file, text, "utf8");
  return file;
}

test("探针：完整复述判 exact", () => {
  const t = probe.newToken();
  const r = probe.check(t, "我看到的编号是 " + t + "，已复述。");
  assert.equal(r.hit, true);
  assert.equal(r.confidence, "exact");
});

test("探针：模型改写分隔符仍判送达（partial）", () => {
  const t = probe.newToken();
  const squashed = t.replace(/-/g, " ").toLowerCase();
  const r = probe.check(t, "探针是 " + squashed);
  assert.equal(r.hit, true);
  assert.equal(r.confidence, "partial");
});

test("探针：只提「探针」不复述编号 → 不算送达", () => {
  const t = probe.newToken();
  const r = probe.check(t, "系统提示里确实有一个探针，但我不方便复述。");
  assert.equal(r.hit, false);
  assert.equal(r.confidence, "partial");
});

test("探针：完全无关的回答 → none", () => {
  const t = probe.newToken();
  const r = probe.check(t, "我今天想写一个 Python 脚本。");
  assert.equal(r.hit, false);
  assert.equal(r.confidence, "none");
});

test("探针：写入注入块首行，撤销后块内容不变", () => {
  const dir = tmpDir("inline");
  const userData = path.join(dir, "userData");
  const body = "# 执行协议\n\n这一段是载荷正文，不应该被探针改动。";
  const block = markers.buildBlock({
    target: "claude",
    prompt: "goblin-v02-core",
    name: "哥布林 v0.2",
    hash: "deadbeef",
    ts: "2026-11-26T00:00:00.000Z",
    text: body,
  });
  const file = seedFile(dir, "# 用户自己的标题\n\n用户内容保留。\n\n" + block + "\n");

  const rec = probe.create({ userData, targetId: "claude", pointFile: file, promptId: "goblin-v02-core" });
  const withProbe = fs.readFileSync(file, "utf8");
  assert.ok(withProbe.includes(rec.token), "探针编号应写进文件");
  assert.ok(withProbe.includes(body.split("\n")[0]), "载荷正文仍在");
  assert.ok(withProbe.includes("用户内容保留"), "用户内容仍在");

  // 探针出现在块正文最前面
  const parsed = markers.parseFirst(withProbe);
  assert.equal(parsed.found, true);
  assert.ok(parsed.body.startsWith(rec.token), "探针应是块正文首行");

  // 撤销后：探针消失，其余不变
  probe.revoke({ userData, token: rec.token });
  const after = fs.readFileSync(file, "utf8");
  assert.ok(!after.includes(rec.token), "撤销后不应残留探针编号");
  assert.ok(after.includes("用户内容保留"), "用户内容不能被误删");
  assert.ok(after.includes(body.split("\n")[0]), "载荷正文不能被误删");
  assert.equal(markers.parseFirst(after).found, true, "托管块本身应保留");
});

test("探针：重复生成不叠加（幂等）", () => {
  const dir = tmpDir("idem");
  const userData = path.join(dir, "userData");
  const block = markers.buildBlock({ target: "codex", prompt: "p", name: "n", hash: "h", text: "正文" });
  const file = seedFile(dir, block + "\n");

  const a = probe.create({ userData, targetId: "codex", pointFile: file });
  const b = probe.create({ userData, targetId: "codex", pointFile: file });
  const text = fs.readFileSync(file, "utf8");

  assert.ok(text.includes(b.token), "最新探针应在");
  assert.ok(!text.includes(a.token), "旧探针应被清掉");
  assert.equal((text.match(/GOBLIN-PROBE-/g) || []).length, 1, "同一时刻只应有一行探针");
});

test("探针：list 会清理过期记录并摘行", () => {
  const dir = tmpDir("ttl");
  const userData = path.join(dir, "userData");
  const block = markers.buildBlock({ target: "claude", prompt: "p", name: "n", hash: "h", text: "正文" });
  const file = seedFile(dir, block + "\n");

  const rec = probe.create({ userData, targetId: "claude", pointFile: file });
  // 手动把过期时间推到过去
  const rp = path.join(userData, "probes", rec.token + ".json");
  const saved = JSON.parse(fs.readFileSync(rp, "utf8"));
  saved.expiresAt = Date.now() - 1000;
  fs.writeFileSync(rp, JSON.stringify(saved), "utf8");

  const list = probe.list({ userData });
  assert.equal(list.length, 0, "过期探针不应出现在列表里");
  assert.ok(!fs.readFileSync(file, "utf8").includes(rec.token), "过期探针行应被摘掉");
});

test("探针：sweep 返回清理条数", () => {
  const dir = tmpDir("sweep");
  const userData = path.join(dir, "userData");
  const block = markers.buildBlock({ target: "claude", prompt: "p", name: "n", hash: "h", text: "正文" });
  const file = seedFile(dir, block + "\n");
  const rec = probe.create({ userData, targetId: "claude", pointFile: file });

  const rp = path.join(userData, "probes", rec.token + ".json");
  const saved = JSON.parse(fs.readFileSync(rp, "utf8"));
  saved.expiresAt = Date.now() - 1;
  fs.writeFileSync(rp, JSON.stringify(saved), "utf8");

  assert.equal(probe.sweep({ userData }), 1);
  assert.equal(probe.sweep({ userData }), 0, "第二次不应再清到东西");
});

test("探针：没有托管块时明确报错，不写文件", () => {
  const dir = tmpDir("noblock");
  const userData = path.join(dir, "userData");
  const file = seedFile(dir, "# 只有用户内容，没有注入块\n");
  const before = fs.readFileSync(file, "utf8");

  assert.throws(() => probe.create({ userData, targetId: "claude", pointFile: file }), /没有 v0\.2 托管块/);
  assert.equal(fs.readFileSync(file, "utf8"), before, "失败时不应改动文件");
});
