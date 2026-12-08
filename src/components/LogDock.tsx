import { useEffect, useRef } from "react";
import { ScrollText, Trash2, X } from "lucide-react";
import type { LogEntry, StatusEvent } from "../types";
import { LOG_LEVEL_LABEL } from "../lib/labels";
import { formatTime } from "../lib/format";
import Button from "./Button";
import StatusDot from "./StatusDot";

export interface LogDockProps {
  open: boolean;
  entries: LogEntry[];
  onClose: () => void;
  onClear: () => void;
  status: StatusEvent | null;
  onExpand?: () => void;
}

export default function LogDock({ open, entries, onClose, onClear, status, onExpand }: LogDockProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const visible = entries.slice(-200);

  useEffect(() => {
    if (!open) return;
    const node = bodyRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [open, entries]);

  return (
    <aside className={open ? "logdock is-open" : "logdock"} aria-label="运行日志" aria-hidden={!open} inert={!open}>
      <div className="logdock-head">
        <span className="logdock-title">
          <ScrollText size={15} aria-hidden="true" />
          运行日志
          <span className="logdock-count">{entries.length}</span>
        </span>
        {status ? (
          <span className="row-tight small dim">
            <StatusDot state={status.state === "error" ? "danger" : status.state === "ok" ? "ok" : status.state === "running" ? "info" : "idle"} />
            {status.label}
          </span>
        ) : null}
        <div className="grow" />
        {onExpand ? (
          <Button variant="ghost" size="sm" onClick={onExpand}>
            全部日志
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" icon={<Trash2 size={12} aria-hidden="true" />} onClick={onClear}>
          清空
        </Button>
        <Button variant="ghost" size="sm" icon={<X size={12} aria-hidden="true" />} onClick={onClose} aria-label="收起日志" />
      </div>
      <div className="logdock-body" ref={bodyRef}>
        {visible.length === 0 ? (
          <div className="logdock-empty">暂无日志。注入、校验与同步动作都会在这里留痕。</div>
        ) : (
          visible.map((entry, index) => (
            <div className={`log-row log-${entry.level}`} key={`${entry.ts}-${index}`}>
              <span className="log-time">{formatTime(entry.ts)}</span>
              <span className="log-level">{LOG_LEVEL_LABEL[entry.level]}</span>
              <span className="log-scope">{entry.scope}</span>
              <span className="log-text">{entry.text}</span>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
