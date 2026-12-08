import type { ComponentType } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { version as packageVersion } from "../../package.json";
import type { AppInfo } from "../types";
import { cx } from "../lib/format";
import logo from "../assets/goblin-icon.png";

export interface RailItem {
  path: string;
  label: string;
  icon: LucideIcon | ComponentType<{ size?: number; strokeWidth?: number }>;
  count?: number;
}

export interface RailSection {
  title: string;
  items: RailItem[];
}

export interface RailProps {
  items: RailSection[];
  section: string;
  onNav: (path: string) => void;
  collapsed: boolean;
  app: AppInfo | null;
  onToggleCollapse?: () => void;
}

export default function Rail({ items, section, onNav, collapsed, app, onToggleCollapse }: RailProps) {
  return (
    <nav className={cx("rail", collapsed && "is-collapsed")} aria-label="主导航">
      <div className="rail-brand">
        <img className="rail-logo" src={logo} alt="哥布林破甲徽标" width={36} height={36} />
        <div className="rail-brand-text">
          <span className="rail-name">哥布林破甲</span>
          <span className="rail-version">v{app?.version ?? packageVersion}</span>
        </div>
        {onToggleCollapse ? (
          <button
            type="button"
            className="rail-collapse"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
            title={collapsed ? "展开侧栏" : "收起侧栏"}
          >
            {collapsed ? <PanelLeftOpen size={15} aria-hidden="true" /> : <PanelLeftClose size={15} aria-hidden="true" />}
          </button>
        ) : null}
      </div>

      <div className="rail-nav">
        {items.map((group) => (
          <div className="rail-group" key={group.title}>
            <div className="rail-group-title">{group.title}</div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = section === item.path;
              return (
                <button
                  key={item.path}
                  type="button"
                  className={cx("rail-item", active && "is-active")}
                  aria-current={active ? "page" : undefined}
                  onClick={() => onNav(item.path)}
                  data-label={item.label}
                  title={collapsed ? item.label : undefined}
                >
                  <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span className="rail-item-label">{item.label}</span>
                  {typeof item.count === "number" ? <span className="rail-item-count">{item.count}</span> : null}
                  <span className="rail-tip" aria-hidden="true">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div className="rail-footer">
        <span className={cx("dot", app?.demo ? "dot-warn" : "dot-ok", "is-live")} aria-hidden="true" />
        <span className="rail-foot-text">
          <span className="rail-foot-title">{app?.demo ? "演示数据" : "本地内核就绪"}</span>
          <span className="rail-foot-sub">{app ? `${app.platform}/${app.arch}` : "—"}</span>
        </span>
      </div>
    </nav>
  );
}
