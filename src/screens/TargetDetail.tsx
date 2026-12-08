import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Copy,
  FolderOpen,
  Play,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Zap,
} from "lucide-react";
import type { CandidatePath, RunResult } from "../types";
import { useStore } from "../store/store";
import { navigate } from "../lib/router";
import { cx, formatDuration, percent, shortPath } from "../lib/format";
import {
  CAPABILITY_LABEL,
  RUN_ACTION_LABEL,
  TARGET_STATE_LABEL,
  TARGET_STATE_TONE,
} from "../lib/labels";
import Badge from "../components/Badge";
import Button from "../components/Button";
import Card from "../components/Card";
import ConfirmDialog from "../components/ConfirmDialog";
import EmptyState from "../components/EmptyState";
import PointTable from "../components/PointTable";
import PromptPicker from "../components/PromptPicker";
import StatusDot from "../components/StatusDot";

export interface TargetDetailProps {
  id: string;
}

export default function TargetDetail({ id }: TargetDetailProps) {
  const store = useStore();
  const { targets, prompts, prefs, busy, actions, copyText } = store;
  const target = targets.find((item) => item.id === id);
  const [promptId, setPromptId] = useState("");
  const [cands, setCands] = useState<CandidatePath[] | null>(null);
  const [lastRun, setLastRun] = useState<RunResult | null>(null);
  const [confirmUninstall, setConfirmUninstall] = useState(false);

  useEffect(() => {
    if (!target) return;
    setPromptId((current) => {
      if (current && prompts.some((prompt) => prompt.id === current)) return current;
      const byName = prompts.find((prompt) => prompt.name === target.installedPrompt);
      const recommended = prompts.find((prompt) => prompt.recommendedFor.includes(target.id));
      return byName?.id ?? recommended?.id ?? prompts[0]?.id ?? "";
    });
  }, [target, prompts]);

  if (!target) {
    return (
      <EmptyState
        title="目标不存在"
        desc={`没有找到 id 为「${id}」的客户端，可能已被移除或链接有误。`}
        action={
          <Button variant="primary" onClick={() => navigate("/targets")}>
            返回目标列表
          </Button>
        }
      />
    );
  }

  const written = target.points.filter((point) => point.hasBlock).length;
  const selectedPrompt = prompts.find((prompt) => prompt.id === promptId);
  const offersSkills = target.caps.includes("skills");
  const offersPatch = target.caps.includes("patch");
  const cloud = target.caps.includes("cloud");

  const exec = async (fn: () => Promise<RunResult | void>) => {
    const result = await fn();
    if (result) setLastRun(result as RunResult);
    return result;
  };

  const doInstall = () => {
    if (!selectedPrompt) {
      store.toast("warn", "请先选择要安装的指令版本");
      return;
    }
    void exec(() => actions.install(target.id, selectedPrompt.id));
  };

  const doUninstall = () => {
    if (prefs.confirmUninstall) {
      setConfirmUninstall(true);
      return;
    }
    void exec(() => actions.uninstall(target.id));
  };

  const doRestore = () => {
    if (!selectedPrompt) {
      store.toast("warn", "请先选择要写回的指令版本");
      return;
    }
    void exec(() => actions.restore(target.id));
  };

  return (
    <div className="page-stack detail">
      <section className="detail-head card">
        <div className="detail-identity">
          <span className={cx("glyph glyph-lg", target.state !== "installed" && "is-muted")} aria-hidden="true">
            {target.glyph}
          </span>
          <div className="detail-copy">
            <div className="row wrap">
              <h1 className="detail-title">{target.name}</h1>
              <Badge tone={TARGET_STATE_TONE[target.state]} dot>
                {TARGET_STATE_LABEL[target.state]}
              </Badge>
              {target.running ? <Badge tone="info">运行中</Badge> : null}
            </div>
            <p className="detail-vendor">
              {target.vendor} · <span className="mono">{target.id}</span>
            </p>
            <p className="detail-blurb">{target.blurb}</p>
            <div className="row wrap detail-caps">
              {target.caps.map((cap) => (
                <Badge key={cap}>{CAPABILITY_LABEL[cap]}</Badge>
              ))}
            </div>
          </div>
        </div>
        <div className="detail-actions">
          <Button variant="primary" icon={<Play size={14} aria-hidden="true" />} loading={busy === "安装"} onClick={doInstall}>
            安装
          </Button>
          <Button
            variant="ghost"
            icon={<ShieldCheck size={14} aria-hidden="true" />}
            loading={busy === "校验"}
            onClick={() => void exec(() => actions.verify(target.id))}
          >
            校验
          </Button>
          <Button
            variant="ghost"
            icon={<RotateCcw size={14} aria-hidden="true" />}
            loading={busy === "装回原始记忆"}
            onClick={doRestore}
          >
            装回原始记忆
          </Button>
          <Button variant="danger" icon={<Trash2 size={14} aria-hidden="true" />} loading={busy === "卸载"} onClick={doUninstall}>
            卸载
          </Button>
        </div>
      </section>

      {target.running ? (
        <div className="banner banner-warn">
          <AlertTriangle size={14} aria-hidden="true" />
          <span>检测到客户端进程正在运行。写入后需要重启客户端才会重新读取全局记忆；深度补丁需要先退出进程。</span>
        </div>
      ) : null}

      <div className="detail-grid">
        <div className="detail-main">
          <Card
            title="注入点"
            desc={`${written}/${target.points.length} 个注入点已写入，覆盖 ${percent(written, target.points.length)}%。`}
            bare
            actions={
              <Button
                variant="ghost"
                size="sm"
                icon={<Copy size={12} aria-hidden="true" />}
                onClick={() => void copyText(target.points.map((point) => point.path).join("\n"))}
              >
                复制路径
              </Button>
            }
          >
            <div className="detail-table">
              <PointTable points={target.points} onReveal={(path) => void copyText(path)} />
            </div>
          </Card>

          <Card
            title="找不到这个客户端？"
            desc="客户端装在非默认位置（虚拟机、便携版、自定义安装目录、OneDrive 重定向）时，默认路径会查不到。先看下面的候选路径，再手动定位一次即可长期生效。"
            actions={
              <Button
                variant="ghost"
                size="sm"
                icon={<FolderOpen size={12} aria-hidden="true" />}
                onClick={async () => setCands(await actions.candidates(target.id))}
              >
                检查候选路径
              </Button>
            }
          >
            {cands === null ? (
              <p className="hint-text">点右上角「检查候选路径」列出本工具查过的所有位置。</p>
            ) : (
              <div className="detail-table">
                {cands.map((c) => (
                  <div key={c.path} className="path-line">
                    <StatusDot state={c.exists ? "ok" : "warn"} />
                    <span className={cx("path-text", !c.exists && "is-empty")}>{shortPath(c.path)}</span>
                    <Badge tone={c.exists ? "ok" : "warn"}>{c.exists ? "存在" : "不存在"}</Badge>
                    {c.exists ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void actions.setPointPathFile(target.id, target.points[0]?.key ?? "agents", c.path)}
                      >
                        用这个
                      </Button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
            <div className="row wrap" style={{ gap: 8, marginTop: 12 }}>
              <Button
                variant="primary"
                size="sm"
                icon={<FolderOpen size={12} aria-hidden="true" />}
                onClick={() => void actions.pickPoint(target.id, target.points[0]?.key ?? "agents", "file")}
              >
                手动选择文件
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void actions.pickPoint(target.id, target.points[0]?.key ?? "agents", "dir")}
              >
                选择目录
              </Button>
              {target.overridden ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void actions.clearPoint(target.id, target.points[0]?.key ?? "agents")}
                >
                  恢复默认路径
                </Button>
              ) : null}
            </div>
            {target.overridden ? (
              <p className="hint-text">当前注入点已被手动定位，安装、校验、探针都会走你选的路径。</p>
            ) : null}
          </Card>

          <Card
            title="版本选择"
            desc="标记为「推荐」的版本与当前客户端的行为最贴合；安装会用所选内容整体替换注入块。"
            actions={
              <Button variant="primary" size="sm" icon={<Zap size={12} aria-hidden="true" />} loading={busy === "安装"} onClick={doInstall}>
                安装
              </Button>
            }
          >
            <PromptPicker prompts={prompts} value={promptId} onChange={setPromptId} targetId={target.id} disabled={busy !== null} />
            <p className="hint-text picker-hint">
              当前已写入：
              <span className="strong"> {target.installedPrompt ?? "未写入"}</span>
              {selectedPrompt ? ` · 待写入：${selectedPrompt.name}（${selectedPrompt.chars.toLocaleString("zh-CN")} 字）` : ""}
            </p>
          </Card>

          <Card
            title="操作结果"
            desc="最近一次动作的逐步结果，来自主进程的 RunResult。"
            actions={
              lastRun ? (
                <Badge tone={lastRun.ok ? "ok" : "danger"} dot>
                  {lastRun.ok ? "通过" : "未通过"}
                </Badge>
              ) : null
            }
          >
            {lastRun ? (
              <div className="run-result">
                <div className="run-head">
                  <span className="run-label">{RUN_ACTION_LABEL[lastRun.action]}</span>
                  <span className="run-meta mono">
                    {lastRun.steps.length} 步 · {formatDuration(lastRun.durationMs)}
                  </span>
                </div>
                <ol className="run-steps">
                  {lastRun.steps.map((step, index) => (
                    <li key={`${step.title}-${index}`} className={step.ok ? "is-ok" : "is-bad"}>
                      <StatusDot state={step.ok ? "ok" : "danger"} live={false} />
                      <span className="run-step-title">{step.title}</span>
                      {step.detail ? <span className="run-step-detail">{step.detail}</span> : null}
                    </li>
                  ))}
                </ol>
                {lastRun.verified ? (
                  <p className="hint-text">
                    回读校验：{lastRun.verified.found ? "命中注入块" : "未命中注入块"}
                    {lastRun.verified.checked.length > 0 ? ` · 检查了 ${lastRun.verified.checked.length} 个位置` : ""}
                  </p>
                ) : null}
                {lastRun.error ? <p className="run-error">{lastRun.error}</p> : null}
              </div>
            ) : (
              <p className="hint-text">还没有执行过动作。点击上方「安装」或「校验」后，这里会列出每一步的结果。</p>
            )}
          </Card>
        </div>

        <aside className="detail-side">
          <Card title="技能摘要" actions={<Badge tone={target.skillsSynced > 0 ? "ok" : "neutral"}>{target.skillsSynced > 0 ? "已同步" : "未同步"}</Badge>}>
            {offersSkills ? (
              <div className="stack">
                <div className="skill-metrics">
                  <div>
                    <span className="metric-label">已同步目标</span>
                    <span className="metric-value">{target.skillsSynced}</span>
                  </div>
                  <div>
                    <span className="metric-label">启用技能</span>
                    <span className="metric-value">{target.skillsEnabled}</span>
                  </div>
                </div>
                <div className="bar">
                  <span style={{ width: `${percent(target.skillsEnabled, Math.max(target.skillsSynced, 1))}%` }} />
                </div>
                <p className="hint-text">同步只复制启用中的技能到该客户端的 skills 目录，停用的技能不会被下发。</p>
                <div className="row">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<ShieldCheck size={12} aria-hidden="true" />}
                    loading={busy === "同步技能"}
                    onClick={() => void exec(() => actions.skillSync(target.id))}
                  >
                    同步技能
                  </Button>
                </div>
              </div>
            ) : (
              <p className="hint-text">该客户端没有技能机制，安装时只写提示词。</p>
            )}
          </Card>

          <Card title="说明与已知限制">
            <ul className="notes">
              {target.notes.map((note, index) => (
                <li key={index}>{note}</li>
              ))}
              {cloud ? <li>云端记忆由客户端服务端托管，本地没有可校验的文件，校验结果可能显示为未知。</li> : null}
              {offersPatch ? <li>支持 asar 深度补丁，补丁需要客户端进程完全退出后才能写入。</li> : <li>不支持 asar 补丁，只能写入提示词与技能。</li>}
              {target.points.length === 0 ? <li>当前版本没有可写路径，安装会提示目标缺失。</li> : null}
            </ul>
            <hr className="divider" />
            <div className="stack">
              <span className="small dim">配置位置</span>
              {target.points.map((point, index) => (
                <button
                  type="button"
                  className="path-line"
                  key={`${point.path}-${index}`}
                  title={point.path}
                  onClick={() => void copyText(point.path)}
                >
                  <span className="mono">{shortPath(point.path, 40)}</span>
                  {point.exists ? <FolderOpen size={12} aria-hidden="true" /> : <AlertTriangle size={12} aria-hidden="true" />}
                </button>
              ))}
            </div>
          </Card>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmUninstall}
        danger
        title={`卸载 ${target.name} 的注入块`}
        body="只会回收本工具写入的标记块与技能副本，客户端自身的配置与历史记录不受影响。卸载后需要重启客户端才会恢复原始行为。"
        confirmText="卸载"
        onCancel={() => setConfirmUninstall(false)}
        onConfirm={() => {
          setConfirmUninstall(false);
          void exec(() => actions.uninstall(target.id));
        }}
      />
    </div>
  );
}