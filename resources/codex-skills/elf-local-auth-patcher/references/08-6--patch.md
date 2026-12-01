# 6. 最稳 patch 点选择

1.0 的核心成功模型必须保留：选择“远端授权请求返回之后、响应解析或失败分支之前”的最小位置。

### 6.1 状态生产型判定门
### 6.2 比较函数语义与回跳目标判定
在改写 `isVip` / `vip` / `code` 分支前，必须反汇编比较包装函数并建立 `equal`、`not equal`、零值和非零值的真值表。
不能按函数名或 `true` 字符串猜测返回语义：比较包装层可能返回不等（例如 `1 & ~equal`），这会使 `tbnz` 的非零分支成为清理回退。
对每个候选分支记录：比较结果寄存器、条件指令、跳转目标、落空块、以及二者各自的析构、资源检查、功能 UI 或主菜单返回行为。
只有跳转目标已证实为授权失败清理，且落空块进入原有功能链时，才允许将该 `tbnz` / `cbnz` 改为 `nop`。
若成功路径由 `tbz` 落空或目标进入，不能机械替换为 `nop`；应将结果寄存器置为正确值，或跳转到已验证的功能块。
最终需对每个子菜单做运行时回归，并把 Pak、配置、资源或用户取消导致的正常回退与授权失败回退分开记录。

当同一响应同时含有 `token`、`endTime`、用户名/设备状态等成功状态字段，以及 `vip`、`isVip`、`code` 等单一判定字段时，先按角色分层：

```text
传输/协议错误（connect、HTTP、Error） -> 保留失败处理，不作为 patch 点
状态字段（token、endTime、cache）    -> 必须先完成解析，且保留原 success_init 写入
判定字段（vip、isVip、code）          -> 只改其后的唯一条件分支，跳原 success_init
充值/卡密回退（recharge、card input） -> 仅是失败路径；不要伪造其返回值替代状态初始化
```

确认该模式的证据链：调用方收到成功返回后是否继续执行功能链；成功块是否写 context/cache/expiry；失败块是否进入卡密输入或充值接口；跳转目标是否支配这些状态写入。若成功块依赖保存寄存器或栈对象，跳转必须落在保存动作之后，不能直接跳函数尾。

对付费功能或子菜单，不能因为入口认证已 patch 就停止追踪。枚举该功能函数及其直接子调用中的全部 `request -> parse(vip/code) -> compare -> conditional exit` 链；每个判定门都单独记录 VA、expected bytes、失败目标和成功续接块。仅 patch 已确认会直接清理并返回上层菜单的授权分支，保留请求失败、协议异常、资源释放和非授权业务错误分支。

推荐逻辑：

```text
原逻辑：
  init argv/env/config
  request_remote_auth()
  if request failed -> fail
  parse code/time/vip
  if ok -> success_init
  else -> fail
  success_init -> payload/driver/function chain

Patch 后：
  init argv/env/config
  request_remote_auth()      # 可保留，也可只跳过 notice/auth 子请求
  restore success-path registers / stack vars
  set local_test_expiry      # 2030/2035，仅本地测试显示或日志
  branch success_init
```

成功路径选择：

```text
跳 success_init：优先，保留后续初始化。
跳 success_tail：高风险，可能漏初始化导致 SIGSEGV。
跳 main exit/return：通常错误，会破坏 payload/driver/功能链。
改 ELF header/entry：常规禁止。
```

AArch64 模板：

```asm
// 条件失败分支改无条件成功
b success_init

// 清空失败跳转
nop

// 本地测试时间戳 + 跳转
movz x0, #LOW16
movk x0, #HIGH16, lsl #16
b success_init

// 恢复成功路径依赖
ldr x19, [sp, #argv_save]
ldr w22, [sp, #argc_save]
b success_init
```

时间戳计算：

```python
import datetime
for y in [2030, 2035]:
    e = int(datetime.datetime(y, 1, 1, tzinfo=datetime.UTC).timestamp())
    print(y, e, hex(e), e & 0xffff, (e >> 16) & 0xffff)
```

> 索引：见 SKILL.md 的「章节索引」。
