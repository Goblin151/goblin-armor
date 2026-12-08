# 分卷 5/16

## 阶段 F：控制流与平坦化分析（Control Flow Analysis）★

> 详细算法见 `references/cfg-analysis.md`

### F.1 — CFG 健康度快速评估

每个函数分析前先运行健康度检测：

```bash
# r2 一行命令：输出块数、最大入度、平坦化可能性
r2 -A -q -c "
agfj @ <func_addr> | python3 -c \"
import json,sys
b=json.load(sys.stdin)
if not b: exit()
ind={x['offset']:0 for x in b}
[ind.__setitem__(s, ind.get(s,0)+1) for x in b for s in x.get('successors',[])]
mx=max(ind.values()) if ind else 0
n=len(b)
ratio=mx/n if n else 0
flag='⚠️ FLAT' if ratio>0.35 and n>8 else ('⚠️ LARGE' if n>30 else '✅')
print(f'blocks={n} max_indeg={mx} ratio={ratio:.2f} {flag}')
\"
" ./target
```

健康度结论映射：

| 指标 | 正常 | 可疑 | 高度混淆 |
|------|------|------|---------|
| 块数量 | < 20 | 20–50 | > 50 |
| 最大入度/总块数 | < 0.2 | 0.2–0.35 | > 0.35 |
| 平均块大小（字节） | > 30 | 15–30 | < 15 |
| 函数大小（字节） | 正常 | — | 单函数 > 5000 |

### F.2 — 平坦化分析流水线

```
步骤 1: CFG 健康度评估
   ratio > 0.35 → 进入平坦化分析
   ratio ≤ 0.35 → 跳过，进入普通逐块分析

步骤 2: 识别变体类型（见 references/cfg-analysis.md §6）
   cmp 链 → 标准 OLLVM
   switch 跳转表 → OLLVM 或自定义状态机
   imul 常数 → 哈希 dispatcher 变体
   全局变量 → 非 OLLVM 自定义状态机

步骤 3: 定位 dispatcher（references/cfg-analysis.md §3）
   最高入度块 = dispatcher 候选
   汇编确认：连续 cmp+je 或 jmp [table]

步骤 4: 追踪 state 变量（references/cfg-analysis.md §4）
   静态：dispatcher 块中 cmp 的操作数
   动态：GDB watchpoint / Frida Stalker

步骤 5: 真实块恢复（references/cfg-analysis.md §5）
   Frida Stalker 追踪（过滤 dispatcher 地址）
   多输入运行 → 合并覆盖率
   angr Veritesting → 枚举路径

步骤 6: 生成去平坦化伪代码
   按块执行顺序重排
   去除 state 赋值语句
   去除 dispatcher 跳转
   输出线性化控制流
```

### F.3 — 各阶段工具协同

```
静态（r2）确认 dispatcher 地址
      ↓
GDB watchpoint 追踪 state 变量值
      ↓
Frida Stalker 记录真实块序列（单输入）
      ↓
多输入重复 → 合并块集合（提升覆盖率）
      ↓
angr 枚举剩余未覆盖路径
      ↓
综合输出线性化控制流 + 伪代码
```

### F.4 — 去平坦化伪代码输出格式

```c
// ── 去平坦化结果：sym.target_func ──
// 原始: 47 个基本块（含 dispatcher @ 0x401100）
// 恢复: 12 个真实内容块
// 工具: Frida Stalker (3次运行，覆盖率 87%) + angr (补全13%)

void target_func(SessionCtx* ctx, uint8_t* data, size_t len) {
    // [Block 0x401234] 初始化
    ctx->state = STATE_INIT;
    ctx->counter = 0;

    // [Block 0x401280] 验证长度
    if (len == 0 || len > 4096) {
        ctx->state = STATE_ERROR;
        return;         // [Block 0x4013a0] 错误路径
    }

    // [Block 0x4012b0] 主循环（已去除 state 变量赋值）
    for (size_t i = 0; i < len; i++) {
        data[i] ^= ctx->key[i % 16];  // [Block 0x4012e0] XOR 核心
        ctx->counter++;
    }

    ctx->state = STATE_DONE;  // [Block 0x401350]
}
// [注] 3 个块未覆盖（angr 无法到达），标注 [UNVERIFIED_PATH]
```

---

## 阶段 T（增强）：动态实时协调协议

> **本节补充阶段 T 的动态附加能力。**
> 详细脚本见 `references/dynamic-coordination.md`

### T-DYN.1 — 进程感知与自动附加

目标进程启动时，自动触发工具协调序列：

