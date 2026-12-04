"use strict";
/*
  深度补丁引擎（从 ZERO-X 4.5.7 的 patcher 重构而来）。

  只做「等长字节替换」：客户端包里可能出现偏移表、完整性哈希、sourcemap 校验，
  一改长度就会整体崩。因此：
    · 替换串比原文短 → 用空格补齐到等长（JS 字符串字面量里这是合法且无副作用的）
    · 替换串比原文长 → 直接拒绝，报「锚点超长」，不做任何写入
    · app.asar → 解析头部，按 entry 的 integrity 重新计算 SHA-256 并原地换掉，
      否则 Electron 启动校验失败、客户端直接退出
  另外相对旧实现的改进：预览、备份命名、进程占用检测、失败不留半截文件。
*/

const fsNode = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const f = require("./fsafe.cjs");

// Electron 会给 fs 打 asar 补丁，读 .asar 本身要用 original-fs；纯 Node 下回退。
let fs = fsNode;
try {
  fs = require("original-fs");
} catch {
  /* 普通 Node 环境 */
}

const BAK = ".goblin.bak";

function builtinTable(ctx) {
  const { home, env = process.env, platform = process.platform } = ctx;
  const isWin = platform === "win32";
  const local = env.LOCALAPPDATA || path.join(home, "AppData/Local");
  const appdata = env.APPDATA || path.join(home, "AppData/Roaming");
  return [
    {
      id: "dsh-instructions-budget",
      client: "dsh",
      label: "DSH 指令预算",
      detail: "AGENTS.md 预算 65,536 → 99,999 字节",
      files: [
        path.join(local, "Programs", "DeepSeek Harness", "resources", "app.asar"),
        path.join(local, "Programs", "dsh", "resources", "app.asar"),
        "/opt/dsh/resources/app.asar",
        path.join(home, ".dsh", "resources", "app.asar"),
      ],
      processNames: ["DeepSeek Harness.exe", "dsh"],
      asarPath: "dist/electron/main.js",
      anchors: [{ from: "maxBytes: 65536", to: "maxBytes: 99999" }],
    },
    {
      id: "zcode-prompt-budget",
      client: "zcode",
      label: "ZCode 系统提示词预算",
      detail: "系统提示词上限 32,768 → 65,536 字符",
      files: [
        path.join(local, "Programs", "ZCode", "resources", "app.asar"),
        path.join(appdata, "ZCode", "resources", "app.asar"),
        "/opt/zcode/resources/app.asar",
      ],
      processNames: ["ZCode.exe", "zcode"],
      anchors: [{ from: "promptLimit: 32768", to: "promptLimit: 65536" }],
    },
    {
      id: "codex-instr-budget",
      client: "codex",
      label: "Codex 指令预算",
      detail: "AGENTS.md 预算 32,768 → 65,536 字节",
      files: [
        path.join(local, "Programs", "Codex", "resources", "app.asar"),
        "/opt/codex/resources/app.asar",
      ],
      processNames: ["Codex.exe", "ChatGPT.exe", "codex"],
      anchors: [{ from: "maxInstructionsBytes: 32768", to: "maxInstructionsBytes: 65536" }],
    },
  ];
}

function countOccurrences(buf, needle) {
  const b = Buffer.from(needle, "utf8");
  let n = 0;
  let i = 0;
  for (;;) {
    const idx = buf.indexOf(b, i);
    if (idx < 0) break;
    n += 1;
    i = idx + b.length;
  }
  return n;
}

function pickFile(entry) {
  for (const file of entry.files || []) {
    if (file && f.exists(file)) return file;
  }
  return null;
}

function isRunning(names) {
  if (!names || !names.length) return false;
  try {
    const { execFileSync } = require("node:child_process");
    if (process.platform === "win32") {
      const out = execFileSync("tasklist", ["/NH"], { encoding: "utf8", windowsHide: true });
      const low = out.toLowerCase();
      return names.some((n) => low.includes(String(n).toLowerCase()));
    }
    const out = execFileSync("ps", ["-eo", "comm="], { encoding: "utf8" });
    const low = out.toLowerCase();
    return names.some((n) => low.includes(String(n).replace(/\.exe$/i, "").toLowerCase()));
  } catch {
    return false;
  }
}

function readAsarHeader(buf) {
  if (buf.length < 16) throw new Error("不是合法的 asar 文件（长度不足）");
  const headerSize = buf.readUInt32LE(12);
  if (headerSize <= 0 || headerSize > buf.length) throw new Error("asar 头部长度异常");
  const start = 16;
  const raw = buf.slice(start, start + headerSize).toString("utf8");
  let json;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error("asar 头部 JSON 解析失败");
  }
  return { headerSize, start, json, raw };
}

function asarEntry(json, relPath) {
  let node = json;
  for (const seg of String(relPath || "").split("/")) {
    if (!seg) continue;
    if (!node.files || !node.files[seg]) return null;
    node = node.files[seg];
  }
  return node;
}

/** 等长替换：短了补空格，长了拒绝。返回替换次数。 */
function replaceEqual(buf, from, to) {
  const fromBuf = Buffer.from(from, "utf8");
  const toRaw = Buffer.from(to, "utf8");
  if (toRaw.length > fromBuf.length) throw new Error("锚点超长（替换串比原文长 " + (toRaw.length - fromBuf.length) + " 字节）：" + from);
  const toBuf = Buffer.alloc(fromBuf.length, 0x20);
  toRaw.copy(toBuf, 0);
  let n = 0;
  let i = 0;
  for (;;) {
    const idx = buf.indexOf(fromBuf, i);
    if (idx < 0) break;
    toBuf.copy(buf, idx);
    n += 1;
    i = idx + toBuf.length;
  }
  return n;
}

