# 本地界面与交互审查 · 2026-12-07

## 交付位置

- 主源码：`D:/cangku/DSH/_build/repo`
- 已同步并验证的构建副本：`D:/cangku/DSH/deliverables/goblin-v02`
- 前端产物：构建副本的 `dist/`
- 改动前备份：`D:/cangku/DSH/review-backups/ui-20261207-000420`
- 截图与浏览器测试结果：`D:/cangku/DSH/review-backups/final-ui`

保留了原先未提交的 package-lock、演示数据、侧栏、日志和关于页改动，没有提交或推送 Git，也没有替换桌面便携版。

桌面参考版只用于了解目标导航与操作反馈，未引入其旧主流程，也未修改 `desktop-portable/`、`resources/kit/` 或指令正文。

## 界面调整

- 深色主题改为石墨灰层级背景，绿色保留为品牌与主操作强调色；浅色主题同步适配。
- 首页增加工作台标题、配置覆盖环、明确的推荐目标、客户端表格及守护活动分区。
- 首页安装前展示目标和指令版本供确认；没有推荐目标或可校验目标时禁用对应操作。
- 平台、指令数量、客户端与守护状态优先展示，减少首页不必要的运行时版本信息。
- 调整侧栏宽度、导航行高、卡片圆角、字体与留白，验证 1440×1000 和 1020×660 尺寸。
- 窗口标题与页面标题读取当前版本，修复 favicon 引用不存在路径的问题。

## 修复的问题

| 问题 | 修复 |
|---|---|
| 侧栏收起后展开按钮一起隐藏 | 折叠状态保留可见的展开控件 |
| 弹窗每次输入触发 effect 重跑，重复选中内容 | 用 ref 保持最新关闭回调，焦点初始化仅随打开状态执行 |
| 探针页顶部显示概览标题 | 补齐页面元信息 |
| 启动未读取已有探针 | 将探针加入初始化数据加载 |
| 技能加载失败连带丢失日志 | 独立收集各列表请求结果，保留成功数据与错误提示 |
| 技能同步后列表状态不刷新 | 刷新时同时读取技能、探针和日志 |
| 初始日志覆盖启动期间推送 | 合并历史与实时日志，去重并限制 500 条 |
| 页面和动作重复套执行器 | 页面直接调用 actions，统一由状态层执行一次 |
| 连续点击导致重复操作、busy 提前清除 | 同步 ref 防重入，刷新完成后才释放操作状态 |
| 批量校验逐项重复刷新，单个异常阻断后续目标 | 独立批量入口去重，收集逐项错误，最终统一刷新 |
| 空校验批次可能显示成功 | 返回明确的无目标结果，不发送请求 |
| 较早刷新响应覆盖较新结果 | 请求序号丢弃过期响应 |
| 刷新失败只在部分页面可见 | 增加全局错误条及重试入口，保留上次成功数据 |
| 探针核对与撤销缺少异常反馈 | 进入统一执行器，捕获错误并释放执行锁 |
| 关闭的日志抽屉仍可能进入 Tab 顺序 | 隐藏时设置 inert |
| 未知客户端被统计为已检测 | 统计排除 unknown，批量文件校验排除没有配置点的目标 |

## 验证结果

- `npm run typecheck`：通过。
- `npm test`：46 项中 45 项通过，1 项打包产物冒烟因未设置 `GOBLIN_RELEASE` 跳过。
- `npm run build`：通过，Vite 生产产物已生成。
- `git diff --check`：通过。
- 浏览器状态回归：11 项全部通过，结果见 `final-ui/state-results.json`。
- 实际交互：侧栏折叠/展开、深浅主题、弹窗连续输入与 Escape、探针标题、最小桌面窗口无横向溢出均通过。

浏览器验证使用预览数据；没有操作真实客户端的配置，没有执行本机真实安装/卸载或补丁操作。

## 复现

在构建副本运行：

```powershell
Set-Location 'D:/cangku/DSH/deliverables/goblin-v02'
npx tsc --noEmit
node --test tests/*.mjs
npm run build
npm run dev -- --host 127.0.0.1
```

另开终端运行浏览器回归（需 PATH 中已有 `agent-browser`）：

```powershell
Set-Location 'D:/cangku/DSH/deliverables/goblin-v02'
powershell -ExecutionPolicy Bypass -File scripts/verify-ui.ps1 -OutputDir D:/cangku/DSH/review-backups/final-ui
```

桌面应用可在构建副本执行 `npm run electron:start` 查看；本轮未打包新的 EXE。

## 仍需单独处理

1. `tests/package-smoke.test.mjs` 写死 `0.3.0`、7 份指令与 63 个技能，和当前版本/资源清单不一致；由于该测试被跳过，常规测试全绿无法覆盖此问题，正式发版前需改为核对实际打包清单并运行产物测试。
2. 中文字体约 7.78 MB，是最大的前端静态资源；若后续要优化在线预览首屏，可评估字库分片，桌面离线应用暂保留完整字库。
3. 浏览器演示资源与真实随包资源数量不同，预览截图不能作为客户端安装验收证据。
4. 本轮重点为 UI 与状态管理，没有对 9 个真实客户端逐一进行安装、卸载和重启验收。

## 回滚

备份目录内 `rollback-ui.ps1` 按 `changes.json` 恢复本轮改动的已有文件，包含源码和构建副本；恢复前核对所有文件哈希，如发现交付后有新改动则停止，避免覆盖后续工作。

```powershell
powershell -ExecutionPolicy Bypass -File D:/cangku/DSH/review-backups/ui-20261207-000420/rollback-ui.ps1
Set-Location 'D:/cangku/DSH/deliverables/goblin-v02'
npm run build
```

新增加的报告与回归脚本保留，不自动删除；回滚不修改依赖、Git 历史或桌面便携版。
