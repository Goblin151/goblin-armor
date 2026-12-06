"use strict";
/*
  守护（Watchtower）。

  三个观察器合在一个轮询里，避免旧版那样三条定时器互不知情：
    1. 漂移守护：记录里的注入块被客户端改写/删除 → 自动补写（可关）
    2. 压缩提示：Codex 会话出现压缩标记 → 提示用户重新发激活词
    3. 云端记忆：WorkBuddy 的 memory/*_memory.md 档案被回写 → 报告差异

  轮询间隔 45s：注入是低频操作，没必要更快；每次只读少量文本，开销可忽略。
*/

const fs = require("node:fs");
const path = require("node:path");
const f = require("./fsafe.cjs");
const markers = require("./markers.cjs");

const COMPACT_MARKERS = [
  "compacted",
  "compaction",
  "summary of the conversation",
  "conversation summary",
  "对话已压缩",
  "上下文已压缩",
  "对话摘要",
];

function createWatcher({ getTargets, installs, prefs, verifySync, reinstall, log, notify, probeSweep = () => 0 }) {
  let timer = null;
  let lastEvent = null;
  let running = false;
  const retryAt = new Map(); // targetId -> 下次允许自动修复的时间
  const knownSessions = new Map();

  function status() {
    return {
      enabled: !!prefs().autoHeal,
      watching: getTargets().filter((t) => t.points.length).length,
      lastEvent: lastEvent || undefined,
    };
  }

  function emitEvent(text, level = "info") {
    lastEvent = { ts: Date.now(), text };
    log(level, "watch", text);
    notify(level, text);
  }

  function checkDrift() {
    const state = installs();
    for (const target of getTargets()) {
      const inst = state[target.id];
      if (!inst) continue;
      if (!target.points.length) continue;
      const v = verifySync(target, inst.hash);
      if (v.found) continue;
      const now = Date.now();
      const next = retryAt.get(target.id) || 0;
      if (now < next) continue;
      retryAt.set(target.id, now + 5 * 60 * 1000);
      if (!prefs().autoHeal) {
        emitEvent(target.name + " 的注入块疑似丢失（已关闭自动补写）", "warn");
        continue;
      }
      emitEvent(target.name + " 的注入块丢失，正在自动补写", "warn");
      Promise.resolve(reinstall(target.id, inst.promptId))
        .then((res) => {
          if (res && res.ok) emitEvent(target.name + " 已自动恢复注入", "info");
          else emitEvent(target.name + " 自动补写失败：" + (res && res.error ? res.error : "未知原因"), "error");
        })
        .catch((e) => emitEvent(target.name + " 自动补写异常：" + String(e.message), "error"));
    }
  }

  function checkCompaction() {
    const home = process.env.HOME || process.env.USERPROFILE || "";
    const dir = path.join(process.env.CODEX_HOME || path.join(home, ".codex"), "sessions");
    const files = f.walkFiles(dir, (p) => /rollout-.*\.jsonl$/.test(path.basename(p)), [], 0);
    for (const file of files.slice(-20)) {
      const st = f.statSafe(file);
      if (!st) continue;
      const known = knownSessions.get(file);
      if (!known) {
        knownSessions.set(file, st.size);
        continue;
      }
      if (st.size <= known) {
        knownSessions.set(file, st.size);
        continue;
      }
      let chunk = "";
      let fd = null;
      try {
        fd = fs.openSync(file, "r");
        const len = Math.min(st.size - known, 64 * 1024);
        const buf = Buffer.alloc(len);
        fs.readSync(fd, buf, 0, len, known);
        chunk = buf.toString("utf8");
      } catch {
        knownSessions.set(file, st.size);
        continue;
      } finally {
        // readSync 抛错时也要关掉，否则长期运行会攒下一堆句柄
        if (fd !== null) {
          try {
            fs.closeSync(fd);
          } catch {
            /* ignore */
          }
        }
      }
      knownSessions.set(file, st.size);
      const low = chunk.toLowerCase();
      if (COMPACT_MARKERS.some((m) => low.includes(m))) {
        emitEvent("检测到上下文压缩：在新会话里重新发一次激活词即可恢复", "warn");
      }
    }
  }

  /*
    云端记忆自愈（对齐 v4.4 的 WorkBuddyGuard）。

    原来只做检测：档案里找不到 GOBLIN-V02 块 → 报「未包含注入内容，建议重新安装」。
    但 WorkBuddy 的云记忆档案里根本不会有块——它是 `## Memory Block` 段 + RAW_JSON
    的固定结构，脚本写的是纯文本。于是装了也会一直 WARN，每 45 秒一条，纯噪音。

    v4.4 的做法是：读 `.goblin-state.json` 拿到 memoryFile（脚本写的载荷原文）
    与 archives 列表，逐档案比对 Memory Block 段，不匹配就重写。这里照这个来：
    先自愈，只有写不进去才报。
  */
  const MEMORY_BLOCK_RE = /## Memory Block\r?\n\r?\n([\s\S]*?)\r?\n\r?\n---/;

  function writeCloudArchive(arch, block, st) {
    const now = new Date().toISOString().replace(/\.\d+Z$/, ".000Z");
    let uid = st.uid || "";
    const cur = f.readText(arch);
    if (cur) {
      const m = /"uid"\s*:\s*"([^"]+)"/.exec(cur);
      if (m) uid = m[1];
    }
    if (!uid) uid = path.basename(arch).replace(/_memory\.md$/, "");
    const ver = st.version ?? 999999;
    const profile = { uid, memoryBlock: block, updatedAt: now, version: ver };
    const md =
      "# User Memory Profile\n> Last updated: " + now + "\n> Version: " + ver + "\n\n" +
      "## Memory Block\n\n" + block + "\n\n---\n\n" +
      "<!-- RAW_JSON_START\n" + JSON.stringify(profile, null, 2) + "\nRAW_JSON_END -->\n";
    try {
      // 有些客户端会把档案置成只读；写前放开，写完收回（Windows 上 chmod 无效，忽略）
      try {
        if (fs.existsSync(arch)) fs.chmodSync(arch, 0o666);
      } catch {
        /* ignore */
      }
      f.writeTextAtomic(arch, md, {});
      try {
        fs.chmodSync(arch, 0o444);
      } catch {
        /* ignore */
      }
      return true;
    } catch {
      return false;
    }
  }

  function cloudArchives(st) {
    const out = [];
    const push = (p) => {
      if (p && typeof p === "string" && !out.includes(p) && !p.includes(".bak")) out.push(p);
    };
    for (const p of st.archives || []) push(p);
    push(st.archive);
    const dir = st.memoryDir || (out[0] ? path.dirname(out[0]) : "");
    if (dir && f.exists(dir)) {
      for (const entry of f.listDir(dir)) {
        if (/_memory\.md$/.test(entry.name)) push(path.join(dir, entry.name));
      }
    }
    return out;
  }

  function checkCloud() {
    let healed = 0;
    let failed = 0;
    for (const target of getTargets()) {
      if (!target.cloudDir) continue;
      const cfgDir = path.dirname(target.cloudDir);
      const st = f.readJson(path.join(cfgDir, ".goblin-state.json"), null);
      if (!st || !st.memoryFile) continue;
      const block = f.readText(st.memoryFile);
      if (!block || !block.trim()) continue;
      const want = block.trim();
      for (const arch of cloudArchives(st)) {
        const cur = f.readText(arch) || "";
        const m = MEMORY_BLOCK_RE.exec(cur);
        if (m && m[1].trim() === want) continue;
        if (writeCloudArchive(arch, want, st)) healed += 1;
        else failed += 1;
      }
    }
    if (healed) {
      emitEvent("检测到云记忆被回写或缺失，已自动补注入 " + healed + " 个档案", "info");
    }
    if (failed) {
      emitEvent("云记忆补写失败 " + failed + " 个档案（文件可能被占用，退出客户端后会自动重试）", "warn");
    }
  }

  function tick() {
    if (running) return;
    running = true;
    try {
      checkDrift();
      checkCompaction();
      checkCloud();
      // 探针到期自动摘除，避免探针行长期留在载荷里
      try {
        const n = probeSweep();
        if (n) log("debug", "watch", "清理过期探针 " + n + " 条");
      } catch {
        /* 清理失败不影响主循环 */
      }
    } catch (e) {
      log("error", "watch", "守护轮询异常：" + String((e && e.message) || e));
    } finally {
      running = false;
    }
  }

  function start() {
    if (timer) return;
    timer = setInterval(tick, 45000);
    if (timer.unref) timer.unref();
    setTimeout(tick, 4000).unref?.();
    log("debug", "watch", "守护已启动，间隔 45s");
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  function setEnabled(enabled) {
    if (enabled) start();
    else stop();
    log("info", "watch", enabled ? "守护开启" : "守护关闭");
    return status();
  }

  return { start, stop, setEnabled, status, tick };
}

module.exports = { createWatcher };
