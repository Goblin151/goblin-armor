# 哥布林破甲 v0.2 · 渲染层实现契约

> 本文件是前端（src/）的唯一实现依据。类型以 `src/types.ts` 为准，后端入口只有 `src/api.ts`。
> 违反契约的写法（直接 require electron、写死中文状态、在组件里造 mock）一律视为缺陷。

## 0. 产品定位

哥布林破甲 v0.2 是把「哥布林破甲」与「ZERO-X 破甲」两套工具合并后的统一桌面端：

- 目标统一：9 个客户端共用一套注入内核（提示词注入 / 技能同步 / MCP 下发 / asar 深度补丁）。
- 前端重构：单文件巨石组件拆成「路由 + 页面 + 组件 + 设计系统」四层，状态集中在 store。
- 内容净化：**不得出现任何对外导流或售卖类内容**（联系方式、外部跳转、邀请链接、版本授权）。只保留学术/工程相关内容（用法、原理、诊断、声明）。
- 图标沿用原哥布林图标（`src/assets/goblin-icon.png`，向日葵徽记）。

## 1. 技术约束

| 项 | 规定 |
|---|---|
| 框架 | React 19 + TypeScript（strict），Vite 构建，无 UI 框架、无 CSS-in-JS、无 tailwind |
| 图标 | lucide-react（线性图标；产品徽标用 PNG） |
| 样式 | 原生 CSS：`src/styles/tokens.css`（变量）+ `base.css`（重置/排版）+ `components.css`（组件类）+ 每个页面一个 `screens/<name>.css`，全部由 `src/styles/index.css` 汇总 |
| 路由 | 无第三方路由库，hash 路由（`#/overview`），支持前进后退 |
| 字体 | 本地 woff2：`@font-face` 指向 `../assets/fonts/{inter,geist,noto-sans-sc}.woff2`；中文优先 Noto Sans SC，等宽用 Geist |
| 硬性 | 禁止引入新的运行时依赖（不要装 antd/mui/framer-motion/axios 等） |

## 2. 设计语言

关键词：**苔绿 + 琥珀、装甲质感、克制的拟物、工程仪器感**。不要霓虹赛博朋克，不要大面积渐变。

### 2.1 颜色（tokens.css，深色为默认）

```css
:root[data-theme="dark"] {
  --bg-0: #0b1210;   /* 窗口底色 */
  --bg-1: #101a17;   /* 侧栏 / 顶栏 */
  --bg-2: #14211c;   /* 卡片 */
  --bg-3: #1a2a24;   /* 悬浮 / 输入框 */
  --line:  #24362e;   /* 分隔线 */
  --line-strong: #2f463b;
  --text-0: #e9f5ee;  /* 主文本 */
  --text-1: #b9cfc3;  /* 次级 */
  --text-2: #7f9a8d;  /* 弱化 */
  --accent: var(--user-accent, #3ddc84);  /* 苔绿 */
  --accent-ink: #062316;                  /* 强调色上的文字 */
  --amber: #f2c14e;   /* 向日葵琥珀，用于警告/高亮 */
  --danger: #ff6f6f;
  --info: #63b3ed;
  --ok: #3ddc84;
  --warn: #f2c14e;
  --shadow-1: 0 1px 0 rgba(255,255,255,.03) inset, 0 12px 30px rgba(0,0,0,.35);
  --glow: 0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent), 0 0 24px color-mix(in srgb, var(--accent) 18%, transparent);
}
:root[data-theme="light"] {
  --bg-0: #f4f7f4; --bg-1: #ffffff; --bg-2: #ffffff; --bg-3: #eef3ef;
  --line: #dfe8e2; --line-strong: #c9d8cf;
  --text-0: #14201b; --text-1: #3d534a; --text-2: #6d8478;
  --accent: var(--user-accent, #1f9d5c); --accent-ink: #ffffff;
  --amber: #b07d10; --danger: #c62d2d; --info: #1f6fb2; --ok: #1f9d5c; --warn: #b07d10;
  --shadow-1: 0 1px 2px rgba(16,32,24,.06), 0 10px 24px rgba(16,32,24,.08);
}
```

主题切换：`document.documentElement.dataset.theme = prefs.theme === 'system' ? matchMedia : prefs.theme`；强调色写 `--user-accent`。
状态色映射：installed/ok→--ok，partial/warn→--warn，clean→--text-2，missing/error→--danger，info→--info。

### 2.2 排版 / 尺度

