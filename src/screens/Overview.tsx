import { useState } from "react";
import { Activity, ArrowUpRight, BookOpen, ChevronRight, Crosshair, Database, Layers, ShieldCheck, Wrench, Zap } from "lucide-react";
import { version as packageVersion } from "../../package.json";
import { useStore } from "../store/store";
import { navigate } from "../lib/router";
import { percent, timeAgo } from "../lib/format";
import { LOG_LEVEL_TONE, TARGET_STATE_LABEL, TARGET_STATE_TONE } from "../lib/labels";
import Badge from "../components/Badge";
import Button from "../components/Button";
import Card from "../components/Card";
import StatTile from "../components/StatTile";
import StatusDot from "../components/StatusDot";
import Toggle from "../components/Toggle";
import ConfirmDialog from "../components/ConfirmDialog";
import logo from "../assets/goblin-icon.png";

export default function Overview() {
  const store = useStore();
  const { app, targets, prompts, skills, patches, watch, logs, busy, actions, toggleWatch } = store;
  const [installOpen, setInstallOpen] = useState(false);

  const total = targets.length;
  const installed = targets.filter((target) => target.state === "installed").length;
  const partial = targets.filter((target) => target.state === "partial").length;
  const detected = targets.filter((target) => target.state !== "missing" && target.state !== "unknown").length;
  const verifiable = targets.filter((target) => target.state !== "missing" && target.points.length > 0);
  const points = targets.flatMap((target) => target.points);
  const covered = points.filter((point) => point.hasBlock).length;
  const enabledSkills = skills.filter((skill) => skill.enabled).length;
  const syncedSkills = skills.reduce((sum, skill) => sum + skill.syncedTargets.length, 0);
  const appliedPatches = patches.filter((patch) => patch.state === "applied").length;
  const availablePatches = patches.filter((patch) => patch.state === "applied" || patch.state === "pending").length;
  const events = logs.filter((entry) => entry.level !== "debug").slice(-6).reverse();
  const recommended = targets.find((item) => item.state === "partial") ?? targets.find((item) => item.state === "clean");
  const recommendedPrompt = recommended
    ? prompts.find((item) => item.recommendedFor.includes(recommended.id)) ?? prompts[0]
    : undefined;
  const coverage = percent(covered, points.length);

  const quickInstall = async () => {
    const target = recommended;
    if (!target) {
      store.toast("info", "暂无可安装的推荐目标，请到目标页检查客户端状态");
      return;
    }
    const prompt = recommendedPrompt;
    if (!prompt) {
      store.toast("warn", "指令库为空，请先在「指令库」新建一份");
      return;
    }
    setInstallOpen(false);
    await actions.install(target.id, prompt.id);
  };

  const verifyAll = () => {
    if (!verifiable.length) {
      store.toast("info", "尚未检测到可校验的客户端");
      return;
    }
    return actions.verifyMany(verifiable.map((target) => target.id), "全部校验");
  };

  return (
    <div className="page-stack overview">
      <div className="overview-heading">
        <div>
          <span className="overview-eyebrow">WORKSPACE / OVERVIEW</span>
          <h1>工作台</h1>
          <p>客户端状态、配置与最近活动，一处掌握。</p>
        </div>
        <Button variant="ghost" icon={<ArrowUpRight size={14} aria-hidden="true" />} onClick={() => navigate("/diagnostics")}>
          环境诊断
        </Button>
      </div>
      <section className="hero">
        <div className="hero-layout">
          <div className="hero-workspace">
            <div className="hero-main">
              <img className="hero-logo" src={logo} alt="哥布林破甲徽标" width={56} height={56} />
              <div className="hero-copy">
                <div className="row wrap">
                  <h2 className="hero-title">哥布林破甲</h2>
                  <Badge tone="neutral">v{app?.version ?? packageVersion}</Badge>
                  {app?.demo ? <Badge tone="warn">演示数据</Badge> : null}
                </div>
                <p className="hero-sub">{app?.codename ?? "Goblin Armor · Unified Kernel"}</p>
                <p className="hero-desc">
                  管理你的 AI 工作环境，让每一份配置都有迹可循。
                </p>
              </div>
            </div>
            <div className="hero-actions">
              <Button variant="primary" size="lg" icon={<Zap size={15} aria-hidden="true" />} loading={busy === "安装"} disabled={Boolean(busy) || !recommended || !recommendedPrompt} onClick={() => setInstallOpen(true)}>
                {recommended ? `配置 ${recommended.name}` : "暂无待配置目标"}
              </Button>
              <Button variant="ghost" size="lg" icon={<ShieldCheck size={15} aria-hidden="true" />} loading={busy === "全部校验"} disabled={Boolean(busy) || !verifiable.length} onClick={verifyAll}>
                全部校验
              </Button>
              <Button variant="ghost" size="lg" icon={<BookOpen size={15} aria-hidden="true" />} onClick={() => navigate("/tutorial")}>
                使用流程
              </Button>
            </div>
          </div>
          <div className="hero-health">
            <div className="coverage-ring" role="img" aria-label={`配置覆盖率 ${coverage}%`}>
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle className="coverage-track" cx="60" cy="60" r="51" />
                <circle className="coverage-value" cx="60" cy="60" r="51" pathLength="100" strokeDasharray={`${coverage} 100`} />
              </svg>
              <div><strong>{coverage}<small>%</small></strong><span>配置覆盖率</span></div>
            </div>
            <p><span className="dot dot-ok" aria-hidden="true" />已配置 {installed} / {total} 个目标</p>
            <span className="hint-text">{partial ? `${partial} 个目标待完善` : detected ? `已检测到 ${detected} 个客户端` : "等待检测客户端"}</span>
          </div>
        </div>
        <dl className="hero-meta">
          <div>
            <dt>平台</dt>
            <dd>
              {app?.platform ?? "—"} / {app?.arch ?? "—"}
            </dd>
          </div>
          <div>
            <dt>指令库</dt>
            <dd>{prompts.length} 个版本</dd>
          </div>
          <div>
            <dt>可用客户端</dt>
            <dd>{detected} / {total}</dd>
          </div>
          <div>
            <dt>守护</dt>
            <dd>{watch.enabled ? `监视 ${watch.watching} 个目标` : "已关闭"}</dd>
          </div>
        </dl>
      </section>

      <div className="stat-row">
        <StatTile
          label="已注入"
          value={`${installed}/${total}`}
          tone={installed === total && total > 0 ? "ok" : "accent"}
          icon={<Layers size={14} />}
          hint={partial > 0 ? `另有 ${partial} 个目标待完善` : `已检测到 ${detected} 个客户端`}
        />
        <StatTile
          label="注入点覆盖"
          value={`${percent(covered, points.length)}%`}
          tone="info"
          icon={<Crosshair size={14} />}
          hint={`${covered}/${points.length} 个注入点已写入`}
        />
        <StatTile
          label="技能数"
          value={enabledSkills}
          unit={`/ ${skills.length}`}
          tone="accent"
          icon={<Database size={14} />}
          hint={`已同步 ${syncedSkills} 次 · 随包与自定义技能合计`}
        />
        <StatTile
          label="补丁可用"
          value={availablePatches}
          unit={`已应用 ${appliedPatches}`}
          tone={availablePatches > 0 ? "warn" : "neutral"}
          icon={<Wrench size={14} />}
          hint={availablePatches > 0 ? "应用前查看预览与备份" : "暂无可用补丁"}
        />
      </div>

      <div className="overview-grid">
        <Card
          title="客户端"
          desc={`${total} 个目标 · 点击查看配置明细`}
          bare
          actions={
            <Button variant="ghost" size="sm" onClick={() => navigate("/targets")}>
              全部目标
            </Button>
          }
        >
          <div className="table-scroll matrix-wrap">
            <table className="table matrix">
              <thead>
                <tr>
                  <th>目标</th>
                  <th>状态</th>
                  <th>注入点</th>
                  <th>技能</th>
                  <th className="cell-tight" />
                </tr>
              </thead>
              <tbody>
                {targets.map((target) => {
                  const written = target.points.filter((point) => point.hasBlock).length;
                  return (
                    <tr key={target.id} className="is-clickable" onClick={() => navigate(`/targets/${target.id}`)}>
                      <td>
                        <span className="cell-target">
                          <span className="cell-glyph" aria-hidden="true">
                            {target.glyph}
                          </span>
                          <span className="cell-name">
                            <b>{target.name}</b>
                            <span>{target.vendor}</span>
                          </span>
                        </span>
                      </td>
                      <td>
                        <Badge tone={TARGET_STATE_TONE[target.state]} dot>
                          {TARGET_STATE_LABEL[target.state]}
                        </Badge>
                      </td>
                      <td>
                        <span className="mini-bar">
                          <span className="bar">
                            <span style={{ width: `${percent(written, target.points.length)}%` }} />
                          </span>
                          <span className="bar-label">
                            {written}/{target.points.length}
                          </span>
                        </span>
                      </td>
                      <td className="mono muted">
                        {target.skillsSynced > 0 ? `${target.skillsEnabled}/${target.skillsSynced}` : "—"}
                      </td>
                      <td className="cell-tight">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`打开 ${target.name} 详情`}
                          icon={<ChevronRight size={13} aria-hidden="true" />}
                          onClick={(event) => {
                            event.stopPropagation();
                            navigate(`/targets/${target.id}`);
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="overview-side">
          <Card
            title="守护与活动"
            desc="发现注入块漂移时自动修复，轮询在后台执行。"
            actions={<StatusDot state={watch.enabled ? "ok" : "idle"} />}
          >
            <div className="watch-row">
              <div className="stack">
                <span className="strong">{watch.enabled ? "守护已开启" : "守护已关闭"}</span>
                <span className="hint-text">
                  {watch.enabled ? `正在监视 ${watch.watching} 个目标，漂移会被自动修复。` : "关闭后注入块被外部改写不会被发现。"}
                </span>
              </div>
              <Toggle checked={watch.enabled} onChange={(value) => void toggleWatch(value)} label="守护开关" />
            </div>
            <hr className="divider" />
            <div className="row between">
              <span className="small dim">最近动作</span>
              <span className="small dim mono">{busy ?? "空闲"}</span>
            </div>
            <div className="event-list">
              {events.length === 0 ? (
                <p className="hint-text">暂无事件。执行一次安装或校验即可看到轨迹。</p>
              ) : (
                events.map((event, index) => (
                  <div className="event-item" key={`${event.ts}-${index}`}>
                    <StatusDot state={event.level === "error" ? "danger" : LOG_LEVEL_TONE[event.level] === "warn" ? "warn" : "info"} live={false} />
                    <span className="event-text">{event.text}</span>
                    <span className="event-time">{timeAgo(event.ts)}</span>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card title="快速上手" desc="三步走完一次完整注入。">
            <ol className="steps">
              <li>
                <span className="step-no">1</span>
                <div>
                  <b>选择目标并安装</b>
                  <p>在目标详情里选一个指令版本，点击安装写入注入块。</p>
                </div>
              </li>
              <li>
                <span className="step-no">2</span>
                <div>
                  <b>重启客户端</b>
                  <p>多数客户端只在启动时读取全局记忆，重启后注入块才会生效。</p>
                </div>
              </li>
              <li>
                <span className="step-no">3</span>
                <div>
                  <b>新会话里验证</b>
                  <p>新开一个会话，确认注入块被读取，再回到这里点校验。</p>
                </div>
              </li>
            </ol>
            <Button variant="ghost" size="sm" icon={<Activity size={12} aria-hidden="true" />} onClick={() => navigate("/tutorial")}>
              查看完整流程
            </Button>
          </Card>
        </div>
      </div>
      <ConfirmDialog
        open={installOpen}
        title={`配置 ${recommended?.name ?? "推荐目标"}`}
        body={`将使用「${recommendedPrompt?.name ?? ""}」写入 ${recommended?.name ?? ""} 的配置，完成后请重启客户端。`}
        confirmText="确认安装"
        onCancel={() => setInstallOpen(false)}
        onConfirm={() => void quickInstall()}
      />
    </div>
  );
}