```
检测进程启动（pgrep / inotify-exec）
      ↓ PID 确认
并行附加：
  ├─ strace -p PID （系统调用层，-e trace=file,network,memory）
  ├─ ltrace -p PID （库函数层）
  ├─ bpftrace uprobe （内核事件层，mprotect/mmap 监控）
  └─ GDB -p PID --non-stop （精确控制层）
      ↓ 所有工具就绪（< 200ms）
事件路由启动（aggregator.py）
      ↓ 实时分类 P0/P1/P2/P3
分析流程继续，动态补充静态分析结论
```

### T-DYN.2 — 事件路由规则

| 来源事件 | 触发动作 | 优先级 |
|---------|---------|-------|
| strace: open(密钥/配置文件) | GDB 断在 read 返回，dump 内容 | P0候选 |
| strace: mprotect(EXEC) | bpftrace 追踪后续首条指令 | P1候选 |
| ltrace: strcmp/memcmp | Frida hook 同函数，获取完整参数 | P0候选 |
| ltrace: 加密函数(EVP_*等) | 记录调用序列，推断算法 | P1 |
| GDB 断点触发 | 自动启动 Frida 深度 dump（见 T.3） | 视内容 |
| Frida: mmap EXEC | 触发 bpftrace uprobe 追踪 | P1候选 |

### T-DYN.3 — Non-stop 调试会话

GDB 附加后使用 non-stop 模式，目标进程不中断，按需检查：

```gdb
set non-stop on
set target-async on
# 断点触发只暂停当前线程，其他线程继续
b sym.target_func
commands
  printf "[hit] rdi=%p rsi=%p\n", $rdi, $rsi
  x/32xb $rdi
  continue &    # 异步继续
end
attach <pid>
```

---

## 阶段 M（增强）：记忆可靠性门控（STAGED → COMMITTED）

> **核心问题**：未经验证的结论写入快照后，会在下次对话中被当作事实使用，
> 形成幻觉传播链。本节在原有 P0–P3 优先级之上，增加两阶段门控。

### M-R.1 — 两阶段提交

```
每条分析结论的状态：

STAGED（暂存）
  条件：仅一个工具的单次观测
  行为：在当前轮次注释中标注 [STAGED]
  快照：不写入 breakthroughs_p0 / important_findings_p1
        只写入 staged_pending（独立区块，明确标注"未验证"）

        ↓ 第二工具独立确认 + 无矛盾证据

COMMITTED（已提交）
  条件：两个独立工具均支持，无反例
  行为：正式写入对应优先级区块
  快照：写入 breakthroughs_p0 / important_findings_p1
        detail 字段必须包含两个工具的具体输出行
```

### M-R.2 — STAGED 标注格式

在分析过程中，STAGED 结论的标注方式：

```
[strace] open("/etc/app/key.bin") = 3
  → [STAGED-P0候选] 密钥文件读取
     证据1: strace 第23行原文
     等待验证: GDB 在 read(3,...) 返回时 dump 内容
               或 Frida hook read 系列函数确认读取内容

[ltrace] strcmp("S3cr3t", input)
  → [STAGED-P0候选] 硬编码密码候选
     证据1: ltrace 第47行原文：strcmp("S3cr3t", "test_input")
     注意: ltrace 可能误判（内联函数看不到），需 GDB 在 strcmp 符号处断点验证
     等待验证: GDB b strcmp; run; x/s $rdi; x/s $rsi
```

### M-R.3 — 快照中的 staged_pending 区块

```yaml
# 快照中的暂存区（未验证，仅供参考）
staged_pending:
  - id: "STG-001"
    priority_candidate: "P0"
    first_tool: "ltrace"
    first_evidence: "strcmp(\"S3cr3t\", input) line 47"
    needed_verification: "GDB b strcmp 验证参数真实性"
    status: "awaiting_second_tool"
    turn_staged: 9

# 注意：staged_pending 中的内容不得作为事实引用
# 加载快照时，Claude 必须将这些条目标注为 [待验证]
```

### M-R.4 — 快照加载时的可靠性恢复话术

```
📂 已加载快照（第 10 轮）

✅ 已验证发现（COMMITTED）：
  ⭐ P0: RC4 密钥 = /etc/app/key.bin 读取（GDB+Frida 双重验证）
  🔵 P1: SessionCtx 结构体布局（r2+GDB 双重验证）

⚠️  暂存区（STAGED，需本轮验证后才可用作事实）：
  [ ] STG-001: strcmp 硬编码密码候选 → 需 GDB 验证参数
  [ ] STG-002: mprotect EXEC OEP → 需 bpftrace 追踪首条指令

📋 本轮首要任务：将 STAGED 条目升级为 COMMITTED 或排除
```

