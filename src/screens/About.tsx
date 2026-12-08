import { BookOpen, Boxes, Cpu, Feather, FlaskConical, Layers, Package, ShieldCheck } from "lucide-react";
import { version as packageVersion } from "../../package.json";
import { useStore } from "../store/store";
import { formatDateTime } from "../lib/format";
import Badge from "../components/Badge";
import Card from "../components/Card";
import logo from "../assets/goblin-icon.png";

const LINEAGE = [
  { title: "标记系统", text: "注入块用成对标记包裹，重复安装只替换标记内的内容，卸载时只回收这一段。" },
  { title: "等长补丁引擎", text: "asar 内部按等长规则替换锚点，重算头部偏移与哈希，不改变文件长度即可生效。" },
  { title: "技能同步", text: "技能库按目标增量复制，启用状态决定下发集合，停用的技能留在本地。" },
  { title: "MCP 下发", text: "合并客户端的 mcpServers 节点，写入前生成 .bak，失败时原文件保持不变。" },
  { title: "漂移守护", text: "轮询回读注入点，发现被外部改写时自动修复，并在日志里留下事件。" },
  { title: "统一诊断", text: "路径可写性、JSON/TOML 语法、补丁可用性与守护状态一次体检，可导出报告。" },
];

const THANKS = [
  { name: "React", note: "界面框架，函数组件与 hooks" },
  { name: "Vite", note: "开发与打包" },
  { name: "TypeScript", note: "共享类型契约" },
  { name: "lucide-react", note: "线性图标" },
  { name: "Electron", note: "桌面壳层与 IPC 通道" },
];

export default function About() {
  const { app } = useStore();
  const version = app?.version ?? packageVersion;
  const info = [
    { label: "版本", value: version },
    { label: "代号", value: app?.codename ?? "Goblin Armor · Unified Kernel" },
    { label: "平台", value: `${app?.platform ?? "—"} / ${app?.arch ?? "—"}` },
    { label: "Electron", value: app?.electron ?? "—" },
    { label: "Node", value: app?.node ?? "—" },
    { label: "运行模式", value: app?.demo ? "浏览器演示数据" : "桌面端本机内核" },
  ];

  return (
    <div className="page-stack">
      <section className="about-hero">
        <img className="about-logo" src={logo} alt="哥布林破甲徽标" width={64} height={64} />
        <div className="about-copy">
          <div className="row wrap">
            <h1 className="about-title">哥布林破甲</h1>
            <Badge tone="ok">v{version}</Badge>
            {app?.demo ? <Badge tone="warn">演示数据</Badge> : <Badge tone="info">桌面端</Badge>}
          </div>
          <p className="about-codename">{app?.codename ?? "Goblin Armor · Unified Kernel"}</p>
          <p className="about-desc">
            一套面向桌面客户端的提示词注入与配置管理工具。九个客户端共用同一套注入内核，把提示词、技能、MCP 与 asar
            补丁集中到一处管理，并且保证每一次写入都可以校验、回滚。
          </p>
        </div>
      </section>

      <div className="about-grid">
        <Card title="产品信息" actions={<Badge tone={app?.packaged ? "ok" : "neutral"}>{app?.packaged ? "已打包" : "开发运行"}</Badge>}>
          <dl className="about-info">
            {info.map((item) => (
              <div key={item.label}>
                <dt>{item.label}</dt>
                <dd className="mono">{item.value}</dd>
              </div>
            ))}
            <div>
              <dt>当前时间</dt>
              <dd className="mono">{formatDateTime(Date.now())}</dd>
            </div>
          </dl>
        </Card>

        <Card title="技术沿革" desc="v0.2 把两套历史工具的内核合并成一份实现，保留各自的强项。">
          <ol className="lineage">
            {LINEAGE.map((item, index) => (
              <li key={item.title}>
                <span className="lineage-index">{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <b>{item.title}</b>
                  <p>{item.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <Card title="用途声明" className="about-statement">
          <div className="banner banner-info">
            <FlaskConical size={14} aria-hidden="true" />
            <span>
              本项目面向提示词工程与桌面客户端配置管理的技术研究：用于观察注入块如何被客户端读取、如何影响会话行为，以及如何安全地回滚。
            </span>
          </div>
          <ul className="about-points">
            <li>所有注入都会在本地留下痕迹，卸载可完整回收；补丁写入前保留 .bak。</li>
            <li>不包含任何远程下发通道，界面不会向外部服务发送数据。</li>
            <li>使用者需要在符合所在地法律与所在组织规范的环境中运行，并对使用结果负责。</li>
          </ul>
        </Card>

        <Card title="致谢" desc="以下是本界面直接依赖的开源项目。">
          <ul className="thanks">
            {THANKS.map((item) => (
              <li key={item.name}>
                <Package size={13} aria-hidden="true" />
                <b>{item.name}</b>
                <span>{item.note}</span>
              </li>
            ))}
          </ul>
          <hr className="divider" />
          <div className="about-tags">
            <span className="row-tight small dim">
              <ShieldCheck size={12} aria-hidden="true" /> 无远程服务
            </span>
            <span className="row-tight small dim">
              <Layers size={12} aria-hidden="true" /> 本地内核
            </span>
            <span className="row-tight small dim">
              <Boxes size={12} aria-hidden="true" /> 单仓共享类型
            </span>
            <span className="row-tight small dim">
              <Cpu size={12} aria-hidden="true" /> React 19
            </span>
            <span className="row-tight small dim">
              <BookOpen size={12} aria-hidden="true" /> 契约驱动
            </span>
            <span className="row-tight small dim">
              <Feather size={12} aria-hidden="true" /> 原生 CSS
            </span>
          </div>
        </Card>
      </div>
    </div>
  );
}
