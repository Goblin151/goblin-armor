# 命名规范

本文件是**唯一命名依据**。仓库描述、README、脚本、产物命名与本文冲突时，以本文为准，并回头改脚本。

三条原则：

1. **对外 ASCII**：仓库、分支、tag、release、附件、压缩包内根目录、可执行文件全部 ASCII + 小写，
   避免中文名在不同系统/压缩工具/CI 里被转码截断。
2. **对内中文**：产品展示名、窗口标题、托盘、安装向导里出现的中文用 `哥布林破甲`。
3. **冻结的旧标识不改**：已经写进用户磁盘的标记与路径属于兼容性红线（见 §3），改名等于让老用户的卸载/回读失效。

## 1. 名称层级

| 层级 | 规范 | 现值 | 备注 |
|---|---|---|---|
| GitHub 仓库 | `<slug>`，kebab-case | `goblin-armor` | 与账号 `Goblin151` 同属一个命名空间 |
| 产品展示名 | 固定中文名 | `哥布林破甲` | 唯一合法中文名；不写「破甲工具」「哥布林破甲工具」「哥布林」 |
| npm 包名 | 与仓库 slug 相同 | `goblin-armor` | 原 `goblin-armor-v02` 已废弃（`-v02` 是旧线版本号，不该进包名） |
| `productName` | 与产品展示名相同 | `哥布林破甲` | Electron 用它写 Windows 资源段与窗口标题 |
| 可执行文件 | `<slug>` + 平台后缀 | `goblin-armor.exe`（win32）/ `goblin-armor`（linux / darwin） | 不再用 `哥布林破甲.exe`（中文 exe 名在非 UTF-8 环境、部分 AV、命令行管道里会出问题），也不再用 `goblin-v02` |
| 构建输出目录 | `release/v<版本>/` | `release/v0.1.0/` | 版本目录隔离，防止新版覆盖旧包 |
| 产物目录 | `<slug>-v<版本>-<平台>-<架构>/` | `goblin-armor-v0.1.0-win32-x64/` | 解压后即为此目录，解压位置一眼能看出是哪个版本 |
| 压缩包 | `<slug>-v<版本>-<平台>-<架构>.zip` | `goblin-armor-v0.1.0-win32-x64.zip` | 与产物目录同名，全 ASCII |
| 分支 | 主线和短名 | `main`、`desktop` | `desktop` 是归档参考分支（原 `desktop-v4.4`）；不再用版本号当分支名 |
| tag | `v<语义化版本>` | `v0.1.0` | 必须带 `v`；只放本项目发布版本 |
| 归档 tag | `archive/<分支>-<用途>` | `archive/desktop-v4.4-before-rename` | 重命名/清理前的快照，不建 release |
| Release 标题 | `v<版本> · <一句话摘要>` | `v0.1.0 · 主线上首个 0.1 版便携包` | 摘要写「改了什么」，不重复产品名 |
| 归档 Release 标题 | `[归档] 旧线 v<版本> · <摘要>` | `[归档] 旧线 v0.5.3 · Electron 44.9.1` | 前缀固定为 `[归档] 旧线` |
| 技能目录 | `<slug>`，kebab-case | `apk-reverse`、`anti-cheat` | `^[a-z0-9]+(-[a-z0-9]+)*$`，不用下划线/大写/中文 |
| 提示词文件 | `<中文主题>-<形态>.md` | `哥布林v0.2-内核.md` | 提示词正文是给人看的，允许中文 |
| 提示词 ID | `<slug>-<族>-<变体>` | `goblin-v02-core` | 见 §3，已冻结 |
| kit 目录 | `<上游名>` | `dsh-purge`、`lazy-pack` | 版本号写进 `PACKAGE-INFO.txt`，不进目录名（避免 `dsh-lazy-pack-v5` 这种半截名） |
| 文档 | 大写 kebab | `NAMING.md`、`VERSIONING.md` | `docs/` 下保持大写便于和源码区分 |

## 2. 平台与架构

顺序固定 `<平台>-<架构>`，全小写：

| 维度 | 取值 |
|---|---|
| 平台 | `win32`、`linux`、`darwin` |
| 架构 | `x64`、`arm64` |

