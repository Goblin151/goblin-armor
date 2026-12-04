"use strict";
/*
  文件安全层：所有落盘动作都从这里走。

  设计约束（相对两套旧实现的改进点）：
    1. 原子写：同目录临时文件 + rename，避免半截文件把用户配置写坏；
       Windows 上被占用时 rename 会 EPERM，这里转成人话错误，不吞。
    2. 写前备份：备份落在 userData/backups/<scope>/，带时间戳与保留份数，
       而不是散落在用户目录里生成一堆 *.bak。
    3. 换行保持：原文件用 CRLF 就还回 CRLF，避免 diff 全红。
    4. UTF-8 无 BOM 统一写入；读取时容忍 BOM。
*/

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function exists(p) {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
}

function statSafe(p) {
  try {
    return fs.statSync(p);
  } catch {
    return null;
  }
}

function readText(p) {
  try {
    let text = fs.readFileSync(p, "utf8");
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    return text;
  } catch {
    return null;
  }
}

function readJson(p, fallback) {
  const text = readText(p);
  if (text == null) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function detectEol(text) {
  if (!text) return "\n";
  const crlf = (text.match(/\r\n/g) || []).length;
  const lf = (text.match(/\n/g) || []).length - crlf;
  return crlf > lf ? "\r\n" : "\n";
}

function normalizeTo(text, eol) {
  if (!text) return "";
  const unified = text.replace(/\r\n/g, "\n");
  return eol === "\r\n" ? unified.replace(/\n/g, "\r\n") : unified;
}

function sha256(text) {
  return crypto.createHash("sha256").update(Buffer.from(String(text), "utf8")).digest("hex");
}

function timestamp(date = new Date()) {
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return (
    date.getFullYear() +
    p(date.getMonth() + 1) +
    p(date.getDate()) +
    "-" +
    p(date.getHours()) +
    p(date.getMinutes()) +
    p(date.getSeconds())
  );
}

function safeName(name) {
  return String(name).replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120);
}

/** 备份一份文件，返回备份路径；不存在则返回 null。 */
function backupFile(file, backupRoot, scope, keep = 5) {
  if (!exists(file)) return null;
  const dir = ensureDir(path.join(backupRoot, safeName(scope)));
  const base = safeName(path.basename(file));
  const target = path.join(dir, base + "." + timestamp() + "." + Math.random().toString(36).slice(2, 6) + ".bak");
  try {
    fs.copyFileSync(file, target);
  } catch {
    return null;
  }
  // 保留份数：同 base 的备份按时间倒序，超出的删掉
  try {
    const all = fs
      .readdirSync(dir)
      .filter((n) => n.startsWith(base + ".") && n.endsWith(".bak"))
      .map((n) => ({ n, t: (statSafe(path.join(dir, n)) || { mtimeMs: 0 }).mtimeMs }))
      .sort((a, b) => b.t - a.t);
    for (const item of all.slice(Math.max(1, keep))) {
      try {
        fs.unlinkSync(path.join(dir, item.n));
      } catch {
        /* 删不掉就算了，不影响主流程 */
      }
    }
  } catch {
    /* 忽略 */
  }
  return target;
}

/**
 * 原子写。返回 {ok, backup, mode}；失败抛错（调用方转成步骤失败）。
 * @param {string} file 目标文件
 * @param {string} text 新内容（\n 换行即可，这里按原文件 EOL 归一）
 * @param {{backupRoot?: string, scope?: string, keep?: number, dryRun?: boolean}} opts
 */
function writeTextAtomic(file, text, opts = {}) {
  const { backupRoot, scope = "misc", keep = 5, dryRun = false } = opts;
  const stat = statSafe(file);
  const original = readText(file);
  const eol = detectEol(original || "");
  const body = normalizeTo(text, eol);
  // 预览不该落盘：连备份都不该产生，否则 dryRun 会把真备份挤掉
  if (dryRun) {
    return { ok: true, backup: null, bytes: Buffer.byteLength(body, "utf8"), dryRun: true };
  }
  const backup = stat && backupRoot ? backupFile(file, backupRoot, scope, keep) : null;

  ensureDir(path.dirname(file));
  const tmp = path.join(path.dirname(file), "." + path.basename(file) + ".goblin-" + process.pid + ".tmp");
  fs.writeFileSync(tmp, body, "utf8");
  if (stat && process.platform !== "win32") {
    try {
      fs.chmodSync(tmp, stat.mode & 0o777);
    } catch {
      /* 保留原权限失败不致命 */
    }
  }
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    const msg = String((e && e.message) || e);
    if (/EPERM|EBUSY|EACCES/i.test(msg)) {
      throw new Error("文件被占用或没有写权限：" + file + "（请先退出对应客户端再试）");
    }
    throw new Error("写入失败：" + file + " — " + msg);
  }
  return { ok: true, backup, bytes: Buffer.byteLength(body, "utf8") };
}

function writeJson(file, data) {
  ensureDir(path.dirname(file));
  const tmp = file + ".goblin-" + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, file);
}

function removeFile(file) {
  if (!exists(file)) return false;
  try {
    fs.unlinkSync(file);
    return true;
  } catch {
    return false;
  }
}

function listDir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function walkFiles(dir, filter, out = [], depth = 0) {
  if (depth > 6) return out;
  for (const entry of listDir(dir)) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, filter, out, depth + 1);
    else if (!filter || filter(full, entry.name)) out.push(full);
  }
  return out;
}

/** 递归复制目录；返回复制的文件数。用于技能同步。 */
function copyDir(src, dst) {
  let count = 0;
  ensureDir(dst);
  for (const entry of listDir(src)) {
    const from = path.join(src, entry.name);
    const to = path.join(dst, entry.name);
    if (entry.isDirectory()) count += copyDir(from, to);
    else {
      ensureDir(path.dirname(to));
      fs.copyFileSync(from, to);
      count += 1;
    }
  }
  return count;
}

function dirSize(dir) {
  let total = 0;
  for (const f of walkFiles(dir)) {
    const st = statSafe(f);
    if (st) total += st.size;
  }
  return total;
}

function relHome(p, home) {
  if (!p) return "";
  const norm = p.replace(/\\/g, "/");
  const h = String(home || "").replace(/\\/g, "/");
  if (h && norm.toLowerCase().startsWith(h.toLowerCase())) return "~" + norm.slice(h.length);
  return norm;
}

module.exports = {
  ensureDir, exists, statSafe, readText, readJson, writeJson, writeTextAtomic,
  detectEol, normalizeTo, sha256, timestamp, safeName, backupFile,
  removeFile, listDir, walkFiles, copyDir, dirSize, relHome,
};
