/**
 * 领域词表：状态、能力、动作、等级的固定中文文案。
 * 词表与 docs/UI-CONTRACT.md 第 6 节保持一致。
 */
import type { Capability, CheckLevel, LogLevel, PatchState, PromptKind, RunResult, SkillItem, TargetState } from "../types";

export type Tone = "ok" | "warn" | "danger" | "info" | "neutral";

export const TARGET_STATE_LABEL: Record<TargetState, string> = {
  installed: "已注入",
  partial: "部分注入",
  clean: "未注入",
  missing: "目标缺失",
  unknown: "未知",
};

export const TARGET_STATE_TONE: Record<TargetState, Tone> = {
  installed: "ok",
  partial: "warn",
  clean: "neutral",
  missing: "danger",
  unknown: "neutral",
};

export const CAPABILITY_LABEL: Record<Capability, string> = {
  prompt: "提示词",
  skills: "技能",
  mcp: "MCP",
  patch: "补丁",
  restart: "重启",
  cloud: "云端",
};

export const PATCH_STATE_LABEL: Record<PatchState, string> = {
  applied: "已应用",
  pending: "待应用",
  skipped: "已跳过",
  missing: "目标缺失",
};

export const PATCH_STATE_TONE: Record<PatchState, Tone> = {
  applied: "ok",
  pending: "warn",
  skipped: "neutral",
  missing: "danger",
};

export const CHECK_LEVEL_LABEL: Record<CheckLevel, string> = {
  ok: "通过",
  warn: "注意",
  error: "异常",
  info: "信息",
};

export const CHECK_LEVEL_TONE: Record<CheckLevel, Tone> = {
  ok: "ok",
  warn: "warn",
  error: "danger",
  info: "info",
};

export const LOG_LEVEL_LABEL: Record<LogLevel, string> = {
  info: "INFO",
  warn: "WARN",
  error: "ERROR",
  debug: "DEBUG",
  cmd: "CMD",
};

export const LOG_LEVEL_TONE: Record<LogLevel, Tone> = {
  info: "info",
  warn: "warn",
  error: "danger",
  debug: "neutral",
  cmd: "ok",
};

export const PROMPT_KIND_LABEL: Record<PromptKind, string> = {
  core: "内核",
  variant: "变体",
  targeted: "定向",
  plugin: "插件模式",
  user: "自定义",
};

export const SKILL_SOURCE_LABEL: Record<SkillItem["source"], string> = {
  bundled: "随包",
  user: "自定义",
};

export const RUN_ACTION_LABEL: Record<RunResult["action"], string> = {
  install: "安装",
  uninstall: "卸载",
  repair: "修复",
  verify: "校验",
  restore: "装回原始记忆",
  sync: "同步技能",
  apply: "应用补丁",
  revert: "还原补丁",
};
