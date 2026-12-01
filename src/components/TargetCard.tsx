import { ChevronRight, Play, ShieldCheck } from "lucide-react";
import type { TargetView } from "../types";
import { CAPABILITY_LABEL, TARGET_STATE_LABEL, TARGET_STATE_TONE } from "../lib/labels";
import { cx } from "../lib/format";
import Badge from "./Badge";
import Button from "./Button";

export interface TargetCardProps {
  target: TargetView;
  onOpen: () => void;
  onInstall: () => void;
  onVerify: () => void;
  busy?: boolean;
  className?: string;
}

export default function TargetCard({ target, onOpen, onInstall, onVerify, busy = false, className }: TargetCardProps) {
  const written = target.points.filter((point) => point.hasBlock).length;
  return (
    <article className={cx("tcard", target.state === "clean" && "is-clean", className)}>
      <div className="tcard-head">
        <span className={cx("glyph", target.state !== "installed" && "is-muted")} aria-hidden="true">
          {target.glyph}
        </span>
        <div className="tcard-id">
          <h3 className="tcard-name">{target.name}</h3>
          <span className="tcard-vendor">{target.vendor}</span>
        </div>
        <Badge tone={TARGET_STATE_TONE[target.state]} dot>
          {TARGET_STATE_LABEL[target.state]}
        </Badge>
      </div>

      <p className="tcard-blurb">{target.blurb}</p>

      <div className="tcard-meta">
        {target.caps.map((cap) => (
          <Badge key={cap}>{CAPABILITY_LABEL[cap]}</Badge>
        ))}
        {target.script ? (
          <Badge tone={target.scriptAvailable ? "info" : "warn"}>
            {target.scriptAvailable ? "脚本注入 · " + target.script : "脚本缺失 · " + target.script}
          </Badge>
        ) : (
          <Badge>内置写入</Badge>
        )}
        {target.charLimit ? <Badge>≤ {target.charLimit.toLocaleString()} 字</Badge> : null}
        {target.running ? <Badge tone="info">运行中</Badge> : null}
      </div>

      <div className="tcard-foot">
        <span className="tcard-stat">
          注入点 {written}/{target.points.length}
        </span>
        <span className="tcard-stat">技能 {target.skillsEnabled}/{target.skillsSynced}</span>
        <span className="grow" />
        <Button size="sm" variant="ghost" icon={<ShieldCheck size={12} aria-hidden="true" />} onClick={onVerify} loading={busy}>
          校验
        </Button>
        <Button
          size="sm"
          variant={target.state === "installed" ? "ghost" : "primary"}
          icon={<Play size={12} aria-hidden="true" />}
          onClick={onInstall}
          loading={busy}
        >
          安装
        </Button>
        <Button size="sm" variant="ghost" icon={<ChevronRight size={13} aria-hidden="true" />} onClick={onOpen} aria-label={`打开 ${target.name} 详情`} />
      </div>
    </article>
  );
}
