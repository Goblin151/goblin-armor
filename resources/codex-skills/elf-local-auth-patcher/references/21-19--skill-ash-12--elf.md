# 19. 子 skill 路由：Ash-12 类 ELF 完整处理分支

遇到 Ash-12 类 Android AArch64 ELF 脚本时，先阅读并按需采用：

`subskills/ash12-elf-complete-flow/SKILL.md`

触发特征包括：文件名或扩展名像 `.sh` 但实际是 ELF；尾部存在 `AEDEVPK1` 或类似 magic 的 appended payload/trailer；外层 loader 自读 `/proc/self/exe` 并解密 payload；外层存在 `kami/markcode/sign/code/time/vip` 远程授权门；成功路径写 `/data/local/tmp/card` 后通过 `memfd_create`、`/proc/self/fd/%d` 或落地临时文件执行 payload；内层再出现 `/proc/%d/mem`、`libUE4.so`、`.ko`、`/dev/*`、`ioctl` 等后续功能链。

该子 skill 只作为 ELF 分析时的方案选择与案例化流程参考，不替代本主 skill 的硬约束。所有结论仍必须来自当前实际读取的文件、hash、反汇编、patch report、stdout/logcat 或设备状态；尤其不要把过往真机连接调试后的记忆当作动态验证结论复用。

> 索引：见 SKILL.md 的「章节索引」。