- 字号阶：11 / 12 / 13 / 14 / 16 / 20 / 26 / 34（`--fs-*`）；正文 14，表格 13，标签 11 且 letter-spacing .08em 大写。
- 行高：正文 1.6，标题 1.25。
- 间距：4 的倍数（4/8/12/16/20/24/32/40），卡片内边距 20，页面留白 28。
- 圆角：卡片 16，控件 10，徽标 999。
- 边框：1px `--line`；卡片悬停升到 `--line-strong`。
- 动效：`160ms cubic-bezier(.2,.8,.2,1)`，仅 transform/opacity/color；`prefers-reduced-motion` 下禁用。

### 2.3 布局

```
┌────────────┬───────────────────────────────────────────────┐
│ rail 236px │ topbar 56px（面包屑 · 全局搜索 ⌘K · 状态胶囊）  │
│  logo      ├───────────────────────────────────────────────┤
│  分组导航   │ content（max 1180，居中，padding 28）          │
│  ...       │                                               │
│  footer    │                                               │
└────────────┴───────────────────────────────────────────────┘
              日志抽屉：从底部升起，默认收起，高度 40vh
```

- 窗口最小 1020×660；<1180 时侧栏收成 64px 图标栏（hover 出 tooltip）；<900 时内容单列。
- 侧栏分组：**总览**（概览 / 诊断）、**注入**（目标 / 指令库 / 技能库）、**工具**（MCP / 深度补丁）、**系统**（日志 / 设置 / 关于）。
- 顶栏右侧固定：守护状态点（watch enabled）、日志抽屉按钮、主题切换。

## 3. 组件清单（src/components/）

每个组件一个文件，默认导出，具名 props 接口写在同文件。

| 组件 | Props 要点 | 说明 |
|---|---|---|
| `Rail` | `items, section, onNav, collapsed, app` | 侧栏，含产品徽标 + 版本 + 折叠按钮 |
| `TopBar` | `title, subtitle, watch, onToggleLog, theme, onTheme` | 面包屑、⌘K 提示、状态胶囊 |
| `Card` | `title, desc, actions, tone, children` | 基础容器，支持 `bare` |
| `StatTile` | `label, value, unit, tone, hint, icon` | 概览指标 |
| `Badge` | `tone: ok|warn|danger|info|neutral, children, dot` | 状态标签 |
| `Button` | `variant: primary|ghost|subtle|danger, size, icon, loading, disabled` | |
| `Toggle` | `checked, onChange, disabled, label` | 无障碍 switch |
| `SearchInput` | `value, onChange, placeholder, shortcut` | |
| `Tabs` | `items, value, onChange` | 下划线样式 |
| `Modal` | `open, title, desc, footer, onClose, width` | 焦点捕获 + Esc 关闭 |
| `Toast` | 由 store 驱动，`tone, text` | 右下角，3.5s 自动消失 |
| `EmptyState` | `icon, title, desc, action` | |
| `StatusDot` | `state` | 呼吸灯 |
| `CodeViewer` | `text, language, wrap, maxHeight, lineNumbers` | 只读，行号 + 复制 |
| `CodeEditor` | `value, onChange, rows, monospace` | 受控 textarea，带行号列与脏标记 |
| `LogDock` | `open, entries, onClose, onClear, status` | 底部抽屉，自动滚底，等级着色 |
| `TargetCard` | `target, onOpen, onInstall, onVerify` | 目标卡片（状态、注入点数、快捷操作） |
| `PointTable` | `points, onReveal` | 注入点表格 |
| `PromptPicker` | `prompts, value, onChange, targetId` | 版本选择，显示推荐标记与字数 |
| `ConfirmDialog` | `open, title, body, danger, onConfirm, onCancel` | 卸载等破坏性操作用 |

## 4. 页面（src/screens/）

所有页面都从 `useStore()` 取数据；异步动作统一 `await store.run(...)`。
页面不得自己 `fetch`、不得自己拼 log。

