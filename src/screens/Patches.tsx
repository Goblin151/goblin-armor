import { AlertTriangle, CheckCircle2, Copy, RotateCcw, ShieldCheck, Wrench } from "lucide-react";
import { useStore } from "../store/store";
import { cx, shortPath, sum } from "../lib/format";
import { PATCH_STATE_LABEL, PATCH_STATE_TONE } from "../lib/labels";
import Badge from "../components/Badge";
import Button from "../components/Button";
import Card from "../components/Card";
import EmptyState from "../components/EmptyState";

export default function Patches() {
  const store = useStore();
  const { patches, busy, run, actions, patchPreview, copyText } = store;

  const applied = patches.filter((patch) => patch.state === "applied").length;
  const pending = patches.filter((patch) => patch.state === "pending").length;
  const missing = patches.filter((patch) => patch.state === "missing").length;
  const anchors = sum(patches.map((patch) => patch.anchors.length));

  return (
    <div className="page-stack">
      <div className="patch-summary">
        <div className="metric-chip">
          <span className="metric-label">补丁总数</span>
          <span className="metric-value">{patches.length}</span>
        </div>
        <div className="metric-chip">
          <span className="metric-label">已应用</span>
          <span className="metric-value">{applied}</span>
        </div>
        <div className="metric-chip">
          <span className="metric-label">待应用</span>
          <span className="metric-value">{pending}</span>
        </div>
        <div className="metric-chip">
          <span className="metric-label">目标缺失</span>
          <span className="metric-value">{missing}</span>
        </div>
        <div className="metric-chip">
          <span className="metric-label">锚点</span>
          <span className="metric-value">{anchors}</span>
        </div>
      </div>

      {patches.length === 0 ? (
        <EmptyState
          icon={<Wrench size={20} />}
          title="没有可用的补丁"
          desc="补丁清单来自主进程的 asar 探测结果，当前环境没有检测到可补丁的客户端。"
        />
      ) : (
        <div className="patch-list">
          {patches.map((patch) => (
            <Card
              key={patch.id}
              className="patch-card"
              tone={patch.state === "applied" ? "accent" : patch.state === "missing" ? "danger" : "default"}
              title={
                <span className="row wrap">
                  {patch.label}
                  <Badge tone={PATCH_STATE_TONE[patch.state]} dot>
                    {PATCH_STATE_LABEL[patch.state]}
                  </Badge>
                  <Badge>{patch.client}</Badge>
                  {patch.backup ? <Badge tone="info">已备份</Badge> : null}
                  {patch.custom ? <Badge tone="warn">自定义</Badge> : null}
                </span>
              }
              desc={patch.detail}
              actions={
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<ShieldCheck size={12} aria-hidden="true" />}
                    loading={busy === "预览补丁"}
                    onClick={() => void patchPreview(patch.id)}
                  >
                    预览计数
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<RotateCcw size={12} aria-hidden="true" />}
                    loading={busy === "还原补丁"}
                    disabled={patch.state !== "applied"}
                    onClick={() => void run("还原补丁", () => actions.patchRevert(patch.id))}
                  >
                    还原补丁
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<Wrench size={12} aria-hidden="true" />}
                    loading={busy === "应用补丁"}
                    disabled={patch.state === "applied" || patch.state === "missing"}
                    onClick={() => void run("应用补丁", () => actions.patchApply(patch.id))}
                  >
                    应用补丁
                  </Button>
                </>
              }
            >
              <div className="patch-body">
                <div className="patch-file">
                  <span className="patch-file-label">文件</span>
                  {patch.file ? (
                    <button type="button" className="path-line" title={patch.file} onClick={() => void copyText(patch.file ?? "")}>
                      <span className="mono">{shortPath(patch.file, 62)}</span>
                      <Copy size={12} aria-hidden="true" />
                    </button>
                  ) : (
                    <span className="path-line is-empty">未检测到文件</span>
                  )}
                  <span className="patch-stats mono">
                    锚点 {patch.fromTotal} 命中 · 等长替换 {patch.toTotal} 处
                  </span>
                </div>

                {patch.running ? (
                  <div className="banner banner-warn">
                    <AlertTriangle size={14} aria-hidden="true" />
                    <span>客户端进程正在运行，写入会被系统占用阻挡。请先完全退出该客户端再应用补丁。</span>
                  </div>
                ) : null}

                {patch.error ? (
                  <div className="banner banner-danger">
                    <AlertTriangle size={14} aria-hidden="true" />
                    <span>{patch.error}</span>
                  </div>
                ) : null}

                <div className="table-scroll">
                  <table className="table anchor-table">
                    <thead>
                      <tr>
                        <th>锚点 from</th>
                        <th>锚点 to</th>
                        <th className="cell-tight">命中</th>
                        <th className="cell-tight">等长</th>
                        <th className="cell-tight">长度</th>
                      </tr>
                    </thead>
                    <tbody>
                      {patch.anchors.map((anchor, index) => (
                        <tr key={`${anchor.from}-${index}`}>
                          <td className="mono anchor-cell">{anchor.from}</td>
                          <td className="mono anchor-cell">{anchor.to}</td>
                          <td className={cx("cell-tight mono", anchor.hits > 0 ? "cell-strong" : "dim")}>{anchor.hits}</td>
                          <td className="cell-tight">
                            {anchor.padOk ? (
                              <span className="row-tight small" style={{ color: "var(--ok)" }}>
                                <CheckCircle2 size={12} aria-hidden="true" />
                                可补位
                              </span>
                            ) : (
                              <span className="row-tight small" style={{ color: "var(--warn)" }}>
                                <AlertTriangle size={12} aria-hidden="true" />
                                超长
                              </span>
                            )}
                          </td>
                          <td className="cell-tight mono dim">
                            {anchor.fromLen} → {anchor.toLen}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card title="等长引擎说明" desc="深度补丁不改变文件长度，因此不会破坏 asar 头部记录的偏移与哈希。">
        <div className="engine-grid">
          <div className="engine-step">
            <span className="step-no">1</span>
            <div>
              <b>定位锚点</b>
              <p>在解包后的文件里按字符串精确匹配 from 锚点，记录命中次数与偏移。</p>
            </div>
          </div>
          <div className="engine-step">
            <span className="step-no">2</span>
            <div>
              <b>等长替换</b>
              <p>to 比 from 短时用空格补齐到相同长度；to 比 from 长时拒绝修改并报错。</p>
            </div>
          </div>
          <div className="engine-step">
            <span className="step-no">3</span>
            <div>
              <b>重算头部</b>
              <p>asar 头部记录每个文件的偏移与完整性哈希，替换后按原长度重算并原子写回。</p>
            </div>
          </div>
          <div className="engine-step">
            <span className="step-no">4</span>
            <div>
              <b>保留备份</b>
              <p>写入前保存 .bak 副本，还原补丁时直接覆盖回原始文件。</p>
            </div>
          </div>
        </div>
        <p className="hint-text engine-note">
          只有全部锚点都满足等长约束时补丁才会落盘；出现「超长」的锚点会被直接拒绝，原文件保持不动。
        </p>
      </Card>
    </div>
  );
}
