"use strict";
/*
  诊断（Doctor）。

  目标不是「跑一遍命令」，而是把「为什么没生效」变成可读的检查项：
  路径能不能写、块在不在、哈希对不对、旧标记有没有残留、补丁可不可用、
  备份有没有、平台差异是否踩到。结果同时用于界面展示与 Markdown 报告导出。
*/

const fs = require("node:fs");
const path = require("node:path");
const f = require("./fsafe.cjs");
const markers = require("./markers.cjs");

function check(id, title, level, detail, hint) {
  return { id, title, level, detail, hint };
}

function runDoctor({ targets = [], patches = [], skills = [], prefs = {}, state = {}, backupRoot = "" }) {
  const startedAt = Date.now();
  const checks = [];
  const home = process.env.HOME || process.env.USERPROFILE || "";
  const platform = process.platform;

  // 1. 基础环境
  checks.push(
    check(
      "platform",
      "运行平台",
      platform === "win32" ? "ok" : "info",
      platform === "win32" ? "Windows：进程结束与启动走 taskkill/开始菜单" : platform + "：仅数据目录注入可用，客户端进程控制为尽力而为",
      platform === "win32" ? undefined : "非 Windows 环境适合验证注入逻辑本身（本项目测试即在 Linux 上跑通）",
    ),
  );

  // 2. 每个目标
  for (const target of targets) {
    if (!target.points.length) {
      checks.push(check("target-" + target.id, target.name + " · 注入点", "info", target.blurb, target.notes && target.notes[0]));
      continue;
    }
    const missing = target.points.filter((p) => !p.exists);
    const injected = target.points.filter((p) => p.hasBlock);
    const legacy = target.points.filter((p) => p.legacy);
    const inst = (state.installs || {})[target.id];

    if (injected.length === target.points.length) {
      checks.push(check("target-" + target.id, target.name + " · 注入块", "ok", injected.length + " 个注入点均已写入" + (target.installedPrompt ? "（" + target.installedPrompt + "）" : "")));
    } else if (injected.length > 0) {
      checks.push(check("target-" + target.id, target.name + " · 注入块", "warn", "仅 " + injected.length + "/" + target.points.length + " 个注入点有块", "重新点一次「安装」，或到详情页逐点核对"));
    } else if (missing.length === target.points.length) {
      checks.push(check("target-" + target.id, target.name + " · 注入块", "info", "目标文件还不存在（客户端可能未安装或未登录过）", "先启动一次客户端生成配置，再注入"));
    } else {
      checks.push(check("target-" + target.id, target.name + " · 注入块", "info", "未注入"));
    }
    if (legacy.length) {
      checks.push(
        check("legacy-" + target.id, target.name + " · 旧版残留", "warn", legacy.map((p) => p.path).join("、") + " 中检测到旧标记", "直接安装一次即可原地接管；卸载会一并清理"),
      );
    }
    if (inst && target.state === "installed") {
      const drift = inst.hash && injected.some((p) => p.promptName && p.promptName !== inst.promptName);
      if (drift) checks.push(check("drift-" + target.id, target.name + " · 版本漂移", "warn", "注入块里的版本与记录不一致", "重新安装即可对齐"));
    }
  }

  // 3. 配置与备份
  // 2.5 脚本可用性（v0.3 主路径是调原版 PowerShell）
  const withScript = targets.filter((t) => t.script);
  const scriptNames = [...new Set(withScript.map((t) => t.script))];
  const missingScript = withScript.filter((t) => t.scriptAvailable === false);
  checks.push(
    check(
      "scripts",
      "注入脚本",
      missingScript.length ? "warn" : withScript.length ? "ok" : "info",
      withScript.length
        ? withScript.length + " 个目标走脚本注入（" + scriptNames.length + " 个脚本）：" + scriptNames.join("、")
        : "没有目标配置注入脚本",
      missingScript.length ? "缺失：" + missingScript.map((t) => t.name).join("、") : undefined,
    ),
  );

  const backups = backupRoot ? f.walkFiles(backupRoot).length : 0;
  checks.push(check("backups", "备份可用性", backups > 0 ? "ok" : "info", backups ? "已保存 " + backups + " 份备份" : "还没有备份（首次写入时自动创建）"));

  // 4. 补丁
  const pending = patches.filter((p) => p.state === "pending");
  const applied = patches.filter((p) => p.state === "applied");
  const missingPatch = patches.filter((p) => p.state === "missing");
  checks.push(
    check(
      "patch",
      "深度补丁状态",
      pending.length || applied.length ? "ok" : "info",
      "可应用 " + pending.length + " · 已应用 " + applied.length + " · 目标缺失 " + missingPatch.length,
      missingPatch.length ? "目标缺失一般是客户端未安装或安装路径不同" : undefined,
    ),
  );

  // 5. 技能
  const enabled = skills.filter((s) => s.enabled).length;
  checks.push(check("skills", "技能库", skills.length ? "ok" : "warn", skills.length + " 个技能，启用 " + enabled + " 个", skills.length ? undefined : "检查 resources/skills 是否随包分发"));

  // 6. 守护
  checks.push(
    check("watch", "漂移守护", prefs.autoHeal ? "ok" : "info", prefs.autoHeal ? "开启：每 45 秒比对一次注入块，缺失自动补写" : "关闭：注入内容被客户端改写后不会自动恢复"),
  );

  const summary = { ok: 0, warn: 0, error: 0, info: 0 };
  for (const c of checks) summary[c.level] += 1;
  return { startedAt, durationMs: Date.now() - startedAt, checks, summary };
}

function exportReport(report, meta = {}) {
  const lines = [];
  lines.push("# 哥布林破甲 v0.2 · 诊断报告");
  lines.push("");
  lines.push("- 生成时间：" + new Date().toLocaleString("zh-CN"));
  lines.push("- 版本：" + (meta.version || "0.3.0"));
  lines.push("- 平台：" + (meta.platform || process.platform));
  lines.push("- 汇总：ok " + report.summary.ok + " / warn " + report.summary.warn + " / error " + report.summary.error + " / info " + report.summary.info);
  lines.push("");
  lines.push("| 级别 | 检查项 | 详情 | 建议 |");
  lines.push("| --- | --- | --- | --- |");
  for (const c of report.checks) {
    lines.push("| " + c.level + " | " + c.title + " | " + String(c.detail || "").replace(/\|/g, "\\|") + " | " + String(c.hint || "").replace(/\|/g, "\\|") + " |");
  }
  lines.push("");
  lines.push("> 本报告由本机生成，不包含任何提示词正文或账号信息。");
  return lines.join("\n") + "\n";
}

module.exports = { runDoctor, exportReport };
