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

  function checkCloud() {
    const state = installs();
    for (const target of getTargets()) {
      if (!target.cloudDir || !state[target.id]) continue;
      const files = f.walkFiles(target.cloudDir, (p) => /_memory\.md$/.test(path.basename(p)));
      let hit = 0;
      let missing = 0;
      for (const file of files) {
        const text = f.readText(file) || "";
        if (markers.BEGIN.test(text)) hit += 1;
        else missing += 1;
      }
      if (missing && !hit) {
        emitEvent(target.name + " 云端记忆档案未包含注入内容（" + missing + " 个文件），建议重新安装", "warn");
      }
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
