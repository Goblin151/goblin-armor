import type { ReactNode } from "react";
import { cx } from "../lib/format";

export type BadgeTone = "ok" | "warn" | "danger" | "info" | "neutral";

export interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}

export default function Badge({ tone = "neutral", children, dot = false, className }: BadgeProps) {
  return <span className={cx("badge", `badge-${tone}`, dot && "badge-dot", className)}>{children}</span>;
}
