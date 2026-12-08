import { useEffect, useRef, useState } from "react";
import {
  Crosshair,
  FileText,
  Info,
  LayoutDashboard,
  Plug,
  ScrollText,
  Settings as SettingsIcon,
  Sparkles,
  Stethoscope,
  Fingerprint,
  Wrench,
} from "lucide-react";
import type { TargetView } from "./types";
import { useStore } from "./store/store";
import { cx } from "./lib/format";
import { navigate, useRoute } from "./lib/router";
import type { RailSection } from "./components/Rail";
import Rail from "./components/Rail";
import TopBar from "./components/TopBar";
import type { TopBarPage } from "./components/TopBar";
import LogDock from "./components/LogDock";
import Toast from "./components/Toast";
import Button from "./components/Button";
import logo from "./assets/goblin-icon.png";
import Overview from "./screens/Overview";
import Targets from "./screens/Targets";
import TargetDetail from "./screens/TargetDetail";
import Prompts from "./screens/Prompts";
import Skills from "./screens/Skills";
import Mcp from "./screens/Mcp";
import Patches from "./screens/Patches";
import Diagnostics from "./screens/Diagnostics";
import Probe from "./screens/Probe";
import Logs from "./screens/Logs";
import SettingsScreen from "./screens/Settings";
import About from "./screens/About";
import Tutorial from "./screens/Tutorial";

const NAV: RailSection[] = [
  {
    title: "总览",
    items: [
      { path: "/overview", label: "概览", icon: LayoutDashboard },
      { path: "/diagnostics", label: "诊断", icon: Stethoscope },
      { path: "/probe", label: "送达探针", icon: Fingerprint },
    ],
  },
  {
    title: "注入",
    items: [
      { path: "/targets", label: "目标", icon: Crosshair },
      { path: "/prompts", label: "指令库", icon: FileText },
      { path: "/skills", label: "技能库", icon: Sparkles },
    ],
  },
  {
    title: "工具",
    items: [
      { path: "/mcp", label: "MCP", icon: Plug },
      { path: "/patches", label: "深度补丁", icon: Wrench },
    ],
  },
  {
    title: "系统",
    items: [
      { path: "/logs", label: "日志", icon: ScrollText },
      { path: "/settings", label: "设置", icon: SettingsIcon },
      { path: "/about", label: "关于", icon: Info },
    ],
  },
];

const PAGES: TopBarPage[] = [
  ...NAV.flatMap((group) => group.items.map((item) => ({ label: item.label, path: item.path, group: group.title }))),
  { label: "使用教程", path: "/tutorial", group: "系统" },
];

interface ScreenMeta {
  title: string;
  subtitle: string;
  group: string;
}

function metaFor(route: string, targets: TargetView[]): ScreenMeta {
  const [, page = "", param] = route.split("/");
  switch (page) {
    case "overview":
      return { title: "概览", subtitle: "统一注入内核的状态矩阵与最近动作", group: "总览" };
    case "diagnostics":
      return { title: "诊断", subtitle: "路径、语法、补丁与守护的完整体检", group: "总览" };
    case "probe":
      return { title: "送达探针", subtitle: "查看探针记录，验证客户端是否读取配置", group: "总览" };
    case "targets": {
      if (param) {
        const target = targets.find((item) => item.id === param);
        return {
          title: target?.name ?? "目标详情",
          subtitle: target ? `${target.vendor} · ${target.blurb}` : "未找到该目标",
          group: "注入",
        };
      }
      return { title: "目标", subtitle: "九个客户端共用一套注入内核", group: "注入" };
    }
    case "prompts":
      return { title: "指令库", subtitle: "版本化提示词，支持编辑、复制与导入", group: "注入" };
    case "skills":
      return { title: "技能库", subtitle: "按目标增量同步的随包与自定义技能", group: "注入" };
    case "mcp":
      return { title: "MCP", subtitle: "服务器定义与写入目标", group: "工具" };
    case "patches":
      return { title: "深度补丁", subtitle: "asar 等长替换，可应用可还原", group: "工具" };
    case "logs":
      return { title: "日志", subtitle: "运行轨迹、命令与错误", group: "系统" };
    case "settings":
      return { title: "设置", subtitle: "外观、守护、行为与路径", group: "系统" };
    case "about":
      return { title: "关于", subtitle: "产品信息与技术沿革", group: "系统" };
    case "tutorial":
      return { title: "使用教程", subtitle: "六步完成一次注入与回滚", group: "系统" };
    default:
      return { title: "概览", subtitle: "统一注入内核的状态矩阵与最近动作", group: "总览" };
  }
}

