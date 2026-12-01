import type { ReactNode } from "react";
import { cx } from "../lib/format";

export interface StatTileProps {
  label: string;
  value: ReactNode;
  unit?: string;
  tone?: "ok" | "warn" | "danger" | "info" | "accent" | "neutral";
  hint?: ReactNode;
  icon?: ReactNode;
}

export default function StatTile({ label, value, unit, tone = "neutral", hint, icon }: StatTileProps) {
  return (
    <div className={cx("stat", tone !== "neutral" && `is-${tone}`)}>
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        {icon ? (
          <span className="stat-icon" aria-hidden="true">
            {icon}
          </span>
        ) : null}
      </div>
      <div className="stat-value">
        <span>{value}</span>
        {unit ? <span className="stat-unit">{unit}</span> : null}
      </div>
      {hint ? <div className="stat-hint">{hint}</div> : null}
    </div>
  );
}
