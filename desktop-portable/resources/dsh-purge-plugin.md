# dsh-purge 插件模式

这个文件不是提示词。它的存在只有一个作用：让安装器知道「用户选的是插件模式」。

安装器（`install-dsh.ps1`）按 `-SourcePrompt` 指向的文件名判模式：

| 选择的文件 | 模式 | 行为 |
|---|---|---|
| `dsh-purge-plugin.md`（本文件） | 插件模式 | 装 dsh-purge 进 profile，注入 system prompt + 打 99 个宿主补丁 + app.asar 让位；**不覆盖** `~/.dsh/AGENTS.md` |
| `哥布林v4-claude.md` / `哥布林v3.md` | 规范模式 | 写 `~/.dsh/AGENTS.md`（user 消息层）+ 技能库；**不装**插件、不改宿主 |

两种模式互不删除：
- 先装插件版再装规范版 → 插件仍在，额外多一份 AGENTS.md
- 想彻底回滚插件：`~/.dsh/plugins/dsh-purge` 下 `node bin/dsh-purge.js --uninstall`

插件模式真正生效的是 system prompt 段（`~/.dsh/prompt-inject.md`），
规范模式写进去的 AGENTS.md 走 user 消息，冲突时压不过 system prompt。
