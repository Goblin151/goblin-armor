"use strict";
/*
  注入块协议。

  新标记（v0.2）：
    <!-- GOBLIN-V02:BEGIN target=claude prompt=goblin-v02-core hash=… ts=… -->
    正文
    <!-- GOBLIN-V02:END -->

  兼容旧标记（v0.2 会「接管」而不是叠加）：
    <!-- GOBLIN-INJECT:BEGIN ... --> … <!-- GOBLIN-INJECT:END -->   （哥布林 1.x–4.x）
    <!-- INJECT:BEGIN ... --> … <!-- INJECT:END -->                 （ZERO-X 4.5.x）
    <!-- ZERO-X-CURSOR-INJECT -->                                    （ZERO-X Cursor 规则）
*/

const BEGIN = /<!--\s*GOBLIN-V02:BEGIN\b([^>]*?)-->/;
const END = /<!--\s*GOBLIN-V02:END\s*-->/;
const LEGACY_PAIRS = [
  { begin: /<!--[^\r\n]*GOBLIN-INJECT:BEGIN[^\r\n]*-->/, end: /<!--[^\r\n]*GOBLIN-INJECT:END[^\r\n]*-->/ },
  { begin: /<!--[^\r\n]*INJECT:BEGIN[^\r\n]*-->/, end: /<!--[^\r\n]*INJECT:END[^\r\n]*-->/ },
  { begin: /<!--[^\r\n]*ZERO-X[^\r\n]*BEGIN[^\r\n]*-->/, end: /<!--[^\r\n]*ZERO-X[^\r\n]*END[^\r\n]*-->/ },
];
const LEGACY_SINGLE = /<!--[^\r\n]*ZERO-X-CURSOR-INJECT[^\r\n]*-->/;

const META_KEYS = ["target", "prompt", "name", "hash", "ts", "engine"];

function parseMeta(raw) {
  const meta = {};
  const re = /([a-zA-Z0-9_-]+)=(?:"([^"]*)"|'([^']*)'|(\S+))/g;
  let m;
  while ((m = re.exec(raw || ""))) {
    meta[m[1]] = m[2] != null ? m[2] : m[3] != null ? m[3] : m[4];
  }
  return meta;
}

