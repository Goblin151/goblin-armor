import { useEffect, useMemo, useState } from "react";
import { Plus, Save, ShieldCheck, Trash2 } from "lucide-react";
import { useStore } from "../store/store";
import { SKILL_SOURCE_LABEL } from "../lib/labels";
import { cx, formatChars } from "../lib/format";
import Badge from "../components/Badge";
import Button from "../components/Button";
import Card from "../components/Card";
import CodeEditor from "../components/CodeEditor";
import ConfirmDialog from "../components/ConfirmDialog";
import EmptyState from "../components/EmptyState";
import Modal from "../components/Modal";
import SearchInput from "../components/SearchInput";
import Tabs from "../components/Tabs";
import Toggle from "../components/Toggle";

type SourceFilter = "all" | "bundled" | "user";

export default function Skills() {
  const store = useStore();
  const { skills, targets, busy, skillRead, skillSave, skillToggle, skillCreate, skillDelete, run, actions } = store;

  const [query, setQuery] = useState("");
  const [source, setSource] = useState<SourceFilter>("all");
  const [category, setCategory] = useState("all");
  const [selectedId, setSelectedId] = useState("");
  const [text, setText] = useState("");
  const [initial, setInitial] = useState("");
  const [loading, setLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  const selected = skills.find((skill) => skill.id === selectedId) ?? null;
  const syncTargets = targets.filter((target) => target.caps.includes("skills"));

  useEffect(() => {
    if (!selectedId && skills.length > 0) setSelectedId(skills[0].id);
    if (selectedId && !skills.some((skill) => skill.id === selectedId)) {
      setSelectedId(skills[0]?.id ?? "");
    }
  }, [skills, selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setText("");
      setInitial("");
      return;
    }
    let alive = true;
    setLoading(true);
    void skillRead(selectedId).then((body) => {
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
  // 分类清单从现有数据派生：按数量降序，「其他」永远排最后
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const skill of skills) {
      const cat = skill.category || "其他";
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) =>
      a[0] === "其他" ? 1 : b[0] === "其他" ? -1 : b[1] - a[1] || a[0].localeCompare(b[0]),
    );
  }, [skills]);

  const filtered = useMemo(
    () =>
      skills.filter((skill) => {
        if (source !== "all" && skill.source !== source) return false;
        if (category !== "all" && (skill.category || "其他") !== category) return false;
        if (!keyword) return true;
        return skill.name.toLowerCase().includes(keyword) || skill.desc.toLowerCase().includes(keyword) || skill.id.includes(keyword);
      }),
    [keyword, skills, source, category],
  );

  const dirty = selected !== null && text !== initial;
  const enabledCount = skills.filter((skill) => skill.enabled).length;
  const syncedTotal = skills.reduce((sum, skill) => sum + skill.syncedTargets.length, 0);

  const handleSave = async () => {
    if (!selected) return;
    const item = await skillSave(selected.id, text);
    if (item) setInitial(text);
  };

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) {
      store.toast("warn", "请输入技能名称");
      return;
    }
    const item = await skillCreate(name, newDesc.trim() || "自定义技能");
    if (item) {
      setCreateOpen(false);
      setNewName("");
      setNewDesc("");
      setSelectedId(item.id);
    }
  };

  const handleDelete = async () => {
    if (!selected) return;
    const ok = await skillDelete(selected.id);
    setDeleteOpen(false);
    if (ok) {
      const rest = skills.filter((skill) => skill.id !== selected.id);
      setSelectedId(rest[0]?.id ?? "");
    }
  };

  return (
    <div className="page-stack">
      <div className="skills-metrics">
        <div className="metric-chip">
          <span className="metric-label">技能总数</span>
          <span className="metric-value">{skills.length}</span>
        </div>
        <div className="metric-chip">
          <span className="metric-label">启用中</span>
          <span className="metric-value">{enabledCount}</span>
        </div>
        <div className="metric-chip">
          <span className="metric-label">同步次数</span>
          <span className="metric-value">{syncedTotal}</span>
        </div>
        <div className="metric-chip">
          <span className="metric-label">可同步目标</span>
          <span className="metric-value">{syncTargets.length}</span>
        </div>
      </div>

      <div className="skills-split">
        <Card
          className="prompt-list-card"
          title="技能库"
          desc="技能按需触发，启用状态决定是否随安装一起下发。"
          actions={
            <Button variant="ghost" size="sm" icon={<Plus size={12} aria-hidden="true" />} onClick={() => setCreateOpen(true)}>
              新建
            </Button>
          }
        >
          <div className="stack">
            <SearchInput value={query} onChange={setQuery} placeholder="搜索技能名称或说明" ariaLabel="搜索技能" />
            <label className="skill-category-row">
              <span className="skill-category-label">分类</span>
              <select
                className="skill-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="按分类筛选技能"
              >
                <option value="all">全部（{skills.length}）</option>
                {categories.map(([cat, n]) => (
                  <option key={cat} value={cat}>
                    {cat}（{n}）
                  </option>
                ))}
              </select>
            </label>
            <Tabs
              items={[
                { value: "all", label: "全部", count: skills.length },
                { value: "bundled", label: SKILL_SOURCE_LABEL.bundled, count: skills.filter((skill) => skill.source === "bundled").length },
                { value: "user", label: SKILL_SOURCE_LABEL.user, count: skills.filter((skill) => skill.source === "user").length },
              ]}
              value={source}
              onChange={(value) => setSource(value as SourceFilter)}
              ariaLabel="技能来源"
            />
          </div>

          <div className="prompt-list">
            {filtered.length === 0 ? (
              <p className="hint-text prompt-list-empty">没有匹配的技能。</p>
            ) : (
              <div className="list">
                {filtered.map((skill) => (
                  <div key={skill.id} className={cx("list-item skill-item", skill.id === selectedId && "is-active")}>
                    <button
                      type="button"
                      className="skill-item-main"
                      onClick={() => setSelectedId(skill.id)}
                      aria-pressed={skill.id === selectedId}
                    >
                      <span className="list-main">
                        <span className="list-title">{skill.name}</span>
                        <span className="list-sub">
                          {SKILL_SOURCE_LABEL[skill.source]} · {formatChars(skill.chars)} · 同步 {skill.syncedTargets.length}
                        </span>
                      </span>
                    </button>
                    <Toggle
                      size="sm"
                      checked={skill.enabled}
                      label={`${skill.enabled ? "停用" : "启用"} ${skill.name}`}
                      disabled={busy === "切换技能"}
                      onChange={(value) => void skillToggle(skill.id, value)}
                    />
                  </div>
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
                <Badge tone={selected.source === "bundled" ? "neutral" : "info"}>{SKILL_SOURCE_LABEL[selected.source]}</Badge>
                {selected.enabled ? <Badge tone="ok">启用中</Badge> : <Badge>已停用</Badge>}
              </span>
            ) : (
              "技能详情"
            )
          }
          desc={selected ? `${formatChars(selected.chars)} · 已同步到 ${selected.syncedTargets.length} 个目标` : "从左侧选择一个技能"}
          actions={
            <>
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
                loading={busy === "保存技能"}
                onClick={() => void handleSave()}
              >
                保存
              </Button>
            </>
          }
        >
          {!selected ? (
            <EmptyState
              icon={<ShieldCheck size={20} />}
              title="未选择技能"
              desc="技能库中的条目会按启用状态同步到支持技能机制的客户端。"
              action={
                <Button variant="primary" onClick={() => setCreateOpen(true)}>
                  新建技能
                </Button>
              }
            />
          ) : (
            <div className="stack">
              <p className="hint-text">{selected.desc}</p>
              {loading ? (
                <div className="loading-block" aria-busy="true">
                  <div className="skeleton" style={{ height: 200 }} />
                </div>
              ) : (
                <CodeEditor value={text} onChange={setText} initial={initial} rows={18} ariaLabel="技能正文" />
              )}

              <div className="sync-block">
                <div className="row between">
                  <span className="section-label">按目标同步</span>
                  <span className="hint-text">{selected.enabled ? "仅下发启用中的技能" : "该技能已停用，不会下发"}</span>
                </div>
                <div className="sync-grid">
                  {syncTargets.map((target) => {
                    const synced = selected.syncedTargets.includes(target.id);
                    return (
                      <div className="sync-card" key={target.id}>
                        <span className={cx("glyph", target.state !== "installed" && "is-muted")} aria-hidden="true">
                          {target.glyph}
                        </span>
                        <div className="sync-copy">
                          <span className="sync-name">{target.name}</span>
                          <span className="sync-sub">{synced ? "已同步" : "未同步"}</span>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={busy === "同步技能"}
                          onClick={() => void run("同步技能", () => actions.skillSync(target.id))}
                        >
                          同步技能
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>

      <Modal
        open={createOpen}
        title="新建技能"
        desc="新技能会写入技能库目录，默认启用并等待同步。"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button variant="primary" loading={busy === "新建技能"} onClick={() => void handleCreate()}>
              创建
            </Button>
          </>
        }
      >
        <div className="stack">
          <label className="field">
            <span className="field-label">名称</span>
            <input
              className="input"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="例如：日志取证"
              autoFocus
            />
          </label>
          <label className="field">
            <span className="field-label">说明</span>
            <input
              className="input"
              value={newDesc}
              onChange={(event) => setNewDesc(event.target.value)}
              placeholder="一句话说明技能的触发场景"
            />
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        danger
        title="删除技能"
        body={selected ? `将删除「${selected.name}」，已同步到客户端的副本不会自动回收。` : undefined}
        confirmText="删除"
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
