import type { TargetState } from "../types";
import { cx } from "../lib/format";

export type DotState = "ok" | "warn" | "danger" | "info" | "idle" | TargetState;

const TONE: Record<string, "ok" | "warn" | "danger" | "info" | "idle"> = {
  ok: "ok",
  warn: "warn",
  danger: "danger",
  info: "info",
  idle: "idle",
  installed: "ok",
  partial: "warn",
  clean: "idle",
  missing: "danger",
  unknown: "idle",
};

export interface StatusDotProps {
  state: DotState;
  /** 强制呼吸动画；默认对 ok / info 开启。 */
  live?: boolean;
  label?: string;
  className?: string;
}

export default function StatusDot({ state, live, label, className }: StatusDotProps) {
  const tone = TONE[state] ?? "idle";
  const breathing = live ?? (tone === "ok" || tone === "info");
  return (
    <span
      className={cx("dot", `dot-${tone}`, breathing && "is-live", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
