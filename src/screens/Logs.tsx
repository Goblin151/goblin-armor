import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, Copy, Trash2 } from "lucide-react";
import type { LogLevel } from "../types";
import { useStore } from "../store/store";
import { cx, formatTime } from "../lib/format";
import { LOG_LEVEL_LABEL } from "../lib/labels";
import Button from "../components/Button";
import Card from "../components/Card";
import EmptyState from "../components/EmptyState";
import SearchInput from "../components/SearchInput";
import Toggle from "../components/Toggle";

type LevelFilter = "all" | LogLevel;

const LEVELS: LevelFilter[] = ["all", "info", "warn", "error", "cmd", "debug"];

export default function Logs() {
  const store = useStore();
  const { logs, clearLogs, copyText } = store;
  const [level, setLevel] = useState<LevelFilter>("all");
  const [scope, setScope] = useState("all");
  const [query, setQuery] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const bodyRef = useRef<HTMLDivElement>(null);

  const scopes = useMemo(() => Array.from(new Set(logs.map((entry) => entry.scope))).sort(), [logs]);
  const keyword = query.trim().toLowerCase();

  const filtered = useMemo(
    () =>
      logs.filter((entry) => {
        if (level !== "all" && entry.level !== level) return false;
        if (scope !== "all" && entry.scope !== scope) return false;
        if (!keyword) return true;
        return entry.text.toLowerCase().includes(keyword) || entry.scope.toLowerCase().includes(keyword);
      }),
    [keyword, level, logs, scope],
  );

  const latestEntry = filtered.at(-1);

  useEffect(() => {
    if (!autoScroll) return;
    const node = bodyRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [autoScroll, filtered.length, latestEntry]);

  const handleCopy = () => {
    const text = filtered
      .map((entry) => `[${formatTime(entry.ts)}] ${LOG_LEVEL_LABEL[entry.level]} ${entry.scope} ${entry.text}`)
      .join("\n");
    void copyText(text);
  };

  return (
    <div className="page-stack">
      <Card
        title="日志筛选"
        desc={`共 ${logs.length} 条，界面内保留最近 500 条；命令与错误会单独着色。`}
        actions={
          <span className="row-tight small dim">
            自动滚动
            <Toggle checked={autoScroll} onChange={setAutoScroll} label="自动滚动" size="sm" />
          </span>
        }
      >
        <div className="toolbar">
          <div className="chips-row">
            {LEVELS.map((item) => (
              <button
                key={item}
                type="button"
                className={cx("chip", level === item && "is-active")}
                aria-pressed={level === item}
                onClick={() => setLevel(item)}
              >
                {item === "all" ? "全部" : LOG_LEVEL_LABEL[item]}
                <span className="chip-count">
                  {item === "all" ? logs.length : logs.filter((entry) => entry.level === item).length}
                </span>
              </button>
            ))}
          </div>
          <span className="toolbar-spacer" />
          <select className="select logs-scope" value={scope} onChange={(event) => setScope(event.target.value)} aria-label="按来源筛选">
            <option value="all">全部来源</option>
            {scopes.map((item) => (
              <option value={item} key={item}>
                {item}
              </option>
            ))}
          </select>
          <div className="toolbar-search">
            <SearchInput value={query} onChange={setQuery} placeholder="搜索日志内容" ariaLabel="搜索日志" />
          </div>
          <Button variant="ghost" icon={<Copy size={13} aria-hidden="true" />} onClick={handleCopy} disabled={filtered.length === 0}>
            复制
          </Button>
          <Button variant="ghost" icon={<Trash2 size={13} aria-hidden="true" />} onClick={() => void clearLogs()} disabled={logs.length === 0}>
            清空
          </Button>
        </div>
      </Card>

      <Card
        bare
        className="logs-card"
        title="运行日志"
        desc={`当前筛选命中 ${filtered.length} 条`}
        actions={
          <Button
            variant="ghost"
            size="sm"
            icon={<ArrowDownToLine size={12} aria-hidden="true" />}
            onClick={() => {
              const node = bodyRef.current;
              if (node) node.scrollTop = node.scrollHeight;
            }}
          >
            跳到最新
          </Button>
        }
      >
        <div className="logs-body" ref={bodyRef}>
          {filtered.length === 0 ? (
            <EmptyState title="没有匹配的日志" desc="调整等级、来源或关键词后再看看。" />
          ) : (
            filtered.map((entry, index) => (
              <div className={`log-row log-${entry.level}`} key={`${entry.ts}-${index}`}>
                <span className="log-time">{formatTime(entry.ts)}</span>
                <span className="log-level">{LOG_LEVEL_LABEL[entry.level]}</span>
                <span className="log-scope">{entry.scope}</span>
                <span className="log-text">{entry.text}</span>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