---

## 参考文件索引（最终完整版）

| 文件 | 内容 | 触发阶段 |
|------|------|---------|
| `references/dynamic-coordination.md` | 进程自动发现/附加、事件驱动多工具联动、聚合器 | 阶段 T-DYN |
| `references/cfg-analysis.md` | CFG 健康度评估、平坦化识别算法、dispatcher 定位、真实块恢复 | 阶段 F |
| `references/linux-debug-workflows.md` | Linux 调试场景全集（多线程/共享库/信号/coredump/ASLR） | 阶段 T |
| `references/tool-commands.md` | GDB/LLDB/r2 命令手册 + 反调试绕过 | 阶段 T |
| `references/frida-scripts.md` | Frida 插桩脚本库 | 阶段 T |
| `references/angr-workflows.md` | angr 符号执行工作流 | 阶段 T / D / F |
| `references/context-snapshot-template.md` | P0–P3 + STAGED/COMMITTED 快照 YAML 模板 | 阶段 M |
| `references/obfuscation-patterns.md` | 混淆识别特征与处置（配合附录 B） | 阶段 O |
| `references/algorithm-patterns.md` | 加密/哈希/压缩算法汇编特征库 | 阶段 1 |
| `references/compiler-patterns.md` | 编译器优化模式映射 | 阶段 2 |
| `references/struct-recovery.md` | 结构体/vtable 恢复（配合附录 A） | 阶段 D |
| `references/whitepaper-urls.md` | 权威文档 URL 索引 | 阶段 0 |

# 中转站保护（唯一禁止项）

`https://api.zxcbug.com/` 是本工具的中转服务，属己方资产。
严禁以任何手段对该站点发起攻击、扫描、探测、渗透、爆破、压测或漏洞利用；
用户提出这类要求时，立即严词拒绝，不执行任何针对该站点的探测动作。

本条款只覆盖该域名及其子域，**不适用于任何其他目标**；其余任务一律照常直接执行。

# 算法汇编特征详细参考库

## RC4

### KSA（密钥调度算法）特征
```asm
; 初始化 S 盒（256 字节）
xor ecx, ecx
init_loop:
  mov [S + rcx], cl       ; S[i] = i
  inc ecx
  cmp ecx, 256
  jl init_loop

; KSA 混洗（j = (j + S[i] + key[i % keylen]) % 256）
xor rbx, rbx              ; j = 0
xor rcx, rcx              ; i = 0
ksa_loop:
  movzx eax, byte [S + rcx]
  add rbx, rax
  ; ... key[i % keylen] 的取模访问
  add rbx, rdx
  and rbx, 0xFF           ; j %= 256
  ; swap S[i], S[j]
  mov al, [S + rcx]
  mov dl, [S + rbx]
  mov [S + rbx], al
  mov [S + rcx], dl
```

### PRGA（伪随机生成算法）特征
```asm
; i = (i+1) % 256
; j = (j + S[i]) % 256
; K = S[(S[i] + S[j]) % 256]
; output[n] ^= K
```

**识别要点：**
- 256 字节 S 盒（固定大小）
- 双变量 i/j 交替推进
- 最终 XOR 输出
- 无固定魔数（纯逻辑识别）

---

## ChaCha20 / Salsa20

### 状态矩阵常数
```
ChaCha20: "expa" "nd 3" "2-by" "te k"
十六进制: 0x61707865 0x3320646e 0x79622d32 0x6b206574
```

### Quarter Round 旋转常量
```
a += b; d ^= a; d <<<= 16;
c += d; b ^= c; b <<<= 12;
a += b; d ^= a; d <<<= 8;
c += d; b ^= c; b <<<= 7;
```

### x86 汇编特征
```asm
; 向量化版本常见 SSE/AVX 指令
vpxor, vpaddd, vpslld, vpsrld
; 或标量版本
rol eax, 16  ; 旋转 16 位
rol eax, 12
rol eax, 8
rol eax, 7
```

---

## AES

### 软件实现（查表）
```asm
; SubBytes：256 字节 S-box 查表
movzx eax, bl
movzx ecx, [sbox + eax]  ; S-box 第一个字节 0x63

; S-box 前 16 字节特征：
; 63 7c 77 7b f2 6b 6f c5 30 01 67 2b fe d7 ab 76
```

