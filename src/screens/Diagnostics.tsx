import { useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileText, RefreshCw, XCircle } from "lucide-react";
import type { CheckLevel, DoctorCheck } from "../types";
import { useStore } from "../store/store";
import { formatDateTime, formatDuration } from "../lib/format";
import { CHECK_LEVEL_LABEL, CHECK_LEVEL_TONE } from "../lib/labels";
import Badge from "../components/Badge";
import Button from "../components/Button";
import Card from "../components/Card";
import CodeViewer from "../components/CodeViewer";
import EmptyState from "../components/EmptyState";
import Modal from "../components/Modal";

const ORDER: CheckLevel[] = ["error", "warn", "ok", "info"];

const LEVEL_ICON = {
  ok: CheckCircle2,
  warn: AlertTriangle,
  error: XCircle,
  info: FileText,
} as const;

export default function Diagnostics() {
  const store = useStore();
  const { doctor, busy, error, runDoctor, exportDoctor, copyText } = store;
  const [report, setReport] = useState<{ path: string; content: string } | null>(null);
  const [reportOpen, setReportOpen] = useState(false);

  const handleExport = async () => {
    const data = await exportDoctor();
    if (data) {
      setReport(data);
      setReportOpen(true);
    }
  };

  const grouped = ORDER.map((level) => ({
    level,
    items: (doctor?.checks ?? []).filter((check) => check.level === level),
  })).filter((group) => group.items.length > 0);

  const summary = doctor?.summary ?? { ok: 0, warn: 0, error: 0, info: 0 };

  return (
    <div className="page-stack">
      <div className="diag-summary">
        <div className="diag-stat is-ok">
          <CheckCircle2 size={15} aria-hidden="true" />
          <span className="diag-value">{summary.ok}</span>
          <span className="diag-label">通过</span>
        </div>
        <div className="diag-stat is-warn">
          <AlertTriangle size={15} aria-hidden="true" />
          <span className="diag-value">{summary.warn}</span>
          <span className="diag-label">注意</span>
        </div>
        <div className="diag-stat is-danger">
          <XCircle size={15} aria-hidden="true" />
          <span className="diag-value">{summary.error}</span>
          <span className="diag-label">异常</span>
        </div>
        <div className="diag-stat is-info">
          <FileText size={15} aria-hidden="true" />
          <span className="diag-value">{summary.info}</span>
          <span className="diag-label">信息</span>
        </div>
        <div className="diag-actions">
          <Button
            variant="primary"
            icon={<RefreshCw size={14} aria-hidden="true" className={busy === "重新诊断" ? "spin" : undefined} />}
            loading={busy === "重新诊断"}
            onClick={() => void runDoctor()}
          >
            重新诊断
          </Button>
          <Button variant="ghost" icon={<Download size={14} aria-hidden="true" />} onClick={() => void handleExport()}>
            导出报告
          </Button>
        </div>
      </div>

      {error && !doctor ? (
        <div className="banner banner-danger">
          <AlertTriangle size={14} aria-hidden="true" />
          <span>诊断数据加载失败：{error}</span>
        </div>
      ) : null}

      {!doctor ? (
        busy === "重新诊断" ? (
          <Card title="正在诊断">
            <div className="loading-block" aria-busy="true">
              <div className="skeleton loading-line" style={{ width: "40%" }} />
              <div className="skeleton" style={{ height: 90 }} />
              <div className="skeleton" style={{ height: 90 }} />
            </div>
          </Card>
        ) : (
          <EmptyState
            icon={<RefreshCw size={20} />}
            title="还没有诊断结果"
            desc="诊断会检查配置目录、JSON/TOML 语法、补丁可用性与守护状态。"
            action={
              <Button variant="primary" onClick={() => void runDoctor()}>
                开始诊断
              </Button>
            }
          />
        )
      ) : (
        <Card
          title="检查项"
          desc={`开始于 ${formatDateTime(doctor.startedAt)} · 耗时 ${formatDuration(doctor.durationMs)} · 共 ${doctor.checks.length} 项`}
          bare
        >
          <div className="diag-list">
            {grouped.map((group) => (
              <section className="diag-group" key={group.level}>
                <header className="diag-group-head">
                  <span className="section-label">{CHECK_LEVEL_LABEL[group.level]}</span>
                  <span className="diag-group-count">{group.items.length}</span>
                </header>
                {group.items.map((check: DoctorCheck) => {
                  const Icon = LEVEL_ICON[check.level];
                  return (
                    <div className={`check-row check-${check.level}`} key={check.id}>
                      <span className={`check-icon is-${check.level}`} aria-hidden="true">
                        <Icon size={14} />
                      </span>
                      <div className="check-main">
                        <div className="check-head">
                          <span className="check-title">{check.title}</span>
                          <Badge tone={CHECK_LEVEL_TONE[check.level]}>{CHECK_LEVEL_LABEL[check.level]}</Badge>
                          <span className="check-id mono">{check.id}</span>
                        </div>
                        <p className="check-detail">{check.detail}</p>
                        {check.hint ? <p className="check-hint">处理建议：{check.hint}</p> : null}
                      </div>
                    </div>
                  );
                })}
              </section>
            ))}
          </div>
        </Card>
      )}

      <Modal
        open={reportOpen}
        title="诊断报告已导出"
        desc={report?.path}
        width={720}
        onClose={() => setReportOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setReportOpen(false)}>
              关闭
            </Button>
            <Button variant="primary" onClick={() => void copyText(report?.content ?? "")}>
              复制内容
            </Button>
          </>
        }
      >
        <CodeViewer text={report?.content ?? ""} title="doctor-report.md" maxHeight={420} wrap />
      </Modal>
    </div>
  );
}
