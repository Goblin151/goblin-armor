import { useEffect, useMemo, useRef, useState } from "react";
import { Monitor, Moon, ScrollText, Sun } from "lucide-react";
import type { StatusEvent, ThemeMode } from "../types";
import { cx } from "../lib/format";
import SearchInput from "./SearchInput";
import StatusDot from "./StatusDot";

export interface TopBarPage {
  label: string;
  path: string;
  group: string;
}

export interface TopBarTarget {
  id: string;
  name: string;
  vendor: string;
  glyph: string;
}

export interface TopBarProps {
  title: string;
  subtitle?: string;
  breadcrumb?: string;
  watch: { enabled: boolean; watching: number };
  onToggleWatch?: (value: boolean) => void;
  theme: ThemeMode;
  onTheme: (mode: ThemeMode) => void;
  onToggleLog: () => void;
  logCount?: number;
  status?: StatusEvent | null;
  pages?: TopBarPage[];
  targets?: TopBarTarget[];
  onNavigate?: (path: string) => void;
}

interface Suggestion {
  key: string;
  label: string;
  role: string;
  path: string;
}

const THEMES: Array<{ value: ThemeMode; label: string; icon: typeof Sun }> = [
  { value: "dark", label: "深色", icon: Moon },
  { value: "light", label: "浅色", icon: Sun },
  { value: "system", label: "跟随系统", icon: Monitor },
];

export default function TopBar({
  title,
  subtitle,
  breadcrumb,
  watch,
  onToggleWatch,
  theme,
  onTheme,
  onToggleLog,
  logCount = 0,
  status,
  pages = [],
  targets = [],
  onNavigate,
}: TopBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const suggestions = useMemo<Suggestion[]>(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return [];
    const pageHits: Suggestion[] = pages
      .filter((page) => page.label.toLowerCase().includes(keyword) || page.path.includes(keyword))
      .slice(0, 4)
      .map((page) => ({ key: `page-${page.path}`, label: page.label, role: page.group, path: page.path }));
    const targetHits: Suggestion[] = targets
      .filter((target) => target.name.toLowerCase().includes(keyword) || target.vendor.toLowerCase().includes(keyword))
      .slice(0, 5)
      .map((target) => ({
        key: `target-${target.id}`,
        label: target.name,
        role: target.vendor,
        path: `/targets/${target.id}`,
      }));
    return [...targetHits, ...pageHits];
  }, [pages, query, targets]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const go = (path: string) => {
    onNavigate?.(path);
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
  };

  const running = status?.state === "running";

  return (
    <header className="topbar">
      <div className="topbar-heading">
        <div className="crumb">
          {breadcrumb ? (
            <>
              <span className="crumb-group">{breadcrumb}</span>
              <span className="crumb-sep" aria-hidden="true">
                /
              </span>
            </>
          ) : null}
          <span className="crumb-current">{title}</span>
        </div>
        {subtitle ? <div className="topbar-sub">{subtitle}</div> : null}
      </div>

      <div className="topbar-search" ref={wrapRef}>
        <SearchInput
          value={query}
          onChange={(value) => {
            setQuery(value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((index) => Math.min(index + 1, Math.max(suggestions.length - 1, 0)));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex((index) => Math.max(index - 1, 0));
            } else if (event.key === "Enter") {
              const target = suggestions[activeIndex];
              if (target) go(target.path);
            } else if (event.key === "Escape") {
              setOpen(false);
              setQuery("");
              event.currentTarget.blur();
            }
          }}
          placeholder="搜索目标或页面"
          shortcut="Ctrl+K"
          inputRef={inputRef}
          ariaLabel="全局搜索"
        />
        {open && query.trim() ? (
          <div className="search-pop" role="listbox" aria-label="搜索结果">
            {suggestions.length === 0 ? (
              <div className="search-pop-empty">没有匹配的目标或页面</div>
            ) : (
              suggestions.map((item, index) => (
                <button
                  key={item.key}
                  type="button"
                  role="option"
                  aria-selected={index === activeIndex}
                  className={cx("search-pop-item", index === activeIndex && "is-active")}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => go(item.path)}
                >
                  <span>{item.label}</span>
                  <span className="pop-role">{item.role}</span>
                </button>
              ))
            )}
          </div>
        ) : null}
      </div>

      <div className="topbar-right">
        <button
          type="button"
          className={cx("status-pill", running ? "is-busy" : watch.enabled ? "is-on" : undefined)}
          onClick={() => onToggleWatch?.(!watch.enabled)}
          title={onToggleWatch ? (watch.enabled ? "点击关闭守护" : "点击开启守护") : undefined}
          aria-label={`守护${watch.enabled ? "已开启" : "已关闭"}，点击切换`}
        >
          <StatusDot state={running ? "info" : watch.enabled ? "ok" : "idle"} />
          <span>{running ? status?.label ?? "执行中" : watch.enabled ? `守护中 · ${watch.watching}` : "守护关闭"}</span>
        </button>

        <button type="button" className="topbar-icon" onClick={onToggleLog} aria-label="打开日志抽屉">
          <ScrollText size={16} aria-hidden="true" />
          {logCount > 0 ? <span className="topbar-badge">{logCount > 99 ? "99+" : logCount}</span> : null}
        </button>

        <div className="theme-switch" role="group" aria-label="主题">
          {THEMES.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.value}
                type="button"
                className={cx(theme === item.value && "is-active")}
                aria-pressed={theme === item.value}
                aria-label={item.label}
                title={item.label}
                onClick={() => onTheme(item.value)}
              >
                <Icon size={14} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
