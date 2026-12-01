import { useState } from "react";
import { Copy, FolderOpen, Monitor, Moon, RotateCcw, Sun, Trash2 } from "lucide-react";
import type { Prefs } from "../types";
import { ACCENT_OPTIONS, DEFAULT_PREFS, useStore } from "../store/store";
import { cx, shortPath } from "../lib/format";
import Badge from "../components/Badge";
import Button from "../components/Button";
import Card from "../components/Card";
import ConfirmDialog from "../components/ConfirmDialog";
import Toggle from "../components/Toggle";

const THEMES: Array<{ value: Prefs["theme"]; label: string; icon: typeof Sun }> = [
  { value: "dark", label: "深色", icon: Moon },
  { value: "light", label: "浅色", icon: Sun },
  { value: "system", label: "跟随系统", icon: Monitor },
];

const DENSITIES: Array<{ value: Prefs["density"]; label: string }> = [
  { value: "cozy", label: "舒适" },
  { value: "compact", label: "紧凑" },
];

const BACKUPS = [1, 3, 5, 10];

export default function Settings() {
  const store = useStore();
  const { prefs, app, setPrefs, clearLogs, copyText, revealPath } = store;
  const [resetOpen, setResetOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);

  const paths = [
    { label: "用户目录", value: app?.home ?? "—" },
    { label: "数据目录", value: app?.userData ?? "—" },
    { label: "资源目录", value: app?.resources ?? "—" },
  ];

  const resetAll = async () => {
    setResetOpen(false);
    await setPrefs(DEFAULT_PREFS);
    await clearLogs();
  };

  return (
    <div className="page-stack">
      <div className="settings-grid">
        <Card className="settings-span" title="外观" desc="主题与强调色会立即生效，不需要重启。">
          <div className="setting-row">
            <div className="setting-copy">
              <span className="setting-title">主题</span>
              <span className="hint-text">深色为默认；跟随系统会读取操作系统的外观设置。</span>
            </div>
            <div className="segmented" role="group" aria-label="主题">
              {THEMES.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.value}
                    type="button"
                    className={cx("seg", prefs.theme === item.value && "is-active")}
                    aria-pressed={prefs.theme === item.value}
                    onClick={() => void setPrefs({ theme: item.value })}
                  >
                    <Icon size={13} aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <hr className="divider" />

          <div className="setting-row">
            <div className="setting-copy">
              <span className="setting-title">强调色</span>
              <span className="hint-text">用于主按钮、状态点与选中态；默认苔绿。</span>
            </div>
            <div className="swatches" role="group" aria-label="强调色">
              {ACCENT_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={cx("swatch", prefs.accent === option.value && "is-active")}
                  style={{ background: option.value }}
                  aria-label={option.label}
                  aria-pressed={prefs.accent === option.value}
                  title={option.label}
                  onClick={() => void setPrefs({ accent: option.value })}
                />
              ))}
            </div>
          </div>

          <hr className="divider" />

          <div className="setting-row">
            <div className="setting-copy">
              <span className="setting-title">密度</span>
              <span className="hint-text">紧凑模式会压缩表格行高与卡片内边距。</span>
            </div>
            <div className="segmented" role="group" aria-label="密度">
              {DENSITIES.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={cx("seg", prefs.density === item.value && "is-active")}
                  aria-pressed={prefs.density === item.value}
                  onClick={() => void setPrefs({ density: item.value })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </Card>

        <Card title="守护" desc="守护进程会定期回读注入点，发现漂移时自动重写。">
          <div className="setting-row">
            <div className="setting-copy">
              <span className="setting-title">自动修复漂移</span>
              <span className="hint-text">关闭后只在手动校验时发现问题。</span>
            </div>
            <Toggle checked={prefs.autoHeal} onChange={(value) => void setPrefs({ autoHeal: value })} label="自动修复漂移" />
          </div>
          <hr className="divider" />
          <div className="setting-row">
            <div className="setting-copy">
              <span className="setting-title">备份保留数</span>
              <span className="hint-text">写入前会生成 .bak，超出数量后按时间清理最旧的。</span>
            </div>
            <select
              className="select backup-select"
              value={prefs.keepBackups}
              onChange={(event) => void setPrefs({ keepBackups: Number(event.target.value) })}
              aria-label="备份保留数"
            >
              {BACKUPS.map((count) => (
                <option value={count} key={count}>
                  {count} 份
                </option>
              ))}
            </select>
          </div>
        </Card>

        <Card title="行为" desc="这些偏好只影响桌面端，不会写入客户端配置。">
          <div className="setting-row">
            <div className="setting-copy">
              <span className="setting-title">关闭窗口时最小化到托盘</span>
              <span className="hint-text">保持守护进程运行，从托盘可以随时唤回。</span>
            </div>
            <Toggle checked={prefs.minimizeToTray} onChange={(value) => void setPrefs({ minimizeToTray: value })} label="关闭窗口时最小化到托盘" />
          </div>
          <hr className="divider" />
          <div className="setting-row">
            <div className="setting-copy">
              <span className="setting-title">卸载前二次确认</span>
              <span className="hint-text">卸载会回收注入块与技能副本，建议保留确认。</span>
            </div>
            <Toggle checked={prefs.confirmUninstall} onChange={(value) => void setPrefs({ confirmUninstall: value })} label="卸载前二次确认" />
          </div>
        </Card>

        <Card
          className="settings-span"
          title="路径信息"
          desc="所有注入都与这些目录相关；点击路径可以复制，右侧按钮在系统文件管理器中打开。"
          actions={<Badge tone={app?.demo ? "warn" : "ok"}>{app?.demo ? "演示环境" : "本机环境"}</Badge>}
        >
          <div className="path-rows">
            {paths.map((item) => (
              <div className="path-row" key={item.label}>
                <span className="path-row-label">{item.label}</span>
                <span className="path-row-value mono" title={item.value}>
                  {shortPath(item.value, 64)}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Copy size={12} aria-hidden="true" />}
                  onClick={() => void copyText(item.value)}
                  aria-label={`复制${item.label}`}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<FolderOpen size={12} aria-hidden="true" />}
                  onClick={() => void revealPath(item.value)}
                  aria-label={`打开${item.label}`}
                />
              </div>
            ))}
          </div>
        </Card>

        <Card className="settings-span settings-danger" title="重置" desc="恢复默认外观与行为偏好，并清空界面内的日志缓存。">
          <div className="row wrap">
            <Button variant="ghost" icon={<RotateCcw size={14} aria-hidden="true" />} onClick={() => setResetOpen(true)}>
              恢复默认设置
            </Button>
            <Button variant="danger" icon={<Trash2 size={14} aria-hidden="true" />} onClick={() => setClearOpen(true)}>
              清空日志
            </Button>
            <span className="hint-text">重置不会删除已写入客户端的注入块。</span>
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={resetOpen}
        title="恢复默认设置"
        body="主题、强调色、密度、守护与行为偏好都会回到默认值，已写入客户端的注入块不受影响。"
        confirmText="恢复默认"
        onCancel={() => setResetOpen(false)}
        onConfirm={() => void resetAll()}
      />

      <ConfirmDialog
        open={clearOpen}
        danger
        title="清空日志"
        body="界面内的日志缓存会被清空，磁盘上的历史日志是否需要保留由主进程决定。"
        confirmText="清空"
        onCancel={() => setClearOpen(false)}
        onConfirm={() => {
          setClearOpen(false);
          void clearLogs();
        }}
      />
    </div>
  );
}