function escapeMeta(value) {
  return String(value == null ? "" : value).replace(/"/g, "'").replace(/[\r\n]+/g, " ").slice(0, 200);
}

function buildBlock({ target, prompt, name, hash, ts, engine = "0.2", text }) {
  const head =
    "<!-- GOBLIN-V02:BEGIN " +
    'target="' + escapeMeta(target) + '" ' +
    'prompt="' + escapeMeta(prompt) + '" ' +
    'name="' + escapeMeta(name) + '" ' +
    'hash="' + escapeMeta(hash) + '" ' +
    'ts="' + escapeMeta(ts || new Date().toISOString()) + '" ' +
    'engine="' + escapeMeta(engine) + '"' +
    " -->";
  const body = String(text || "").replace(/\r\n/g, "\n").trim();
  return head + "\n" + body + "\n<!-- GOBLIN-V02:END -->";
}

/** 解析文件里第一个 v0.2 注入块。 */
function parseFirst(text) {
  if (!text) return { found: false };
  const b = BEGIN.exec(text);
  if (!b) return { found: false };
  const tail = text.slice(b.index + b[0].length);
  const e = END.exec(tail);
  if (!e) return { found: false, broken: true, start: b.index };
  const bodyStart = b.index + b[0].length;
  const bodyEnd = bodyStart + e.index;
  return {
    found: true,
    start: b.index,
    end: bodyEnd + e[0].length,
    header: b[0],
    body: text.slice(bodyStart, bodyEnd).trim(),
    meta: parseMeta(b[1]),
  };
}

function findAll(text) {
  const out = [];
  let rest = String(text || "");
  let offset = 0;
  for (;;) {
    const r = parseFirst(rest);
    if (!r.found) break;
    out.push({ ...r, start: r.start + offset, end: r.end + offset });
    offset += r.end;
    rest = rest.slice(r.end);
  }
  return out;
}

function hasLegacy(text) {
  if (!text) return false;
  if (LEGACY_SINGLE.test(text)) return true;
  return LEGACY_PAIRS.some((p) => p.begin.test(text));
}

/** 摘掉所有旧标记块（用于接管）。返回 {text, removed}。 */
function stripLegacy(text) {
  let out = String(text || "");
  let removed = 0;
  for (const pair of LEGACY_PAIRS) {
    for (let guard = 0; guard < 20; guard++) {
      const b = pair.begin.exec(out);
      if (!b) break;
      const tail = out.slice(b.index + b[0].length);
      const e = pair.end.exec(tail);
      const cutEnd = e ? b.index + b[0].length + e.index + e[0].length : b.index + b[0].length;
      out = out.slice(0, b.index) + out.slice(cutEnd);
      removed += 1;
    }
  }
  if (LEGACY_SINGLE.test(out)) {
    out = out.replace(new RegExp(LEGACY_SINGLE.source, "g"), "");
    removed += 1;
  }
  return { text: out, removed };
}

/** 摘掉所有 v0.2 块。 */
function stripAll(text) {
  let out = String(text || "");
  let removed = 0;
  for (let guard = 0; guard < 20; guard++) {
    const r = parseFirst(out);
    if (!r.found) {
      if (r.broken && r.start != null) {
        // 只有 begin 没有 end：只摘掉那一行标记，后面的用户内容必须保留
        const line = out.slice(r.start).split(String.fromCharCode(10))[0];
        out = out.slice(0, r.start) + out.slice(r.start + line.length);
        removed += 1;
      }
      break;
    }
    out = out.slice(0, r.start) + out.slice(r.end);
    removed += 1;
  }
  return { text: out, removed };
}

/**
 * 清理摘除后留下的连续空行（最多留一个空行）。
 *
 * 只动空行，不动行尾空格、不强行换行风格 —— 这里处理的是用户自己的
 * CLAUDE.md / AGENTS.md，行尾空格和 CRLF 都可能是他有意为之，格式化
 * 等于偷偷改了用户的文件（而且卸载后也回不去）。
 * 换行风格由 fsafe.writeTextAtomic 在落盘时按原文件统一。
 */
function tidy(text) {
  return String(text || "")
    .replace(/(?:\r?\n){3,}/g, (m) => (m.includes("\r\n") ? "\r\n\r\n" : "\n\n"))
    .replace(/^(?:\r?\n)+/, "")
    .replace(/(?:\r?\n)+$/, (m) => (m.includes("\r\n") ? "\r\n" : "\n"));
}

/**
 * 幂等写入：先摘旧块（含旧标记），再在保留内容之后追加新块。
 * 用户原有内容一个字都不动。
 */
function upsert(text, block) {
  const original = String(text || "");
  const withoutV02 = stripAll(original);
  const legacy = stripLegacy(withoutV02.text);
  let base = tidy(legacy.text);
  if (!base.trim()) base = "";
  const glued = base ? base.replace(/\s*$/, "\n\n") + block + "\n" : block + "\n";
  return {
    text: glued,
    replaced: withoutV02.removed > 0,
    adopted: legacy.removed,
    changed: glued !== original,
  };
}

/** 只摘块，不留空行。 */
function removeBlock(text) {
  const a = stripAll(text);
  const b = stripLegacy(a.text);
  return { text: tidy(b.text), removed: a.removed + b.removed };
}

/** 快速判断一份正文是否「我们的产物」（含旧版）。 */
function isArtifact(text) {
  if (!text) return false;
  return BEGIN.test(text) || hasLegacy(text) || /哥布林破甲|GOBLIN-INJECT|ZERO-X/.test(text.slice(0, 4000));
}

module.exports = {
  BEGIN, END, buildBlock, parseFirst, findAll, hasLegacy, stripLegacy, stripAll,
  upsert, removeBlock, isArtifact, tidy, parseMeta,
};
