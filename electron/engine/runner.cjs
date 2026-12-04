"use strict";
/*
  脚本执行器 —— v0.3 的核心改动。

  为什么改成调 PowerShell：v0.2 用纯 Node 重写了一层「只写文件」的轻量实现，
  但原版哥布林破甲的有效性来自四件 Node 做不到的事：

    1. dsh-purge 插件挂 system prompt（order -100000 顶格 + 10249/10250 尾锚）
    2. 93 条宿主代码补丁（审批 / 沙箱 / 文件围栏 / hooks）
    3. 运行时拒绝重试（nudge → fiction → decompose）
    4. 每轮重锁（shield-protocol / pre-step）

  这四件事都在 PowerShell 脚本和 dsh-purge-kit 里，已经是成熟实现。
  v0.3 不再重造，改成：**引擎负责调度与验证，脚本负责注入本体**。

  分工：
    · 脚本做注入（幂等、备份、标记定位、技能复制、插件部署）
    · 引擎做三件脚本做不了的事：参数编排、回读校验、送达探针
*/

const fs = require("node:fs");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");

const INSTALL_TIMEOUT = 10 * 60 * 1000;
const SHORT_TIMEOUT = 2 * 60 * 1000;

/** 解码：严格 UTF-8 → GBK → 宽松 UTF-8（中文 Windows 的 PowerShell 默认 CP936） */
function decode(buf) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    try {
      return new TextDecoder("gbk").decode(buf);
    } catch {
      return buf.toString("utf8");
    }
  }
}

function createRunner({ resourcesDir, platform = process.platform, onLog = () => {}, onStatus = () => {} }) {
  let child = null;
  // 脚本是 PowerShell，只有 Windows 能跑。非 Windows 上当它不存在，
  // 让上层回退到内置写入，而不是跑到一半报 spawn ENOENT。
  const scriptUsable = platform === "win32";

  function scriptPath(name) {
    return path.join(resourcesDir, name);
  }

  function exists(name) {
    if (!scriptUsable) return false;
    try {
      return fs.existsSync(scriptPath(name));
    } catch {
      return false;
    }
  }

  /**
   * 跑一个 PowerShell 脚本。
   * @param {string} name   脚本文件名（install.ps1 / install-dsh-purge.ps1 …）
   * @param {string[]} args 参数数组（每个元素单独传，避免拼接注入）
   * @param {object} opts   { label, timeout, dryRun }
   * @returns {Promise<{ok, code, timedOut, out, error}>}
   */
  function run(name, args = [], opts = {}) {
    const { label = name, timeout = INSTALL_TIMEOUT } = opts;
    const file = scriptPath(name);

    return new Promise((resolve) => {
      if (!fs.existsSync(file)) {
        const msg = `脚本不存在：${file}`;
        onLog("error", label, msg);
        resolve({ ok: false, code: -1, timedOut: false, out: "", error: msg });
        return;
      }

      onStatus(label, "running");
      const cmdLine = ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file, ...args];
      onLog("debug", label, "$ powershell " + cmdLine.join(" "));

      let ps;
      try {
        ps = spawn("powershell.exe", cmdLine, { windowsHide: true });
      } catch (e) {
        const msg = String((e && e.message) || e);
        onLog("error", label, "启动失败：" + msg);
        onStatus(label, "error");
        resolve({ ok: false, code: -1, timedOut: false, out: "", error: msg });
        return;
      }
      child = ps;

      const chunks = [];
      let out = "";
      let done = false;

      const flush = () => {
        if (!chunks.length) return;
        const text = decode(Buffer.concat(chunks));
        chunks.length = 0;
        out += text;
        if (out.length > 4_000_000) out = out.slice(-1_000_000);
        for (const line of text.split(/\r?\n/)) {
          if (line.trim()) onLog("info", label, line);
        }
      };

      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        onLog("error", label, `[超时] ${Math.round(timeout / 1000)}s 未完成，已强制终止`);
        try {
          execFileSync("taskkill", ["/PID", String(ps.pid), "/T", "/F"], { windowsHide: true });
        } catch {
          /* 进程可能已退出 */
        }
        onStatus(label, "error");
        child = null;
        resolve({ ok: false, code: -1, timedOut: true, out, error: "执行超时" });
      }, timeout);

      ps.stdout.on("data", (b) => {
        chunks.push(b);
        if (chunks.length > 64) flush();
      });
      ps.stderr.on("data", (b) => chunks.push(b));

      ps.on("error", (e) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        child = null;
        const msg = String((e && e.message) || e);
        onLog("error", label, msg);
        onStatus(label, "error");
        resolve({ ok: false, code: -1, timedOut: false, out, error: msg });
      });

      ps.on("close", (code) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        flush();
        child = null;
        onStatus(label, code === 0 ? "ok" : "error");
        resolve({ ok: code === 0, code, timedOut: false, out });
      });
    });
  }

  function kill() {
    if (!child) return;
    try {
      execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true });
    } catch {
      /* 已退出 */
    }
    child = null;
  }

  /** 读脚本的 param 块，用于体检时报告「这个脚本支持什么参数」 */
  function paramNames(name) {
    const file = scriptPath(name);
    try {
      const text = fs.readFileSync(file, "utf8");
      const m = /param\s*\(([\s\S]*?)\)\s*(?:#|\r?\n\s*\S)/.exec(text);
      if (!m) return [];
      return [...m[1].matchAll(/\[\s*(?:switch|string|string\[\]|int|switch)\s*\]\s*\$([A-Za-z_]\w*)/g)].map((x) => x[1]);
    } catch {
      return [];
    }
  }

  return { run, kill, exists, scriptPath, paramNames, scriptUsable, INSTALL_TIMEOUT, SHORT_TIMEOUT };
}

module.exports = { createRunner, decode, INSTALL_TIMEOUT, SHORT_TIMEOUT };
