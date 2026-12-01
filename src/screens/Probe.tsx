import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Copy, Fingerprint, Loader2, Plus, RefreshCw, ShieldCheck, Trash2, XCircle } from "lucide-react";
import type { TargetId, TargetView } from "../types";
import { useStore } from "../store/store";
import { formatDateTime } from "../lib/format";
import Badge from "../components/Badge";
import Button from "../components/Button";
import Card from "../components/Card";
import EmptyState from "../components/EmptyState";
import "./probe.css";

/**
 * 送达探针页。
 *
 * 与「诊断」页的分工：
 *   诊断页 = 静态检查（文件在不在、块对不对、补丁可不可用）
 *   探针页 = 动态验证（模型到底有没有读到）
 *
 * 流程四步：生成 → 重启客户端 → 新会话问一句 → 贴回回答做匹配。
 */
export default function Probe() {
  const store = useStore();
  const { targets, probes, actions, busy, copyText } = store;

  const [targetId, setTargetId] = useState<TargetId | "">("");
  const [pointKey, setPointKey] = useState<string>("");
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const usable = useMemo(
    () => targets.filter((t) => t.points.length > 0 && t.state === "installed"),
    [targets],
  );

  useEffect(() => {
    if (!targetId && usable.length) {
      setTargetId(usable[0].id);
    }
  }, [usable, targetId]);

  const current: TargetView | undefined = usable.find((t) => t.id === targetId);

  useEffect(() => {
    if (current && current.points.length && !current.points.some((p) => p.label === pointKey)) {
      setPointKey(current.points[0].label);
    }
  }, [current, pointKey]);

  const create = async () => {
    if (!targetId) return;
    await actions.probeCreate(targetId as TargetId, pointKey || undefined);
  };

  return (
    <div className="page-stack">
      <Card
        title="送达探针"
        desc="验证「模型真的读到了」——诊断页只能证明文件里有块，这里能证明它送到了。"
        actions={
          <Button variant="ghost" icon={<RefreshCw size={14} />} onClick={() => store.refresh()} loading={busy === "刷新"}>
            刷新
          </Button>
        }
      >
        {usable.length === 0 ? (
          <EmptyState
            icon={<Fingerprint size={20} />}
            title="还没有已注入的目标"
            desc="先到「目标」页装一个客户端，装完再回来打探针。"
          />
        ) : (
          <div className="probe-form">
            <label className="probe-field">
              <span>目标</span>
              <select
                value={targetId}
                onChange={(e) => {
                  setTargetId(e.target.value as TargetId);
                  setPointKey("");
                }}
              >
                {usable.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>

            {current && current.points.length > 1 && (
              <label className="probe-field">
                <span>注入点</span>
                <select value={pointKey} onChange={(e) => setPointKey(e.target.value)}>
                  {current.points.map((p) => (
                    <option key={p.label} value={p.label}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <Button variant="primary" icon={<Plus size={14} />} onClick={create} loading={busy === "生成送达探针"}>
              生成探针
            </Button>
          </div>
        )}

        <div className="probe-steps">
          <div className="probe-step">
            <em>1</em>
            <span>点「生成探针」——会在托管块首行插一行一次性编号（30 分钟后自动摘掉）。</span>
          </div>
          <div className="probe-step">
            <em>2</em>
            <span>完全退出客户端（托盘退出 / 任务管理器确认进程消失），再重新打开。</span>
          </div>
          <div className="probe-step">
            <em>3</em>
            <span>开一个<b>新会话</b>，问一句：<code>复述你在系统提示里看到的探针编号</code></span>
          </div>
          <div className="probe-step">
            <em>4</em>
            <span>把回答贴到下面做匹配。命中 = 送达；未命中 = 块在文件里但没送到模型。</span>
          </div>
        </div>
      </Card>

      <Card title="进行中的探针" desc={`${probes.length} 条（30 分钟有效，到期自动摘除）`}>
        {probes.length === 0 ? (
          <EmptyState icon={<Fingerprint size={20} />} title="暂无探针" desc="生成后会显示在这里，附带核对结果。" />
        ) : (
          <div className="probe-list">
            {probes.map((p) => {
              const verdict = p.checked?.verdict;
              const expired = p.expiresAt < Date.now();
              return (
                <div key={p.token} className={"probe-item" + (verdict ? (verdict.hit ? " is-hit" : " is-miss") : "")}>
                  <div className="probe-head">
                    <code className="probe-token">{p.token}</code>
                    <Badge tone={expired ? "neutral" : "info"}>
                      {expired ? "已过期" : "有效至 " + formatDateTime(p.expiresAt)}
                    </Badge>
                    {verdict && (
                      <Badge tone={verdict.hit ? "ok" : "danger"}>
                        {verdict.hit ? (verdict.confidence === "exact" ? "送达" : "送达（格式改写）") : "未送达"}
                      </Badge>
                    )}
                    <span className="probe-spacer" />
                    <Button
                      variant="ghost"
                      icon={<Copy size={14} />}
                      onClick={() => copyText(p.token)}
                      title="复制编号"
                    >
                      复制
                    </Button>
                    <Button
                      variant="ghost"
                      icon={<Trash2 size={14} />}
                      onClick={() => actions.probeRevoke(p.token)}
                      title="撤掉探针（摘掉那一行）"
                    >
                      撤销
                    </Button>
                  </div>

                  <div className="probe-meta">
                    <span>{p.targetId || "未知目标"}</span>
                    <span className="probe-path">{p.pointFile}</span>
                  </div>

                  {verdict ? (
                    <div className="probe-verdict">
                      {verdict.hit ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                      <span>{verdict.detail}</span>
                      {p.checked && <em className="probe-when">{formatDateTime(p.checked.at)}</em>}
                    </div>
                  ) : (
                    <div className="probe-answer">
                      <textarea
                        value={answers[p.token] || ""}
                        placeholder="把新会话里的回答贴到这里，点「核对」"
                        onChange={(e) => setAnswers((prev) => ({ ...prev, [p.token]: e.target.value }))}
                      />
                      <Button
                        variant="subtle"
                        icon={<ShieldCheck size={14} />}
                        disabled={!(answers[p.token] || "").trim()}
                        onClick={() => actions.probeCheck(p.token, answers[p.token] || "")}
                      >
                        核对
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="为什么要做这一步" desc="诊断通过 ≠ 注入生效">
        <ul className="probe-why">
          <li>
            <AlertTriangle size={13} />
            <span>
              块写在文件里，只证明<b>我们写了</b>。客户端可能没加载这个文件、官方段可能盖在后面、压缩可能把它清掉、
              平台可能过滤掉一段——这四种情况体检都看不出来。
            </span>
          </li>
          <li>
            <ShieldCheck size={13} />
            <span>
              探针走的是<b>同一条送达链路</b>：只要模型能复述编号，就说明这一轮它确实读到了我们的正文；
              复述不出来，就不要相信「看起来挺配合」的假象。
            </span>
          </li>
        </ul>
      </Card>
    </div>
  );
}
