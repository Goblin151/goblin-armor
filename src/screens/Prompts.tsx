import { useEffect, useMemo, useState } from "react";
import { Download, FileCode2, Plus, Save, Trash2 } from "lucide-react";
import type { PromptKind } from "../types";
import { useStore } from "../store/store";
import { PROMPT_KIND_LABEL } from "../lib/labels";
import { cx, formatChars, timeAgo } from "../lib/format";
import Badge from "../components/Badge";
import Button from "../components/Button";
import Card from "../components/Card";
import CodeEditor from "../components/CodeEditor";
import CodeViewer from "../components/CodeViewer";
import ConfirmDialog from "../components/ConfirmDialog";
import EmptyState from "../components/EmptyState";
import Modal from "../components/Modal";
import SearchInput from "../components/SearchInput";
import Tabs from "../components/Tabs";

type KindFilter = "all" | PromptKind;

const KIND_FILTERS: Array<{ value: KindFilter; label: string }> = [
  { value: "all", label: "全部" },
  { value: "core", label: PROMPT_KIND_LABEL.core },
  { value: "variant", label: PROMPT_KIND_LABEL.variant },
  { value: "targeted", label: PROMPT_KIND_LABEL.targeted },
  { value: "user", label: PROMPT_KIND_LABEL.user },
];