| 路由 | 文件 | 必须包含 |
|---|---|---|
| `#/overview` | `Overview.tsx` | Hero（徽标 + 版本 + 一句话定位 + 「一键注入推荐目标」「全部校验」）；4 个 StatTile（已注入 / 注入点覆盖 / 技能数 / 补丁可用）；目标状态矩阵（9 行紧凑表，点击跳详情）；守护与最近事件；快速上手三步卡 |
| `#/targets` | `Targets.tsx` | 工具栏（搜索 + 状态筛选 chips + 批量校验）；目标卡片网格（3 列→2 列→1 列） |
| `#/targets/:id` | `TargetDetail.tsx` | 头区（glyph、名称、vendor、状态、能力 chips、主操作按钮组）；注入点表；版本选择 + 安装/校验/卸载/装回原始记忆；技能摘要；说明与已知限制；操作结果内联日志（最近一次 RunResult 的 steps） |
| `#/prompts` | `Prompts.tsx` | 左列表（搜索、类型筛选、字数、推荐目标）+ 右编辑区（CodeEditor、脏标记、保存/另存副本/导入/删除、只读预览切换） |
| `#/skills` | `Skills.tsx` | 搜索 + 来源筛选；列表（开关、字数、已同步目标）；右侧详情编辑；新建/删除；按目标同步按钮 |
| `#/mcp` | `Mcp.tsx` | 服务器列表（启用开关、命令预览）；编辑表单（name/command/args/env）；应用到目标的按钮组（显示目标路径与是否存在）；写入前备份提示 |
| `#/patches` | `Patches.tsx` | 补丁卡（client/label/detail/state/文件路径/备份标记/进程占用警告）；锚点表（from/to/hits/等长状态）；预览计数；应用/还原；等长引擎说明卡 |
| `#/diagnostics` | `Diagnostics.tsx` | 汇总条（ok/warn/error 计数）+ 「重新诊断」「导出报告」；按 level 分组的检查项，失败项给 hint |
| `#/logs` | `Logs.tsx` | 全屏日志：等级筛选、scope 筛选、搜索、复制、清空、自动滚动开关 |
| `#/settings` | `Settings.tsx` | 外观（主题、强调色 6 选 1、密度）；守护（autoHeal、备份保留数）；行为（关窗最小化托盘、卸载二次确认）；路径信息（home/userData/resources，可复制/打开）；重置 |
| `#/about` | `About.tsx` | 产品信息、版本、两版工具的技术沿革（吸收点列表）、学术用途声明、致谢。**不得出现联系方式/群/推广** |
| `#/tutorial` | `Tutorial.tsx` | 六步流程（准备→注入→重启→新会话→验证→回滚），每步一张卡；常见问题折叠；验证话术示例 |

## 5. 状态层（src/store/）

`store.tsx` 暴露 `StoreProvider` 与 `useStore()`：

```ts
type Store = {
  ready: boolean;
  app: AppInfo | null;
  prefs: Prefs;
  targets: TargetView[];
  prompts: PromptMeta[];
  skills: SkillItem[];
  patches: PatchView[];
  mcp: { servers: McpServer[]; targets: McpTarget[] };
  doctor: DoctorReport | null;
  watch: { enabled: boolean; watching: number };
  logs: LogEntry[];
  logOpen: boolean;
  status: StatusEvent | null;
  busy: string | null;          // 当前动作 label
  refresh(): Promise<void>;
  run(label: string, fn: () => Promise<RunResult | void>): Promise<RunResult | void>;
  toast(tone: "ok" | "warn" | "danger" | "info", text: string): void;
  setPrefs(patch: Partial<Prefs>): Promise<void>;
  setLogOpen(v: boolean): void;
  toggleWatch(v: boolean): Promise<void>;
};
```

约定：
- 启动时 `bootstrap()` 一次拿全量数据；`onBootstrap` 推送时整体替换。
- `onLog` 追加进 `logs`（上限 500 条，超出丢头部）；`onStatus` 更新 `status`。
- `run` 期间 `busy` 非空，按钮显示 loading；结束后按 `res.ok` toast，并 `refresh()`。
- 失败不抛给 React 边界，一律 toast + 日志。

## 6. 文案与语气

- 全中文简体；技术名词保留原文（asar、MCP、AGENTS.md、SHA-256）。
- 状态词固定：`已注入` / `部分注入` / `未注入` / `目标缺失` / `未知`。
- 按钮动词固定：`安装` / `校验` / `卸载` / `装回原始记忆` / `应用补丁` / `还原补丁` / `同步技能`。
- 不用感叹号，不写营销句；说明文字优先讲「会发生什么」。

## 7. 验收（缺一不可）

1. `npm run typecheck` 零错误；`npm run build` 成功。
2. 未注入 Electron 时（浏览器直开）全部页面可用（demo 桥），无控制台报错。
3. 键盘可达：Tab 焦点可见、Esc 关弹窗、⌘/Ctrl+K 聚焦搜索。
4. 三个断点（1440 / 1180 / 900）无横向滚动、无截断。
5. 文案扫描：`grep -riE "(qq|tuomi|邀请|授权码|付费版)" src/` 结果为空（教程/关于里也不许出现）。
6. 深色/浅色两套主题都通过对比度检查（正文 ≥ 4.5:1）。
