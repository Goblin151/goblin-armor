import { useState } from "react";
import type { KeyboardEvent, UIEvent } from "react";
import { cx } from "../lib/format";

export interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  monospace?: boolean;
  initial?: string;
  readOnly?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

const LINE_HEIGHT = 20;

export default function CodeEditor({
  value,
  onChange,
  rows = 18,
  monospace = true,
  initial,
  readOnly = false,
  placeholder,
  ariaLabel = "内容编辑区",
  className,
}: CodeEditorProps) {
  const [scrollTop, setScrollTop] = useState(0);
  const lines = value.split("\n");
  const dirty = initial !== undefined && value !== initial;

  const handleScroll = (event: UIEvent<HTMLTextAreaElement>) => {
    setScrollTop(event.currentTarget.scrollTop);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Tab" || readOnly) return;
    event.preventDefault();
    const target = event.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const next = value.slice(0, start) + "  " + value.slice(end);
    onChange(next);
    window.requestAnimationFrame(() => {
      target.selectionStart = start + 2;
      target.selectionEnd = start + 2;
    });
  };

  return (
    <div className={cx("editor", className)}>
      <div className="editor-bar">
        <span>{lines.length} 行</span>
        <span aria-hidden="true">·</span>
        <span>{value.length.toLocaleString("zh-CN")} 字</span>
        {dirty ? (
          <span className="editor-dirty">
            <span className="dot dot-warn" aria-hidden="true" />
            未保存
          </span>
        ) : initial !== undefined ? (
          <span className="editor-clean">已同步</span>
        ) : null}
      </div>
      <div className="editor-frame">
        <div className="editor-gutter" aria-hidden="true">
          <div className="editor-gutter-inner" style={{ transform: `translateY(${-scrollTop}px)` }}>
            {lines.map((_, index) => (
              <div key={index}>{index + 1}</div>
            ))}
          </div>
        </div>
        <div className="editor-area">
          <textarea
            className="editor-textarea"
            style={{
              minHeight: rows * LINE_HEIGHT + 20,
              fontFamily: monospace ? "var(--font-mono)" : "var(--font-sans)",
            }}
            value={value}
            readOnly={readOnly}
            placeholder={placeholder}
            aria-label={ariaLabel}
            spellCheck={false}
            onChange={(event) => onChange(event.target.value)}
            onScroll={handleScroll}
            onKeyDown={handleKeyDown}
          />
        </div>
      </div>
    </div>
  );
}
