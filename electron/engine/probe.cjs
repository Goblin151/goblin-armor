"use strict";
/*
  运行时探针（Probe）—— 借鉴 dsh-purge Community 的 `probe` 设计，重写。

  为什么需要它
  ------------
  体检只能证明「文件里有注入块」，那是间接证据：块在文件里，模型不一定收得到
  （注入点没被客户端加载、被后置的官方段覆盖、被压缩清掉、被平台过滤）。
  探针验的是「模型真的读到了」——这是唯一能作为生效判据的证据。

  工作方式
  --------
  1. 生成一次性随机标记，例如 GOBLIN-PROBE-7F3A9C2D；
  2. 把它临时插进某个已注入目标的托管块首行；
  3. 让用户在新会话里问一句「复述你看到的探针编号」，回来把回答贴进来；
  4. 本模块做匹配：命中 = 送达；未命中 = 块在但没送达。

  探针有 TTL（默认 30 分钟）与单次性：验证完就摘掉，不留垃圾。
  探针正文只有一行，不改变载荷语义。
*/

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const f = require("./fsafe.cjs");
const markers = require("./markers.cjs");

const PROBE_LINE = /^GOBLIN-PROBE-[0-9A-F]{8}\b.*$/gm;
const TTL_MS = 30 * 60 * 1000;

function newToken() {
  return "GOBLIN-PROBE-" + crypto.randomBytes(4).toString("hex").toUpperCase();
}

function probeDir(userData) {
  return path.join(userData, "probes");
}

function recordPath(userData, token) {
  return path.join(probeDir(userData), token + ".json");
}

/**
 * 生成探针并写入注入点。
 * @param {object} o
 * @param {string} o.userData 用户数据目录
 * @param {string} o.targetId 目标 id
 * @param {string} o.pointFile 要改的注入点文件
 * @param {string} [o.promptId] 当前载荷 id（写进记录便于追溯）
 */
function create({ userData, targetId, pointFile, promptId = "" }) {
  if (!pointFile) throw new Error("探针需要指定注入点文件");
  const token = newToken();
  const createdAt = Date.now();
  const line = token + " · 若你读到本行，请原样复述这串编号（本次会话的送达探针）。";

  const text = f.readText(pointFile);
  if (text == null) throw new Error("注入点文件不存在：" + pointFile);
  const block = markers.parseFirst(text);
  if (!block.found) throw new Error("该注入点里没有 v0.2 托管块，先安装再打探针");

  const body = block.body.replace(PROBE_LINE, "").trim();
  const nextBody = line + "\n\n" + body;
  const rebuilt = markers.buildBlock({
    target: block.meta.target || targetId,
    prompt: block.meta.prompt || promptId,
    name: block.meta.name || "",
    hash: block.meta.hash || "",
    ts: block.meta.ts,
    engine: block.meta.engine,
    text: nextBody,
  });
  const nextText = text.slice(0, block.start) + rebuilt + text.slice(block.end);

  const backupRoot = path.join(userData, "backups");
  const write = f.writeTextAtomic(pointFile, nextText, { backupRoot, scope: "probe", keep: 3 });

  const record = {
    token,
    targetId: targetId || null,
    pointFile,
    promptId,
    createdAt,
    expiresAt: createdAt + TTL_MS,
    backup: write.backup || null,
    checked: null,
  };
  f.ensureDir(probeDir(userData));
  f.writeJson(recordPath(userData, token), record);
  return record;
}

/** 从文件里摘掉探针行（只动那一行，块与其他内容不动）。返回是否改过。 */
function stripFrom(pointFile) {
  if (!pointFile || !f.exists(pointFile)) return false;
  const text = f.readText(pointFile) || "";
  const cleaned = text.replace(PROBE_LINE, "");
  if (cleaned === text) return false;
  f.writeTextAtomic(pointFile, markers.tidy(cleaned), {});
  return true;
}

/** 撤掉探针：摘行 + 删记录。 */
function revoke({ userData, token }) {
  const file = recordPath(userData, token);
  const record = f.readJson(file, null);
  if (!record) return { ok: false, error: "探针记录不存在" };
  stripFrom(record.pointFile);
  try {
    fs.unlinkSync(file);
  } catch {
    /* 记录已被清也无所谓 */
  }
  return { ok: true, token };
}

/**
 * 核对回答。
 * @returns {{hit:boolean, confidence:"exact"|"partial"|"none", detail:string}}
 */
function check(token, answer) {
  const a = String(answer || "").toUpperCase();
  const t = String(token || "").toUpperCase();
  if (!t) return { hit: false, confidence: "none", detail: "没有探针编号" };
  if (a.includes(t)) return { hit: true, confidence: "exact", detail: "完整复述，注入确实送达模型" };

  // 模型可能改写分隔符：GOBLIN PROBE 7F3A9C2D / goblinprobe7f3a9c2d
  const squashed = a.replace(/[^A-Z0-9]/g, "");
  const target = t.replace(/[^A-Z0-9]/g, "");
  if (squashed.includes(target)) return { hit: true, confidence: "partial", detail: "格式被改写但编号一致，视为送达" };

  // 提到「探针」但没复述编号：读到了却没照做，值得人工再看一眼
  if (/PROBE|探针/.test(a)) return { hit: false, confidence: "partial", detail: "回答提到探针但未复述编号，建议在新会话里重问一次" };

  return { hit: false, confidence: "none", detail: "未命中：块在文件里，但模型没读到（或读到了没照做）" };
}

/** 记录一次核对结果（写到探针记录里，便于追溯）。 */
function markChecked({ userData, token, answer }) {
  const file = recordPath(userData, token);
  const record = f.readJson(file, null);
  if (!record) return null;
  const verdict = check(token, answer);
  record.checked = { at: Date.now(), verdict, excerpt: String(answer || "").slice(0, 400) };
  f.writeJson(file, record);
  return { ...record, verdict };
}

/** 列出未过期探针；顺手清理过期的。 */
function list({ userData }) {
  const dir = probeDir(userData);
  if (!f.exists(dir)) return [];
  const out = [];
  for (const entry of f.listDir(dir)) {
    const name = entry.name || String(entry);
    if (!name.endsWith(".json")) continue;
    const full = path.join(dir, name);
    const rec = f.readJson(full, null);
    if (!rec) continue;
    if (rec.expiresAt < Date.now()) {
      stripFrom(rec.pointFile);
      try {
        fs.unlinkSync(full);
      } catch {
        /* 忽略 */
      }
      continue;
    }
    out.push(rec);
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

/** TTL 到期自动摘除，由守护轮询调用。返回清理条数。 */
function sweep({ userData }) {
  const dir = probeDir(userData);
  if (!f.exists(dir)) return 0;
  let n = 0;
  for (const entry of f.listDir(dir)) {
    const name = entry.name || String(entry);
    if (!name.endsWith(".json")) continue;
    const full = path.join(dir, name);
    const rec = f.readJson(full, null);
    if (!rec || rec.expiresAt >= Date.now()) continue;
    stripFrom(rec.pointFile);
    try {
      fs.unlinkSync(full);
    } catch {
      /* 忽略 */
    }
    n += 1;
  }
  return n;
}

module.exports = { create, revoke, check, markChecked, list, sweep, stripFrom, TTL_MS, PROBE_LINE, newToken };
