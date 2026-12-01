import { useState } from "react";
import { Search, ShieldCheck } from "lucide-react";
import type { RunResult, TargetState } from "../types";
import { useStore } from "../store/store";
import { navigate } from "../lib/router";
import { cx } from "../lib/format";
import { TARGET_STATE_LABEL } from "../lib/labels";
import Button from "../components/Button";
import EmptyState from "../components/EmptyState";
import SearchInput from "../components/SearchInput";
import TargetCard from "../components/TargetCard";

type Filter = "all" | TargetState;

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "全部" },
  { value: "installed", label: TARGET_STATE_LABEL.installed },
  { value: "partial", label: TARGET_STATE_LABEL.partial },
  { value: "clean", label: TARGET_STATE_LABEL.clean },
  { value: "missing", label: TARGET_STATE_LABEL.missing },
  { value: "unknown", label: TARGET_STATE_LABEL.unknown },
];

export default function Targets() {
  const store = useStore();
  const { targets, prompts, busy, run, actions } = store;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [pendingId, setPendingId] = useState<string | null>(null);

  const keyword = query.trim().toLowerCase();
  const filtered = targets.filter((target) => {
    if (filter !== "all" && target.state !== filter) return false;
    if (!keyword) return true;
    return (
      target.name.toLowerCase().includes(keyword) ||
      target.vendor.toLowerCase().includes(keyword) ||
      target.blurb.toLowerCase().includes(keyword) ||
      target.id.includes(keyword)
    );
  });

  const countFor = (value: Filter) =>
    value === "all" ? targets.length : targets.filter((target) => target.state === value).length;

  const withPending = async (targetId: string, task: () => Promise<unknown>) => {
    setPendingId(targetId);
    try {
      await task();
    } finally {
      setPendingId(null);
    }
  };

  const install = (target: (typeof targets)[number]) => {
    const prompt = prompts.find((item) => item.recommendedFor.includes(target.id)) ?? prompts[0];
    if (!prompt) {
      store.toast("warn", "指令库为空，请先在「指令库」新建一份");
      return;
    }
    void withPending(target.id, () => run("安装", () => actions.install(target.id, prompt.id)));
  };

  const verifyAll = () =>
    run("批量校验", async () => {
      const results: RunResult[] = [];
      for (const target of filtered) {
        if (target.state === "missing") continue;
        results.push(await actions.verify(target.id));
      }
      if (results.length === 0) {
        return {
          ok: false,
          action: "verify",
          durationMs: 0,
          steps: [],
          log: "",
          error: "当前筛选下没有可校验的目标",
        } satisfies RunResult;
      }
      const failed = results.filter((result) => !result.ok).length;
      return {
        ok: failed === 0,
        action: "verify",
        durationMs: results.reduce((sum, result) => sum + result.durationMs, 0),
        steps: results.flatMap((result) => result.steps),
        log: "",
        error: failed > 0 ? `${failed} 个目标校验未通过` : undefined,
      } satisfies RunResult;
    });

  return (
    <div className="page-stack">
      <div className="toolbar">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="搜索目标名称、厂商或说明"
          className="toolbar-search"
          ariaLabel="搜索目标"
        />
        <span className="toolbar-spacer" />
        <span className="toolbar-count">
          {filtered.length} / {targets.length} 个目标
        </span>
        <Button
          variant="ghost"
          icon={<ShieldCheck size={14} aria-hidden="true" />}
          loading={busy === "批量校验"}
          onClick={verifyAll}
        >
          批量校验
        </Button>
      </div>

      <div className="chips-row" role="group" aria-label="按状态筛选">
        {FILTERS.map((item) => (
          <button
            key={item.value}
            type="button"
            className={cx("chip", filter === item.value && "is-active")}
            aria-pressed={filter === item.value}
            onClick={() => setFilter(item.value)}
          >
            {item.label}
            <span className="chip-count">{countFor(item.value)}</span>
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Search size={20} />}
          title="没有符合条件的目标"
          desc="换个关键词，或把状态筛选切回「全部」。"
          action={
            <Button
              variant="ghost"
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
            >
              重置筛选
            </Button>
          }
        />
      ) : (
        <div className="targets-grid">
          {filtered.map((target) => (
            <TargetCard
              key={target.id}
              target={target}
              busy={pendingId === target.id}
              onOpen={() => navigate(`/targets/${target.id}`)}
              onInstall={() => install(target)}
              onVerify={() => void withPending(target.id, () => run("校验", () => actions.verify(target.id)))}
            />
          ))}
        </div>
      )}
    </div>
  );
}
