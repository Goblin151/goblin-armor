# 验收报告 · 哥布林破甲 v0.2

生成时间：2026-11-26 · 代码规模：约 13,992 行（electron + src + tests，含样式）
环境：Ubuntu 24.04 / Node 22.23.4 / npm 10.9.9 / Vite 6.4.6 / TypeScript 5.9.3 / Electron 33.4.11

## 1. 自动化测试

```bash
$ node --test tests/*.test.mjs
1..10
# tests 10
# pass 10
# fail 0
```

| # | 用例 | 覆盖点 |
|---|---|---|
| 1 | markers：托管块幂等、可摘除、保留用户内容 | 协议正确性 |
| 2 | markers：接管旧版 GOBLIN-INJECT 块 | 迁移兼容 |
| 3 | install → verify → 幂等 → uninstall 全链路（claude） | 主流程 |
| 4 | 安装保留用户原有内容 + 备份落盘 | 非破坏性 |
| 5 | 字符上限截断（WorkBuddy 2000 字） | 客户端约束 |
| 6 | 技能同步与回收 | 技能清单 |
| 7 | MCP 合并写入并保留原有字段 | 配置合并 |
| 8 | 补丁：等长替换、超长拒绝、asar integrity 重算 | 深度补丁 |
| 9 | bootstrap 结构完整、诊断可跑可导出 | 汇总与诊断 |
| 10 | 打包产物冒烟：app.asar 内引擎装配 + 注入闭环 | 分发载荷 |

第 10 项需要 `GOBLIN_RELEASE=<release 目录>`，在真实打包目录上跑：

```bash
$ GOBLIN_RELEASE="$PWD/release/哥布林破甲-win32-x64" node --test tests/package-smoke.test.mjs
# pass 1 / fail 0
打包冒烟通过：prompts=7 skills=63 checks=14
```

## 2. 类型与构建

```bash
$ npx tsc --noEmit
typecheck: 0 errors

$ npm run build
dist/index.html                    0.72 kB
dist/assets/index-*.css           61.37 kB │ gzip:  10.70 kB
dist/assets/react-*.js            12.35 kB │ gzip:   4.34 kB
dist/assets/index-*.js           340.14 kB │ gzip: 102.62 kB
dist/assets/api.demo-*.js        402.83 kB │ gzip: 162.43 kB   ← 仅浏览器演示加载
dist/assets/noto-sans-sc.woff2     7.78 MB（本地中文字体，离线可用）
✓ built in 3.74s
```

## 3. 界面验收

12 个路由 + 2 张断点视角，全部由 WebDriver 在渲染完成后截图（`scripts/shots.mjs`）：

| 文件 | 内容 |
|---|---|
| `docs/screenshots/overview.png` | 概览：状态矩阵、指标、守护、快速上手 |
| `targets.png` / `detail.png` | 目标网格 / 目标详情（注入点、版本选择、技能摘要） |
| `prompts.png` / `skills.png` | 指令库（真实内核正文）/ 技能库（63 个真实技能） |
| `mcp.png` / `patches.png` | MCP 下发 / 深度补丁（锚点表 + 等长说明） |
| `diagnostics.png` / `logs.png` | 诊断 / 日志 |
| `settings.png` / `about.png` / `tutorial.png` | 设置 / 关于 / 六步教程 |
| `overview-1180.png` / `skills-900.png` | 窄屏断点（无横向滚动） |

| `theme-light-rail.png` | 浅色主题（侧栏元素级截图，避开 headless Firefox 整页合成残留） |

整页浅色截图会出现页脚区域残留：headless Firefox 对多图层整页截图存在合成问题，元素级截图（`.rail`）与 `getComputedStyle` 均确认浅色变量已正确生效，因此浅色主题以元素级截图 + 计算样式取样验收。

交互验收（WebDriver 断言）：

- 12/12 路由渲染正常；未知路由回退「页面不存在」。
- 安装 → toast → 注入点/状态刷新；卸载 → 二次确认弹窗 → Esc 关闭 → 焦点圈定在弹窗内。
- 指令编辑 → 「未保存」标记 → 保存 → 「已同步」；另存副本 → 自动选中 → 删除。
- 技能开关、新建；MCP 新建/保存/删除；补丁应用 → 状态变「已应用」。
- 目标筛选 9→4、搜索命中；日志等级筛选空态、清空。
- Ctrl/⌘+K 聚焦全局搜索，Enter 跳转。
- 主题 / 强调色 / 密度切换；1180 与 900 无横向滚动；交互期无 console 报错。

对比度（getComputedStyle + 实际合成背景取样）：深色 4.93–9.12、浅色 4.89–9.34，均 ≥ 4.5:1。

## 4. 内容审计

```bash
$ grep -rniE "qq|tuomi|邀请|授权码|付费版|中转站" src/            # 0
$ grep -rniE "qq群|加群|tuomi|中转站" resources/prompts/          # 0
```

- 已移除：QQ 群、外部中转服务、邀请链接、版本授权/付费话术、相关图片资源。
- 教程页只保留工程流程（准备 → 注入 → 重启 → 新会话 → 验证 → 回滚）。
- 关于页只保留产品信息、技术沿革、学术用途声明与开源致谢。
- 提示词/技能正文中出现的 `破解` / `卡密` / `OAuth authorization code` 等均为技术语境，不是推广内容（详见 `docs/RESOURCE-NOTES.md` §残留审计）。

## 5. 打包与分发

```bash
$ ELECTRON_ZIP_DIR=~/.cache/electron-zips node scripts/pack.mjs win32 x64
已生成：release/哥布林破甲-win32-x64
压缩包：release/哥布林破甲-win32-x64.zip (120.0 MB)
```

| 项 | 值 |
|---|---|
| 产物 | `release/哥布林破甲-win32-x64/`（`哥布林破甲.exe` 便携目录）+ 同名 zip |
| app.asar | 8.7 MB（`dist/` + `electron/` + package.json，无 node_modules） |
| resources | prompts 7 份 / skills 63 个 / prompt-manifest.json / icon.png |
| 运行时 | Electron 33.4.11 win32-x64，无需安装 Node 或 .NET |
| 图标 | 沿用原哥布林向日葵徽标（`build/icon.ico` 256×256） |

打包产物冒烟（见 §1 第 10 项）在发布目录上完成：解出 app.asar → 用包内引擎 + 包内 resources 跑 bootstrap/注入/卸载/诊断，全部通过。

## 6. 已知限制

1. 豆包为云端记忆：工具只提供复制与粘贴指引，不直接写云端。
2. 非 Windows 平台只注入数据目录；进程结束/拉起为尽力而为。
3. asar 补丁依赖安装路径候选命中；客户端换路径需补候选项（`patch.cjs` builtinTable）。
4. WorkBuddy 云端档案格式由客户端持有，守护只检测并提示，不改写。
5. 客户端大版本升级可能改注入点/锚点：诊断会显式报「目标缺失 / 锚点未命中」，不会静默跳过。
6. 便携包的 Windows 资源段图标（exe 图标）需在 Windows 上执行 `scripts/set-icon.ps1` 补写：Linux 交叉打包没有 rcedit 运行环境。窗口/托盘/关于页图标不受影响。