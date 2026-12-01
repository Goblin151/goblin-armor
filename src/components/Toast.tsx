import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cx } from "../lib/format";

export type ToastTone = "ok" | "warn" | "danger" | "info";

export interface ToastProps {
  tone: ToastTone;
  text: string;
  onClose?: () => void;
}

const ICONS = {
  ok: CheckCircle2,
  warn: AlertTriangle,
  danger: XCircle,
  info: Info,
} as const;

export default function Toast({ tone, text, onClose }: ToastProps) {
  const Icon = ICONS[tone];
  return (
    <div className={cx("toast", `toast-${tone}`)} role="status" aria-live="polite">
      <Icon size={16} className="toast-icon" aria-hidden="true" />
      <span className="toast-text">{text}</span>
      {onClose ? (
        <button type="button" className="toast-close" onClick={onClose} aria-label="关闭提示">
          <X size={13} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
