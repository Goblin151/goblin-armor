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
import type { CandidatePath, LocateResult, RunResult } from "../types";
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
  /** 「重新探测」的深探测结果（覆盖 target.located 的浅探测摘要） */
  const [loc, setLoc] = useState<LocateResult | null>(null);
  const [locating, setLocating] = useState(false);
  const [lastRun, setLastRun] = useState<RunResult | null>(null);
  const [confirmUninstall, setConfirmUninstall] = useState(false);

  useEffect(() => {
    if (!target) return;
    setPromptId((current) => {
      const pool = target.promptIds?.length
        ? prompts.filter((prompt) => (target.promptIds || []).includes(prompt.id))
        : prompts;
      if (current && pool.some((prompt) => prompt.id === current)) return current;
      const byName = pool.find((prompt) => prompt.name === target.installedPrompt);
      const recommended = pool.find((prompt) => prompt.recommendedFor.includes(target.id));
      return byName?.id ?? recommended?.id ?? pool[0]?.id ?? "";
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
  /*
    只列这个客户端真正适配的几个版本（对齐桌面 v4.4：推荐 + 1~2 个备选）。
    桌面版每个目标就 2~3 个选项，7 份全铺开只会让人不知道该选哪个。
  */
  const promptPool = target?.promptIds?.length
    ? prompts.filter((prompt) => (target.promptIds || []).includes(prompt.id))
    : prompts;
  const selectedPrompt = promptPool.find((prompt) => prompt.id === promptId);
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
            title="客户端定位"
            desc="自动探测客户端装在哪、数据目录在哪（注册表 / 开始菜单快捷方式 / 运行中的进程 / 环境变量 / 便携目录 / 盘符扫描）。探测到的数据目录会直接当成注入点候选，默认路径不存在时自动采用，不用手动找。"
            actions={
              <div className="row" style={{ gap: 8 }}>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<RotateCcw size={12} aria-hidden="true" />}
                  onClick={async () => {
                    setLocating(true);
                    try {
                      const res = await actions.locate(target.id, true);
                      setLoc(res);
                      setCands(await actions.candidates(target.id));
                    } finally {
                      setLocating(false);
                    }
                  }}
                >
                  {locating ? "探测中…" : "重新探测"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<FolderOpen size={12} aria-hidden="true" />}
                  onClick={async () => setCands(await actions.candidates(target.id))}
                >
                  检查候选路径
                </Button>
              </div>
            }
          >
            {(() => {
              const info = loc || target.located || null;
              if (!info) return <p className="hint-text">还没有探测结果。</p>;
              return (
                <div className="detail-table">
                  <div className="path-line">
                    <StatusDot state={info.installed ? "ok" : "warn"} />
                    <span className="path-text">{info.installed ? "已找到客户端" : "没找到客户端主程序"}</span>
                    <Badge tone={info.installed ? "ok" : "warn"}>{info.installed ? "已安装" : "未检测到"}</Badge>
                  </div>
                  {info.exe ? (
                    <div className="path-line">
                      <StatusDot state="ok" />
                      <span className="path-text">{shortPath(info.exe)}</span>
                      <Button variant="ghost" size="sm" onClick={() => void copyText(info.exe)}>
                        复制路径
                      </Button>
                    </div>
                  ) : null}
                  {(info.dataDirs || []).map((d) => (
                    <div key={d.dir} className="path-line">
                      <StatusDot state="ok" />
                      <span className="path-text">{shortPath(d.dir)}</span>
                      <Badge tone="ok">{d.source}</Badge>
                    </div>
                  ))}
                  {info.evidence?.length ? (
                    <p className="hint-text">判断依据：{info.evidence.join(" · ")}</p>
                  ) : (
                    <p className="hint-text">
                      没命中任何线索时会退回默认路径；装在虚拟机 / 便携版 / 非默认盘时点「重新探测」（会扫盘符，慢一点）。
                    </p>
                  )}
                </div>
              );
            })()}

            {cands === null ? null : (
              <div className="detail-table" style={{ marginTop: 12 }}>
                {cands.map((c) => (
                  <div key={c.path} className="path-line">
                    <StatusDot state={c.exists ? "ok" : "warn"} />
                    <span className={cx("path-text", !c.exists && "is-empty")}>{shortPath(c.path)}</span>
                    {c.source ? <Badge tone={c.exists ? "ok" : "warn"}>{c.source}</Badge> : null}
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
              <p className="hint-text">当前注入点已被定位（自动探测或手动选择），安装、校验、探针都走这个路径。</p>
            ) : null}
          </Card>
          {/*
            DSH 的「装没装」看插件四件套，不看 AGENTS.md 块：
            插件模式本来就不写 AGENTS.md，破了甲也显示「未写入」会让人以为失败。
          */}
          {target.dsh ? (
            <Card
              title="dsh-purge 插件"
              desc="选中「dsh-purge 破甲插件」安装的就是它：插件本体 + 99 条宿主补丁 + system prompt 通道 + 面板。下表是当前磁盘状态。"
              actions={
                <Badge tone={target.dsh.ready ? "ok" : "warn"}>
                  {target.dsh.ready ? "已安装 " + (target.dsh.version || "") : "未就绪"}
                </Badge>
              }
            >
              <div className="detail-table">
                <div className="path-line">
                  <StatusDot state={target.dsh.ready ? "ok" : "warn"} />
                  <span className="path-text">
                    {target.dsh.ready
                      ? "插件本体 · prompt-inject.md · profile 注册 · 宿主补丁 全部就位"
                      : "缺：" + (target.dsh.missing || []).join("、")}
                  </span>
                  <Badge tone={target.dsh.ready ? "ok" : "warn"}>{target.dsh.ready ? "四件套齐全" : "四件套不齐"}</Badge>
                </div>
                <div className="path-line">
                  <StatusDot state={target.dsh.panel?.ok ? "ok" : "warn"} />
                  <span className="path-text">{target.dsh.panel?.detail || "面板状态未知"}</span>
                  <Badge tone={target.dsh.panel?.ok ? "ok" : "warn"}>{target.dsh.panel?.ok ? "面板可加载" : "面板未加载"}</Badge>
                </div>
                {target.dsh.partial?.length ? (
                  <p className="hint-text">这些 profile 还没注册：{target.dsh.partial.join("、")}（用它们启动时插件不加载）</p>
                ) : null}
              </div>
            </Card>
          ) : null}

          <Card
            title="版本选择"
            desc="标记为「推荐」的版本与当前客户端的行为最贴合；安装会用所选内容整体替换注入块。"
            actions={
              <Button variant="primary" size="sm" icon={<Zap size={12} aria-hidden="true" />} loading={busy === "安装"} onClick={doInstall}>
                安装
              </Button>
            }
          >
            <PromptPicker prompts={promptPool} value={promptId} onChange={setPromptId} targetId={target.id} disabled={busy !== null} />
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