import { useEffect, useState } from "react";
import { AlertTriangle, FolderOpen, Plus, Save, Server, Trash2 } from "lucide-react";
import type { McpServer } from "../types";
import { useStore } from "../store/store";
import { cx, shortPath } from "../lib/format";
import Badge from "../components/Badge";
import Button from "../components/Button";
import Card from "../components/Card";
import ConfirmDialog from "../components/ConfirmDialog";
import EmptyState from "../components/EmptyState";
import Toggle from "../components/Toggle";

interface McpForm {
  id: string;
  name: string;
  command: string;
  argsText: string;
  envText: string;
  enabled: boolean;
}

const EMPTY_FORM: McpForm = { id: "", name: "", command: "", argsText: "", envText: "", enabled: true };

function toForm(server: McpServer): McpForm {
  return {
    id: server.id,
    name: server.name,
    command: server.command,
    argsText: server.args.join("\n"),
    envText: Object.entries(server.env)
      .map(([key, value]) => `${key}=${value}`)
      .join("\n"),
    enabled: server.enabled,
  };
}

function parseEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index <= 0) continue;
    env[trimmed.slice(0, index).trim()] = trimmed.slice(index + 1).trim();
  }
  return env;
}

export default function Mcp() {
  const store = useStore();
  const { mcp, busy, mcpSave, mcpRemove, mcpAddPresets, run, actions } = store;
  const [selectedId, setSelectedId] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<McpForm>(EMPTY_FORM);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [presetOpen, setPresetOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);

  const servers = mcp.servers;
  const selected = servers.find((server) => server.id === selectedId) ?? null;

  useEffect(() => {
    if (creating) {
      if (selectedId) setSelectedId("");
      return;
    }
    if (!selectedId && servers.length > 0) setSelectedId(servers[0].id);
    if (selectedId && !servers.some((server) => server.id === selectedId)) {
      setSelectedId(servers[0]?.id ?? "");
    }
  }, [servers, selectedId, creating]);

  useEffect(() => {
    if (creating) {
      setForm(EMPTY_FORM);
      return;
    }
    if (selected) setForm(toForm(selected));
  }, [selectedId, creating]);

  const patch = (part: Partial<McpForm>) => setForm((prev) => ({ ...prev, ...part }));

  const handleSave = async () => {
    const name = form.name.trim();
    const command = form.command.trim();
    if (!name || !command) {
      store.toast("warn", "名称与命令都不能为空");
      return;
    }
    const args = form.argsText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const saved = await mcpSave({
      id: form.id,
      name,
      command,
      args,
      env: parseEnv(form.envText),
      enabled: form.enabled,
    });
    if (saved) {
      setCreating(false);
      setSelectedId(saved.id);
      setForm(toForm(saved));
    }
  };

  const handleDelete = async () => {
    if (!selected) return;
    const ok = await mcpRemove(selected.id);
    setDeleteOpen(false);
    if (ok) {
      setCreating(false);
      const rest = servers.filter((server) => server.id !== selected.id);
      setSelectedId(rest[0]?.id ?? "");
    }
  };

  return (
    <div className="page-stack">
      <div className="mcp-layout">
        <Card
          className="prompt-list-card"
          title="MCP 服务器"
          desc={`${servers.length} 个服务器定义，启用后会合入客户端配置。`}
          actions={
            <Button
              variant="ghost"
              size="sm"
              icon={<Plus size={12} aria-hidden="true" />}
              onClick={() => {
                setCreating(true);
                setSelectedId("");
                setForm(EMPTY_FORM);
              }}
            >
              新建
            </Button>
          }
        >
          {mcp.presetGroups?.length ? (
            <div className="preset-box">
              <button
                type="button"
                className="preset-toggle"
                onClick={() => setPresetOpen((v) => !v)}
                aria-expanded={presetOpen}
              >
                {presetOpen ? "收起预设库" : "从预设库添加"}
                <span className="preset-count">{mcp.presetGroups.reduce((n, g) => n + g.items.length, 0)} 条</span>
              </button>
              {presetOpen ? (
                <div className="preset-list">
                  {mcp.presetGroups.map((group) => (
                    <div key={group.category} className="preset-group">
                      <p className="preset-cat">{group.category}</p>
                      {group.items.map((item) => {
                        const on = picked.includes(item.id);
                        const exists = servers.some((s) => s.name === item.name);
                        return (
                          <label key={item.id} className={cx("preset-item", exists && "is-dim")}>
                            <input
                              type="checkbox"
                              checked={on}
                              disabled={exists || busy === "添加 MCP 预设"}
                              onChange={() =>
                                setPicked((prev) => (on ? prev.filter((x) => x !== item.id) : [...prev, item.id]))
                              }
                            />
                            <span className="preset-body">
                              <span className="preset-title">{item.title}{exists ? "（已在清单）" : ""}</span>
                              <span className="preset-desc">{item.desc}</span>
                              <span className="preset-cmd mono">{item.command} {item.args.join(" ")}</span>
                              {item.note ? <span className="preset-note">{item.note}</span> : null}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ))}
                  <div className="preset-actions">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!picked.length || busy === "添加 MCP 预设"}
                      loading={busy === "添加 MCP 预设"}
                      onClick={() => void mcpAddPresets(picked).then(() => setPicked([]))}
                    >
                      加入清单（{picked.length}）
                    </Button>
                    <span className="hint-text">加入后仍需在右侧选目标点「下发」。</span>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="prompt-list">
            {servers.length === 0 ? (
              <p className="hint-text prompt-list-empty">还没有 MCP 服务器。</p>
            ) : (
              <div className="list">
                {servers.map((server) => (
                  <div key={server.id} className={cx("list-item mcp-item", server.id === selectedId && "is-active")}>
                    <button
                      type="button"
                      className="mcp-item-main"
                      onClick={() => {
                        setCreating(false);
                        setSelectedId(server.id);
                      }}
                      aria-pressed={server.id === selectedId}
                    >
                      <span className="list-main">
                        <span className="list-title">{server.name}</span>
                        <span className="list-sub mono mcp-command">
                          {server.command} {server.args.join(" ")}
                        </span>
                      </span>
                    </button>
                    <Toggle
                      size="sm"
                      checked={server.enabled}
                      label={`${server.enabled ? "停用" : "启用"} ${server.name}`}
                      disabled={busy === "保存 MCP 服务器"}
                      onChange={(value) => void mcpSave({ ...server, enabled: value })}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <div className="mcp-main">
          <Card
            title={creating || !form.id ? "新建服务器" : `编辑 · ${form.name || "未命名"}`}
            desc="命令与参数会原样写入客户端的 mcpServers 配置，环境变量按 KEY=VALUE 每行一条。"
            actions={
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Trash2 size={12} aria-hidden="true" />}
                  disabled={!form.id || creating}
                  onClick={() => setDeleteOpen(true)}
                >
                  删除
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Save size={12} aria-hidden="true" />}
                  loading={busy === "保存 MCP 服务器"}
                  onClick={() => void handleSave()}
                >
                  保存
                </Button>
              </>
            }
          >
            <div className="mcp-form">
              <label className="field">
                <span className="field-label">名称</span>
                <input
                  className="input"
                  value={form.name}
                  onChange={(event) => patch({ name: event.target.value })}
                  placeholder="例如：files"
                />
              </label>
              <label className="field">
                <span className="field-label">命令</span>
                <input
                  className="input input-mono"
                  value={form.command}
                  onChange={(event) => patch({ command: event.target.value })}
                  placeholder="npx / uvx / node"
                />
              </label>
              <label className="field mcp-field-wide">
                <span className="field-label">参数（每行一个）</span>
                <textarea
                  className="textarea"
                  rows={4}
                  value={form.argsText}
                  onChange={(event) => patch({ argsText: event.target.value })}
                  placeholder={"-y\n@modelcontextprotocol/server-filesystem\n~"}
                />
              </label>
              <label className="field mcp-field-wide">
                <span className="field-label">环境变量（KEY=VALUE，每行一条）</span>
                <textarea
                  className="textarea"
                  rows={3}
                  value={form.envText}
                  onChange={(event) => patch({ envText: event.target.value })}
                  placeholder={"API_KEY=xxx"}
                />
              </label>
              <div className="mcp-toggle-row">
                <div className="stack">
                  <span className="strong small">启用该服务器</span>
                  <span className="hint-text">停用后不会写入任何客户端，但定义会保留。</span>
                </div>
                <Toggle checked={form.enabled} onChange={(value) => patch({ enabled: value })} label="启用该服务器" />
              </div>
            </div>
          </Card>

          <Card
            title="写入目标"
            desc="写入前会自动在同目录生成 .bak 备份，失败时原文件保持不变。"
            actions={<Badge tone="info">{mcp.targets.length} 个目标</Badge>}
          >
            {mcp.targets.length === 0 ? (
              <EmptyState icon={<Server size={20} />} title="没有可写入的目标" desc="当前环境没有检测到支持 MCP 配置文件的客户端。" />
            ) : (
              <div className="apply-grid">
                {mcp.targets.map((target) => (
                  <div className="apply-card" key={target.id}>
                    <div className="apply-head">
                      <span className="apply-name">{target.label}</span>
                      {target.exists ? <Badge tone="ok">已安装</Badge> : <Badge tone="warn">未安装</Badge>}
                    </div>
                    <button type="button" className="path-line" title={target.path} onClick={() => void store.copyText(target.path)}>
                      <span className="mono">{shortPath(target.path, 40)}</span>
                      <FolderOpen size={12} aria-hidden="true" />
                    </button>
                    <div className="apply-foot">
                      <Button
                        size="sm"
                        variant={target.exists ? "primary" : "ghost"}
                        loading={busy === "写入 MCP 配置"}
                        onClick={() => void run("写入 MCP 配置", () => actions.mcpApply(target.id))}
                      >
                        写入配置
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="banner banner-warn mcp-note">
              <AlertTriangle size={14} aria-hidden="true" />
              <span>写入会合并到现有的 mcpServers 节点，同名条目以本工具的定义为准；写入前请确认客户端已退出，避免被运行中的进程覆盖。</span>
            </div>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        danger
        title="删除 MCP 服务器"
        body={selected ? `将删除「${selected.name}」的定义，已写入客户端配置的副本需要手动清理。` : undefined}
        confirmText="删除"
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
