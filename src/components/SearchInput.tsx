import type { KeyboardEvent, RefObject } from "react";
import { Search, X } from "lucide-react";
import { cx } from "../lib/format";

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  shortcut?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  className?: string;
  ariaLabel?: string;
}

export default function SearchInput({
  value,
  onChange,
  placeholder = "搜索",
  shortcut,
  inputRef,
  onKeyDown,
  onFocus,
  onBlur,
  className,
  ariaLabel,
}: SearchInputProps) {
  return (
    <div className={cx("search", className)}>
      <Search size={14} aria-hidden="true" />
      <input
        ref={inputRef}
        type="search"
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        onBlur={onBlur}
        spellCheck={false}
      />
      {value ? (
        <button type="button" className="search-clear" aria-label="清空搜索" onClick={() => onChange("")}>
          <X size={12} aria-hidden="true" />
        </button>
      ) : shortcut ? (
        <span className="search-shortcut" aria-hidden="true">
          {shortcut.split("+").map((key) => (
            <kbd className="kbd" key={key}>
              {key}
            </kbd>
          ))}
        </span>
      ) : null}
    </div>
  );
}