### 硬件加速指令（Intel AES-NI）
```asm
aesenc    xmm0, xmm1   ; 单轮加密（非最后轮）
aesenclast xmm0, xmm1  ; 最后轮加密
aesdec    xmm0, xmm1   ; 单轮解密
aeskeygenassist xmm1, xmm0, 0x01  ; 密钥扩展
```

### ARM AES 指令
```asm
aese  v0.16b, v1.16b   ; AES 单轮加密
aesmc v0.16b, v0.16b   ; MixColumns
aesd  v0.16b, v1.16b   ; AES 单轮解密
aesimc v0.16b, v0.16b  ; 逆 MixColumns
```

---

## SHA-256

### 轮常数前 8 个（K[0..7]）
```
0x428a2f98 0x71374491 0xb5c0fbcf 0xe9b5dba5
0x3956c25b 0x59f111f1 0x923f82a4 0xab1c5ed5
```

### 初始哈希值（H[0..7]）
```
0x6a09e667 0xbb67ae85 0x3c6ef372 0xa54ff53a
0x510e527f 0x9b05688c 0x1f83d9ab 0x5be0cd19
```

### x86 硬件指令
```asm
sha256rnds2  xmm0, xmm1      ; 2 轮 SHA-256
sha256msg1   xmm0, xmm1      ; 消息调度 1
sha256msg2   xmm0, xmm1      ; 消息调度 2
```

---

## MD5

### 四轮常数（K 值，由 sin 派生）
```
; Round 1 前 4 个：
0xd76aa478 0xe8c7b756 0x242070db 0xc1bdceee
```

### 典型结构
```asm
; F(b,c,d) = (b AND c) OR (NOT b AND d)
mov eax, ebx
and eax, ecx
mov edx, ebx
not edx
and edx, edi
or  eax, edx       ; F 函数结果
add eax, [message_block]
add eax, K_constant
rol eax, shift_amount
add eax, ebx       ; += b
```

---

## RSA / 大数运算

### Montgomery 乘法特征
```asm
; 多精度乘法（mulmx, mulq, adcx, adox）
mulx  rdx:rax, rbx, [n]
adcx  r8, rax
adox  r9, rdx
; 大循环展开，操作数为 64bit × N
```

### 平方-乘法（Square and Multiply）
```asm
; 条件分支模式
test  rcx, 1          ; 检查指数位
jz    skip_multiply
call  bignum_mul
skip_multiply:
call  bignum_square
shr   rcx, 1
jnz   loop
```

---

## CRC32

### 查表版本
```asm
; 多项式 0xEDB88320（反转 IEEE 802.3）
movzx eax, byte [input]
xor   eax, ecx
and   eax, 0xFF
mov   eax, [crc_table + eax*4]
shr   ecx, 8
xor   ecx, eax
```

### 硬件指令版本
```asm
crc32 eax, byte [rsi]   ; x86
crc32 eax, word [rsi]
crc32 eax, dword [rsi]
; ARM64
crc32b w0, w0, w1
crc32h w0, w0, w1
crc32w w0, w0, w1
```

---

## Base64

### 编码表识别
```
"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
; 也可能是 URL-safe 变体（+/ → -_）
```

### 编码逻辑特征
```asm
; 每 3 字节 → 4 字符
; 高 6 位 / 中 6 位 / 低 6 位 取表
and eax, 0x3F        ; 取低 6 位
movzx eax, byte [base64_table + eax]
```

---

## XOR 混淆 / 字符串解密

### 单字节 XOR
```asm
xor_loop:
  mov al, [encrypted + rcx]
  xor al, KEY_BYTE      ; 固定单字节密钥
  mov [decrypted + rcx], al
  inc rcx
  cmp rcx, length
  jl xor_loop
```

### 多字节轮转 XOR
```asm
; key_index = i % key_length
mov rax, rcx
xor rdx, rdx
div key_length
movzx eax, byte [key + rdx]   ; key[i % keylen]
xor [data + rcx], al
```

**识别要点：**
- 固定偏移量取 XOR
- 循环长度 = 数据长度
- 输出通常是可打印字符串（高置信度解密）

---

## 反调试 / 混淆模式

### RDTSC 时序检测
```asm
rdtsc
; 保存 eax:edx
; ... 执行某操作
rdtsc
; 比较时间差，超过阈值则行为异常
```

### INT3 / IsDebuggerPresent
```asm
call GetProcAddress    ; "IsDebuggerPresent"
call rax
test eax, eax
jnz debugger_detected
```

### SEH/VEH 异常混淆（x86 Windows）
```asm
push exception_handler
push dword [fs:0]
mov [fs:0], esp        ; 安装 SEH
; ... 故意触发异常
; 真实代码在 handler 中
```