export default function App() {
  const store = useStore();
  const route = useRoute();
  const {
    ready,
    error,
    app,
    targets,
    prefs,
    watch,
    logs,
    logOpen,
    busy,
    status,
    toasts,
    dismissToast,
    setPrefs,
    setLogOpen,
    toggleWatch,
    refresh,
    clearLogs,
  } = store;

  const [collapsedManual, setCollapsedManual] = useState(false);
  const [viewport, setViewport] = useState<number>(() => (typeof window === "undefined" ? 1440 : window.innerWidth));
  const contentRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onResize = () => setViewport(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [route]);

  const collapsed = viewport < 1180 || collapsedManual;
  const meta = metaFor(route, targets);
  const [, page = "overview", param = ""] = route.split("/");

  let screen = <Overview />;
  switch (page) {
    case "overview":
      screen = <Overview />;
      break;
    case "targets":
      screen = param ? <TargetDetail key={param} id={param} /> : <Targets />;
      break;
    case "prompts":
      screen = <Prompts />;
      break;
    case "skills":
      screen = <Skills />;
      break;
    case "mcp":
      screen = <Mcp />;
      break;
    case "patches":
      screen = <Patches />;
      break;
    case "diagnostics":
      screen = <Diagnostics />;
      break;
    case "probe":
      screen = <Probe />;
      break;
    case "logs":
      screen = <Logs />;
      break;
    case "settings":
      screen = <SettingsScreen />;
      break;
    case "about":
      screen = <About />;
      break;
    case "tutorial":
      screen = <Tutorial />;
      break;
    default:
      screen = (
        <div className="card boot-error">
          <h2 className="card-title">页面不存在</h2>
          <p className="card-desc">
            没有匹配的路由 <span className="mono">{route}</span>，回到概览继续。
          </p>
          <Button variant="primary" onClick={() => navigate("/overview")} icon={<LayoutDashboard size={14} aria-hidden="true" />}>
            回到概览
          </Button>
        </div>
      );
  }

  if (!ready) {
    return (
      <div className="boot">
        <div className="boot-brand">
          <img className="rail-logo" src={logo} alt="哥布林破甲徽标" width={36} height={36} />
          <div className="stack" style={{ gap: 0 }}>
            <span className="boot-title">哥布林破甲</span>
            <span className="boot-sub">正在加载注入内核状态</span>
          </div>
        </div>
        <div className="boot-body">
          <div className="skeleton" style={{ height: 120, borderRadius: 16 }} />
          <div className="boot-grid">
            <div className="skeleton" style={{ height: 88, borderRadius: 16 }} />
            <div className="skeleton" style={{ height: 88, borderRadius: 16 }} />
            <div className="skeleton" style={{ height: 88, borderRadius: 16 }} />
            <div className="skeleton" style={{ height: 88, borderRadius: 16 }} />
          </div>
          <div className="skeleton" style={{ height: 260, borderRadius: 16 }} />
        </div>
      </div>
    );
  }

  if (error && !app) {
    return (
      <div className="boot">
        <div className="boot-brand">
          <img className="rail-logo" src={logo} alt="哥布林破甲徽标" width={36} height={36} />
          <div className="stack" style={{ gap: 0 }}>
            <span className="boot-title">哥布林破甲</span>
            <span className="boot-sub">无法读取内核状态</span>
          </div>
        </div>
        <div className="boot-error card">
          <h2 className="card-title">加载失败</h2>
          <p className="card-desc">{error}</p>
          <Button variant="primary" loading={busy === "重新加载"} onClick={() => void refresh()}>
            重新加载
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={cx("app", collapsed && "is-collapsed", logOpen && "is-logopen")}>
      <Rail
        items={NAV}
        section={page === "targets" ? "/targets" : `/${page}`}
        onNav={(path) => navigate(path)}
        collapsed={collapsed}
        app={app}
        onToggleCollapse={viewport >= 1180 ? () => setCollapsedManual((value) => !value) : undefined}
      />

      <div className="app-main">
        <TopBar
          title={meta.title}
          subtitle={meta.subtitle}
          breadcrumb={meta.group}
          watch={watch}
          onToggleWatch={(value) => void toggleWatch(value)}
          theme={prefs.theme}
          onTheme={(mode) => void setPrefs({ theme: mode })}
          onToggleLog={() => setLogOpen(!logOpen)}
          logCount={logs.length}
          status={status}
          pages={PAGES}
          targets={targets}
          onNavigate={(path) => navigate(path)}
        />

        <main className="content" ref={contentRef} id="main">
          <div className="content-inner">
            {error ? (
              <div className="refresh-error" role="alert">
                <span>状态刷新失败，当前显示上次成功的数据：{error}</span>
                <Button size="sm" onClick={() => void refresh()}>重试</Button>
              </div>
            ) : null}
            {screen}
          </div>
        </main>
      </div>

      <LogDock
        open={logOpen}
        entries={logs}
        onClose={() => setLogOpen(false)}
        onClear={() => void clearLogs()}
        status={status}
        onExpand={() => {
          setLogOpen(false);
          navigate("/logs");
        }}
      />

      <div className="toast-stack" aria-live="polite">
        {toasts.map((item) => (
          <Toast key={item.id} tone={item.tone} text={item.text} onClose={() => dismissToast(item.id)} />
        ))}
      </div>
    </div>
  );
}
