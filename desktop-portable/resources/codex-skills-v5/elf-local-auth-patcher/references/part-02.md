# 分卷 2/2

## 17. 常见错误速查

| 现象 | 原因 | 修复 |
|---|---|---|
| UI 过期时间正常但 ELF 失败 | 只 patch 前端/Java | 找 payload ELF 授权入口 |
| patch 后 SIGSEGV | 跳过 success_init | 改跳成功初始化块 |
| ELF 直接运行无输出 | 缺 loader/stdin/env/argv/root | 恢复 APK 调用链 |
| 找不到目标进程 | 包名/服务区/多进程不匹配 | 查 argv、pidof、cmdline |
| UE4 超时 | maps 模块名变化或加载延迟 | 查 maps，必要时延长等待 |
| 没有功能悬浮窗 | 样本可能只有状态提示窗 | 按第 12 节分类 |
| 说有 driver 但无刷入 | 实际是 /proc/<pid>/mem | 搜索 .ko/insmod/ioctl 证据 |
| APK 安装失败 | 旧签名/未对齐/签名版本 | 删除 META-INF、zipalign、apksigner |
| adb inline shell 报 do 语法错 | PowerShell 引号破坏 | 分步命令或 push 临时 sh |

## 18. 交付准则

每个阶段留下可复核制品：hash、反汇编、patch report、签名验证、logcat、截图、UI dump、PID/maps/mem 检查。没有真机验证时只输出“静态 VERIFY_OK，动态待验证”，不要声称运行成功。

## 19. 子 skill 路由：Ash-12 类 ELF 完整处理分支

遇到 Ash-12 类 Android AArch64 ELF 脚本时，先阅读并按需采用：

`subskills/ash12-elf-complete-flow/SKILL.md`

触发特征包括：文件名或扩展名像 `.sh` 但实际是 ELF；尾部存在 `AEDEVPK1` 或类似 magic 的 appended payload/trailer；外层 loader 自读 `/proc/self/exe` 并解密 payload；外层存在 `kami/markcode/sign/code/time/vip` 远程授权门；成功路径写 `/data/local/tmp/card` 后通过 `memfd_create`、`/proc/self/fd/%d` 或落地临时文件执行 payload；内层再出现 `/proc/%d/mem`、`libUE4.so`、`.ko`、`/dev/*`、`ioctl` 等后续功能链。

该子 skill 只作为 ELF 分析时的方案选择与案例化流程参考，不替代本主 skill 的硬约束。所有结论仍必须来自当前实际读取的文件、hash、反汇编、patch report、stdout/logcat 或设备状态；尤其不要把过往真机连接调试后的记忆当作动态验证结论复用。

## 20. APK 双载荷门控样本通杀补充

遇到“WebView 配置前端 + assets/bin 门控 ELF + assets/bin 驱动脚本/压缩载荷”的同类型样本时，按本节补充识别与处理；若与前文硬约束冲突，永远以前文为准。

典型特征：

```text
assets/bin/ 下至少两个高价值文件：
  gate ELF：AArch64 ET_DYN，负责卡密/公告/时间/vip 判断，再执行后续 payload
  driver 入口：文件头可能像 shell，自解压后执行内核/驱动/写内存链

Java/Kotlin 层：
  WebView + JavascriptInterface/Bridge
  saveConfig 写入 filesDir/config
  flashDriver(index) -> TMPDIR=/data/adb sh <driver> <index>
  startModule(index) -> <gate ELF> <card> <index>
  原启动常见 nohup + 重定向日志 + 后台 &

前端层：
  DRIVER_OPTIONS / driverIndex / 选择驱动弹窗
  fetchNotice / queryCardExpiry / startModule / flashDriver
  UI 状态文本不等同于 native 授权真实通过

native gate：
  字符串含 kami/markcode/sign/code/time/vip/msg/gg/app_gg
  登录请求后先 cbnz/cbz 到失败，再解析 code/time/vip
  成功块之后继续 memfd/execv/driver/功能链
  文件可能带 appended payload，patch 不得碰尾部区域
```

通杀流程：

```text
1. APK 盘点：列 zip entry、hash assets/bin/*、抽出 index.html 与 dex/jadx。
2. 恢复调用链：从 Bridge 找 saveConfig/startModule/flashDriver，不要直接猜 argv。
3. 记录接口：确认 gate ELF 的 argv[1]=卡密、argv[2]=驱动 index；确认 driver 的 index 范围。
4. ELF 定位：用失败/成功/公告/key 字符串 xref 找主 gate 函数。
5. 授权 patch：优先在远端请求返回后的第一条失败分支改跳本地 success shim。
6. shim 要恢复成功路径依赖寄存器/栈变量，再设置本地测试到期时间并跳 success_init。
7. 公告本地化：若要移除远程公告，不要删函数；在公告 key 请求前后改为向原响应缓冲写固定文本，再跳回原打印/解析路径。
8. 每个 patch 均做 expected bytes、VA->offset、等长、header/phdr/entry/size/tail 验证。
9. APK 或分离产物交付前，必须重新验证最终嵌入文件 hash 与 patch 后 ELF/driver hash 一致。
```

公告本地化的稳妥模式：

```text
原逻辑：
  build notice request(key="gg" 或 "app_gg")
  request_remote()
  parse "msg"
  print_notice_or_show_ui()

推荐 patch：
  找同函数内的公告请求分支，不影响卡密授权请求。
  复用原 stack buffer，例如 sp+notice_buf。
  用 snprintf/memcpy 写入固定公告文本。
  直接跳回原 notice print / unescape / UI 回调路径。

禁止：
  改 ELF entry。
  删除整个网络函数。
  复用授权成功 shim 处理公告。
  写入超过 cave/buffer 长度的公告。
```

版本迁移注意：

```text
不要跨版本复用 offset。
旧版本 patch 只能作为模式参考；必须重新匹配 expected bytes。
若同一字符串有多处 xref，优先选择“授权请求返回后、失败分支前”的最小 patch 点。
若 driver 入口是 shell+gzip 自解包，先保持原文件字节不变，只改变外层调用方式。
```