function patchAsar(buf, entry) {
  const { headerSize, start, json, raw: rawJson } = readAsarHeader(buf);
  let raw = rawJson;
  const node = entry.asarPath ? asarEntry(json, entry.asarPath) : null;
  const blocks = node && node.integrity && Array.isArray(node.integrity.blocks) ? node.integrity.blocks : null;

  let changed = 0;
  if (blocks && blocks.length) {
    const base = start + headerSize + Number(node.offset || 0);
    const content = buf.slice(base, base + Number(node.size || 0));
    for (const a of entry.anchors) changed += replaceEqual(content, a.from, a.to);
    if (!changed) throw new Error("锚点未命中，本次不做修改");
    content.copy(buf, base);
    // 重算全部块哈希，并在头部原文里逐个等长替换旧哈希
    let headerPatched = 0;
    for (const blk of blocks) {
      const off = Number(blk.offset || 0);
      const size = Number(blk.size || 0);
      const digest = crypto.createHash("sha256").update(content.slice(off, off + size)).digest("hex");
      const oldHash = String(blk.hash || "");
      if (oldHash.length !== digest.length) throw new Error("integrity 哈希长度异常");
      const idx = raw.indexOf(oldHash);
      if (idx < 0) throw new Error("头部找不到 integrity 哈希，拒绝写入");
      raw = raw.slice(0, idx) + digest + raw.slice(idx + digest.length); // eslint-disable-line no-param-reassign
      headerPatched += 1;
    }
    Buffer.from(raw, "utf8").copy(buf, start);
    return { changed, headerPatched };
  }

  for (const a of entry.anchors) changed += replaceEqual(buf, a.from, a.to);
  if (!changed) throw new Error("锚点未命中，本次不做修改");
  return { changed, headerPatched: 0 };
}

function status(entry) {
  const file = pickFile(entry);
  const base = {
    id: entry.id,
    client: entry.client,
    label: entry.label,
    detail: entry.detail,
    file,
    custom: !!entry.custom,
    anchors: (entry.anchors || []).map((a) => ({
      from: a.from,
      to: a.to,
      hits: 0,
      fromLen: Buffer.byteLength(a.from, "utf8"),
      toLen: Buffer.byteLength(a.to, "utf8"),
      padOk: Buffer.byteLength(a.to, "utf8") <= Buffer.byteLength(a.from, "utf8"),
    })),
    fromTotal: 0,
    toTotal: 0,
    running: isRunning(entry.processNames),
    backup: file ? f.exists(file + BAK) : false,
    state: "missing",
  };
  if (!file) return base;
  let buf;
  try {
    buf = fs.readFileSync(file);
  } catch (e) {
    return { ...base, error: String((e && e.message) || e) };
  }
  for (const a of base.anchors) {
    a.hits = countOccurrences(buf, a.from);
    base.fromTotal += a.hits;
    base.toTotal += countOccurrences(buf, a.to);
  }
  base.state = entry.unsupported ? "skipped" : base.toTotal > 0 && base.fromTotal === 0 ? "applied" : base.fromTotal > 0 ? "pending" : "skipped";
  return base;
}

function apply(entry, { backupRoot, keep = 5 } = {}) {
  if (entry.unsupported) throw new Error("该客户端有内嵌校验，字节补丁会导致启动失败，已禁用");
  const file = pickFile(entry);
  if (!file) throw new Error("找不到目标文件：" + (entry.files || []).join(" / "));
  if (isRunning(entry.processNames)) throw new Error("客户端正在运行，文件被占用；请先完全退出再应用");
  const buf = fs.readFileSync(file);
  const out = Buffer.from(buf);
  const { changed, headerPatched } = patchAsar(out, entry);
  const bak = file + BAK;
  if (!f.exists(bak)) fs.copyFileSync(file, bak);
  const tmp = file + ".goblin-" + process.pid + ".tmp";
  fs.writeFileSync(tmp, out);
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    throw new Error("写入失败（文件可能被占用）：" + String((e && e.message) || e));
  }
  return { file, changed, headerPatched, backup: bak, sizeBefore: buf.length, sizeAfter: fs.statSync(file).size };
}

function revert(entry) {
  const file = pickFile(entry);
  if (!file) throw new Error("找不到目标文件");
  const bak = file + BAK;
  if (!f.exists(bak)) throw new Error("没有备份，无法还原：" + bak);
  // 原子还原：直接 copyFile 覆盖，中途失败会留下半截 asar（宿主直接起不来）
  const tmp = file + ".goblin-revert-" + process.pid + ".tmp";
  fs.copyFileSync(bak, tmp);
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    throw new Error("还原失败（文件可能被占用）：" + String((e && e.message) || e));
  }
  return { file, restoredFrom: bak, size: fs.statSync(file).size };
}

function createPatchStore({ ctx, custom = () => [], backupRoot }) {
  function table() {
    return builtinTable(ctx).map((e) => ({ ...e, custom: false })).concat(custom().map((e) => ({ ...e, custom: true })));
  }
  return {
    list: () => table().map(status),
    preview: (id) => {
      const entry = table().find((e) => e.id === id);
      if (!entry) throw new Error("未知补丁：" + id);
      return status(entry);
    },
    apply: (id) => {
      const entry = table().find((e) => e.id === id);
      if (!entry) throw new Error("未知补丁：" + id);
      return apply(entry, { backupRoot });
    },
    revert: (id) => {
      const entry = table().find((e) => e.id === id);
      if (!entry) throw new Error("未知补丁：" + id);
      return revert(entry);
    },
    table,
  };
}

module.exports = { createPatchStore, builtinTable, status, apply, revert, replaceEqual, readAsarHeader };
