import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { copyToClipboard } from "../lib/clipboard";
import { cx } from "../lib/format";

export interface CodeViewerProps {
  text: string;
  language?: string;
  wrap?: boolean;
  maxHeight?: number | string;
  lineNumbers?: boolean;
  title?: string;
  className?: string;
}

export default function CodeViewer({
  text,
  language,
  wrap = false,
  maxHeight,
  lineNumbers = true,
  title,
  className,
}: CodeViewerProps) {
  const [copied, setCopied] = useState(false);
  const lines = text ? text.split("\n") : [];

  const handleCopy = async () => {
    const ok = await copyToClipboard(text);
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className={cx("codeview", wrap && "is-wrap", className)}>
      <div className="codeview-head">
        <span className="codeview-head-info">
          <span>{title ?? language ?? "text"}</span>
          <span aria-hidden="true">·</span>
          <span>{lines.length} 行</span>
        </span>
        <button type="button" className="codeview-copy" onClick={handleCopy} disabled={!text}>
          {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          {copied ? "已复制" : "复制"}
        </button>
      </div>
      {text ? (
        <div className="codeview-body" style={{ maxHeight }}>
          {lineNumbers ? (
            <div className="codeview-gutter" aria-hidden="true">
              {lines.map((_, index) => (
                <div key={index}>{index + 1}</div>
              ))}
            </div>
          ) : null}
          <pre className="codeview-pre">{text}</pre>
        </div>
      ) : (
        <div className="codeview-empty">暂无内容</div>
      )}
    </div>
  );
}
