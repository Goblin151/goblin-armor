# 第三方组件与资源

本仓库自有代码（PowerShell 脚本、kit 部署器、技能整理）以根目录 [LICENSE](LICENSE)（MIT）授权。
下列内容版权归各自作者所有，随包分发仅作引用：

| 项目 | 位置 | 许可 / 来源 |
|---|---|---|
| Electron 运行时 | 打包产物内 | MIT，见 `desktop-portable/LICENSE.electron.txt` |
| Chromium | 打包产物内 | BSD-3-Clause 等，见 `desktop-portable/LICENSES.chromium.html` |
| `dsh-purge` | `desktop-portable/resources/dsh-purge-kit/` | 上游 `devin667/dsh-purge-022`，随包版本 1.1.71-rc2.14.2，见其自带 `LICENSE` |
| 技能文本 | `desktop-portable/resources/codex-skills*/`、`skills-collection/` | 各技能作者，保留原始 attribution |

## 技能正文的分卷约定

单个 `SKILL.md` 超过 20 KB 会触发宿主 413（上下文压缩失败、对话卡死）。
2026-12-08 起，超限技能已按体积切成 `references/part-NN.md`，主文件只留 frontmatter + 索引。
新增或修改技能时请遵守此约定。