例：`goblin-armor-v0.1.0-linux-x64.zip`、`goblin-armor-v0.2.0-darwin-arm64.zip`。
不写 `win64`、`windows`、`mac`、`macos`、`amd64`、`x86_64` 这些别名。

## 3. 冻结的旧标识（兼容性红线，不要改）

这些字符串已经落在用户磁盘或宿主配置里，改名会导致**旧安装无法被识别/卸载**，属于破坏性变更（按 `VERSIONING.md` 要走 `1.0.0`）：

| 标识 | 位置 | 为什么不能改 |
|---|---|---|
| `GOBLIN-V02:BEGIN` / `GOBLIN-V02:END` | 各客户端注入块标记（`electron/engine/markers.cjs`） | 老版本写的块靠它识别，改了就成了无主残留 |
| `goblin-v02-core` | 提示词 ID（`prompt-manifest.json`、`docs/PROMPT-LIBRARY.md`） | 已写进用户的 `state.json` 与托管块 `prompt=` 属性 |
| `~/.cursor/rules/goblin-v02.mdc` | Cursor 规则文件名 | 卸载清单按这个路径回收 |
| `<userData>/goblin-v02` | Electron userData 目录名 | 换名=丢失技能清单、备份、日志 |
| `%APPDATA%\goblin-free` | 旧版便携目录 | 卸载要认得出历史安装 |
| `GOBLIN_DEV` / `GOBLIN_DEV_URL` | 开发期环境变量 | 打包脚本与文档都在用 |

**新代码不要再引入 `v02` 字样**：新增标识统一用 `goblin-armor-*` 或 `goblin-<主题>-<变体>`。

## 4. 版本号

版本规则（何时 +1、发布门槛、附件校验）全部在 [VERSIONING.md](VERSIONING.md)。命名侧只需记住两点：

- tag 带 `v`，`package.json` 的 `version` 不带 `v`，两者数字必须一致。
- 发了 release 就有二进制附件；没有附件不发 release。

## 5. 迁移记录

| 时间 | 旧 | 新 | 影响 |
|---|---|---|---|
| 2026-12-08 | 分支 `desktop-v4.4` | `desktop` | 分支名；旧名快照留 `archive/desktop-v4.4-before-rename` |
| 2026-12-09 | 包名 `goblin-armor-v02` | `goblin-armor` | 仅内部包名，不影响已装用户 |
| 2026-12-09 | exe `哥布林破甲.exe` | `goblin-armor.exe` | 打包侧生效（v0.1.x 及以前的包内仍是中文名） |
| 2026-12-09 | linux exe `goblin-v02` | `goblin-armor` | 打包侧生效 |
| 2026-12-09 | 产物目录 `哥布林破甲-win32-x64/` | `goblin-armor-v0.1.0-win32-x64/` | 打包侧生效 |
| 2026-12-09 | 附件 `goblin-armor-0.1.0-win32-x64.zip` | `goblin-armor-v0.1.0-win32-x64.zip` | 缺 `v` 前缀，已在 v0.1.0 release 里改正 |
| 2026-12-09 | Release 标题 `哥布林破甲 v0.1.0` | `v0.1.0 · <摘要>` | 标题不再重复产品名 |
| 2026-12-09 | kit 目录 `dsh-lazy-pack-v5` | `lazy-pack`（版本进 `PACKAGE-INFO.txt`） | 新包生效，旧目录保留只读 |

## 6. 发布前自检

```bash
# 1) 版本一致：tag / package.json
git describe --tags --exact-match 2>/dev/null; node -p "require('./package.json').version"

# 2) 附件名合规（v 前缀 + 平台架构白名单）
ls release/v*/ | grep -E '^goblin-armor-v[0-9]+\.[0-9]+\.[0-9]+-(win32|linux|darwin)-(x64|arm64)\.zip$' || echo "附件名不合规"

# 3) 产物里不该出现的东西（备份、asar 副本、旧线残留）
unzip -l release/v*/goblin-armor-v*.zip | grep -E '\.bak|\.orig-|v0\.5\.|哥布林破甲-' && echo "有残留" || echo "干净"

# 4) 冻结标识没被顺手改掉
grep -rn 'GOBLIN-V02:' electron/engine/markers.cjs | head -3
```