export default function Prompts() {
  const store = useStore();
  const { prompts, targets, busy, promptRead, promptSave, promptCreate, promptDelete, promptImport } = store;

  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<KindFilter>("all");
  const [selectedId, setSelectedId] = useState("");
  const [text, setText] = useState("");
  const [initial, setInitial] = useState("");
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyName, setCopyName] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  const selected = prompts.find((prompt) => prompt.id === selectedId) ?? null;

  useEffect(() => {
    if (!selectedId && prompts.length > 0) setSelectedId(prompts[0].id);
    if (selectedId && !prompts.some((prompt) => prompt.id === selectedId)) {
      setSelectedId(prompts[0]?.id ?? "");
    }
  }, [prompts, selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setText("");
      setInitial("");
      return;
    }
    let alive = true;
    setLoading(true);
    void promptRead(selectedId).then((body) => {
      if (!alive) return;
      const next = body?.text ?? "";
      setText(next);
      setInitial(next);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [selectedId]);

  const keyword = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      prompts.filter((prompt) => {
        if (kind !== "all" && prompt.kind !== kind) return false;
        if (!keyword) return true;
        return (
          prompt.name.toLowerCase().includes(keyword) ||
          prompt.file.toLowerCase().includes(keyword) ||
          prompt.desc.toLowerCase().includes(keyword) ||
          prompt.tags.some((tag) => tag.toLowerCase().includes(keyword))
        );
      }),
    [kind, keyword, prompts],
  );

  const dirty = selected !== null && text !== initial;
  const glyphFor = (id: string) => targets.find((target) => target.id === id)?.glyph ?? "?";

  const handleSave = async () => {
    if (!selected) return;
    const meta = await promptSave(selected.id, text);
    if (meta) setInitial(text);
  };

  const handleCopySave = async () => {
    const name = copyName.trim();
    if (!name) {
      store.toast("warn", "请输入副本名称");
      return;
    }
    const meta = await promptCreate(name, text);
    if (meta) {
      setCopyOpen(false);
      setCopyName("");
      setSelectedId(meta.id);
    }
  };

  const handleImport = async () => {
    const meta = await promptImport();
    if (meta) setSelectedId(meta.id);
  };

  const handleDelete = async () => {
    if (!selected) return;
    const ok = await promptDelete(selected.id);
    setDeleteOpen(false);
    if (ok) {
      const rest = prompts.filter((prompt) => prompt.id !== selected.id);
      setSelectedId(rest[0]?.id ?? "");
    }
  };

  return (
    <div className="page-stack">
      <div className="prompts-split">
        <Card
          className="prompt-list-card"
          title="指令库"
          desc={`${prompts.length} 份指令，按类型与关键词筛选。`}
          actions={
            <Button variant="ghost" size="sm" icon={<Download size={12} aria-hidden="true" />} onClick={() => void handleImport()}>
              导入
            </Button>
          }
        >
          <div className="stack">
            <SearchInput value={query} onChange={setQuery} placeholder="搜索名称、文件或标签" ariaLabel="搜索指令" />
            <Tabs
              items={KIND_FILTERS.map((item) => ({
                value: item.value,
                label: item.label,
                count: item.value === "all" ? prompts.length : prompts.filter((prompt) => prompt.kind === item.value).length,
              }))}
              value={kind}
              onChange={(value) => setKind(value as KindFilter)}
              ariaLabel="指令类型"
            />
          </div>

          <div className="prompt-list">
            {filtered.length === 0 ? (
              <p className="hint-text prompt-list-empty">没有匹配的指令。</p>
            ) : (
              <div className="list">
                {filtered.map((prompt) => (
                  <button
                    key={prompt.id}
                    type="button"
                    className={cx("list-item", prompt.id === selectedId && "is-active")}
                    onClick={() => {
                      setSelectedId(prompt.id);
                      setMode("edit");
                    }}
                  >
                    <span className="list-main">
                      <span className="list-title">{prompt.name}</span>
                      <span className="list-sub">
                        {PROMPT_KIND_LABEL[prompt.kind]} · {formatChars(prompt.chars)}
                      </span>
                    </span>
                    <span className="list-meta">
                      {prompt.recommendedFor.slice(0, 4).map((id) => (
                        <span className="glyph-mini" key={id} title={targets.find((target) => target.id === id)?.name ?? id}>
                          {glyphFor(id)}
                        </span>
                      ))}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </Card>

        <Card
          className="editor-card"
          title={
            selected ? (
              <span className="row wrap">
                {selected.name}
                <Badge tone="neutral">{PROMPT_KIND_LABEL[selected.kind]}</Badge>
              </span>
            ) : (
              "指令详情"
            )
          }
          desc={selected ? `${selected.file} · ${formatChars(selected.chars)} · 更新于 ${timeAgo(selected.updatedAt)}` : "从左侧选择一份指令"}
          actions={
            <>
              <Button
                variant="ghost"
                size="sm"
                icon={<Plus size={12} aria-hidden="true" />}
                disabled={!selected}
                onClick={() => {
                  setCopyName(selected ? `${selected.name} 副本` : "");
                  setCopyOpen(true);
                }}
              >
                另存副本
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={<Trash2 size={12} aria-hidden="true" />}
                disabled={!selected || Boolean(busy)}
                onClick={() => setDeleteOpen(true)}
              >
                删除
              </Button>
              <Button
                variant="primary"
                size="sm"
                icon={<Save size={12} aria-hidden="true" />}
                disabled={!dirty}
                loading={busy === "保存指令"}
                onClick={() => void handleSave()}
              >
                保存
              </Button>
            </>
          }
        >
          {!selected ? (
            <EmptyState
              icon={<FileCode2 size={20} />}
              title="未选择指令"
              desc="左侧列出了当前指令库的全部版本；也可以从文件导入一份新的指令。"
            />
          ) : (
            <div className="stack">
              <Tabs
                items={[
                  { value: "edit", label: "编辑" },
                  { value: "preview", label: "只读预览" },
                ]}
                value={mode}
                onChange={(value) => setMode(value as "edit" | "preview")}
                ariaLabel="编辑模式"
              />
              {loading ? (
                <div className="loading-block" aria-busy="true">
                  <div className="skeleton loading-line" style={{ width: "60%" }} />
                  <div className="skeleton" style={{ height: 220 }} />
                  <div className="skeleton loading-line" style={{ width: "40%" }} />
                </div>
              ) : mode === "edit" ? (
                <CodeEditor
                  value={text}
                  onChange={setText}
                  initial={initial}
                  rows={24}
                  ariaLabel="指令正文"
                  placeholder="在这里编辑指令正文"
                />
              ) : (
                <CodeViewer text={text} title={selected.file} maxHeight={560} wrap />
              )}
              <div className="row between prompt-foot">
                <span className="hint-text">
                  推荐目标：
                  {selected.recommendedFor.length > 0
                    ? selected.recommendedFor
                        .map((id) => targets.find((target) => target.id === id)?.name ?? id)
                        .join("、")
                    : "无"}
                </span>
                <span className="hint-text">{dirty ? "当前有未保存的修改" : "内容已同步"}</span>
              </div>
              {selected.desc ? <p className="hint-text">{selected.desc}</p> : null}
            </div>
          )}
        </Card>
      </div>

      <Modal
        open={copyOpen}
        title="另存副本"
        desc="以当前编辑内容创建一份新的指令，不会覆盖原文件。"
        onClose={() => setCopyOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCopyOpen(false)}>
              取消
            </Button>
            <Button variant="primary" loading={busy === "新建指令"} onClick={() => void handleCopySave()}>
              创建副本
            </Button>
          </>
        }
      >
        <label className="field">
          <span className="field-label">副本名称</span>
          <input
            className="input"
            value={copyName}
            onChange={(event) => setCopyName(event.target.value)}
            placeholder="例如：哥布林 V0.2 内核 副本"
            autoFocus
          />
        </label>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        danger
        title="删除指令"
        body={selected ? `将删除「${selected.name}」及其文件，操作不可撤销。` : undefined}
        confirmText="删除"
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
