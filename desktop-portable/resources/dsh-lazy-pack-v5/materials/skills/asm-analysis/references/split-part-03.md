# 分卷 3/16

## 阶段 O：混淆与加壳检测

> 详细特征库见 `references/obfuscation-patterns.md`

### 快速检测

```bash
python3 -c "
import math, collections, sys
data = open(sys.argv[1],'rb').read()
freq = collections.Counter(data)
h = -sum((c/len(data))*math.log2(c/len(data)) for c in freq.values())
print(f'entropy={h:.4f}', '⚠️ packed' if h > 7.0 else '✅ normal')
" ./target

strings ./target | grep -iE "upx|vmprotect|themida|ollvm"
r2 -q -c 'iS~entropy' ./target 2>/dev/null
```

| 特征 | 工具 | 处置 |
|------|------|------|
| `UPX!` 魔数 | strings | `upx -d` |
| 高熵代码段 + 小 stub | GDB + mprotect 断点 | 动态 dump OEP |
| OLLVM 平坦化：CFG 菊花状 | r2 `VV` | angr Veritesting |
| VMProtect `.vmp0/.vmp1` | r2 段分析 | Frida 追踪 VM loop |
| 字符串加密 decode stub | ltrace / Frida | Hook decode 函数出口 |

---

## 阶段 1：算法特征识别

> 详细特征库见 `references/algorithm-patterns.md`

| 类别 | 算法 | 关键特征 |
|------|------|---------|
| 流密码 | RC4 | 256B S 盒、KSA 双指针、PRGA XOR |
| 流密码 | ChaCha20 | 魔数 `0x61707865`、旋转 16/12/8/7 |
| 分组加密 | AES | S-box `0x63...` 或 `aesenc` 指令 |
| 哈希 | MD5 | 常数 `0xd76aa478`、4×16 步 |
| 哈希 | SHA-256 | `0x428a2f98`、`sha256rnds2` |
| 哈希 | CRC32 | `0xEDB88320` 或 `crc32` 指令 |
| 编码 | Base64 | 64 字符查表 |
| 混淆 | XOR | 固定密钥循环 + 可打印输出 |
| 反调试 | RDTSC | `0F 31` 双调用时间差 |

> 📌 发现特征后立即标注 `[疑似 XXX 算法]` + 置信度 + 依据 + 自动生成验证命令。

---

## 阶段 2：文件编译信息提取

> 详细编译器模式见 `references/compiler-patterns.md`

```bash
file ./target && readelf -h ./target 2>/dev/null
strings ./target | grep -E "(GCC|clang|MSVC): [0-9]"
rabin2 -I ./target 2>/dev/null
```

提取：文件格式 / 架构 / 编译器版本 / 优化级别 / 安全标志（PIE/NX/canary/RELRO/CFI）

> 📌 编译器确定后 web_search 该版本已知优化序列，增强伪代码可靠性。

---

## 阶段 D：数据结构恢复

> 详细方法见 `references/struct-recovery.md`

### vtable 识别
```bash
r2 -A -q -c 'avj' ./target 2>/dev/null  # JSON 输出所有 vtable
```
```asm
; 构造函数特征
lea  rax, [rip + vtable_offset]  ; 加载 vtable
mov  [rdi], rax                   ; this->vptr = vtable
; 虚函数调用
mov  rax, [rdi]                   ; rax = vptr
call [rax + N*8]                  ; 第 N 个虚函数
```

### 结构体字段恢复规则
- `[base + N]` 反复访问 → 字段 N
- 访问大小推断类型：b=uint8 / w=uint16 / d=uint32/float / q=uint64/ptr
- `malloc(M)` 后多字段初始化 → 结构体大小 M
- 相邻偏移间隙 → padding

输出格式（每个结构体）：
```c
struct obj_X {
    /* 0x00 */ void*    vptr;
    /* 0x08 */ int32_t  state;
    /* 0x0c */ uint32_t flags;
    /* 0x10 */ void*    handler;  // 函数指针
};  // sizeof = 0x18
```

---

## 阶段 3：逐块分析

### 分析单元：函数边界 → 基本块 → 循环 → 调用图

### 每块输出格式
```

## 函数名（地址范围）[工具来源]

### 原始汇编（行号+注释）
### 动态执行上下文（strace/ltrace/GDB 快照）
### 算法识别（疑似 XXX，置信度，依据）
### 伪代码（C 风格，含类型标注）
### 分析注解（不确定点 [?? 待白皮书验证]，建议下一步命令）
```

### 不确定指令处理
1. 初步判断
2. 标注 `[?? 待验证]`
3. web_fetch 查对应手册章节
4. 更新并标注文档来源

---

## 阶段 4：持续分析协议

**除非用户明确终止 / 目标达成 / 重定向，否则分析不停止。**

### 每轮状态报告
```
📊 分析进度
  ✅ 已完成 : [函数/块]     🔄 进行中 : [当前]
  📋 待分析 : [剩余]        ❓ 待解决 : [不确定点]
🔧 工具会话 [T.6 快照]
🧠 记忆机制 : 第 N 轮（距快照还有 X 轮）
```

---

## 阶段 5：综合报告

```
# 分析报告

## 基本信息：架构 / 编译器 / 优化级别 / 安全标志 / 混淆状态

## 识别算法：[名称 | 置信度 | 函数地址 | 动态验证状态]

## 恢复的数据结构：[struct 定义 / vtable 层级]

## 关键函数伪代码索引

## 动态分析汇总：[strace摘要 | ltrace摘要 | perf热点 | Frida追踪结论]

## 未解决的不确定点

## 文档引用
```

---

## 阶段 M：记忆机制（Context Memory）★

> **核心目标**：每 10 轮对话自动生成一份上下文快照，作为新的 skill 文件，下次对话加载后可无缝继续分析，不丢失上下文，降低长对话幻觉。
>
> 快照模板见 `references/context-snapshot-template.md`

### M.1 — 轮次计数

- 在 **T.6 工具会话状态** 中始终显示当前轮次：`对话轮次: 第 N 轮（距下次快照还有 X 轮）`
- **每一条用户消息 = +1 轮**
- 第 10 / 20 / 30 ... 轮：**自动触发 M.2 快照生成**

### M.2 — 快照生成（每 10 轮触发）

触发时，在当前回复末尾追加完整快照块：

````
---
🧠 **第 N 轮上下文快照已生成**

将以下内容保存为 `.skill` 文件（或文本文件），下次对话开始时粘贴，可无缝继续本次分析。

```yaml
# asm-analysis 上下文快照
# 生成于第 N 轮 | 目标: <target_name>
snapshot_version: 1
turn: N

target:
  file: "./target"
  arch: "x86-64"
  format: "ELF"
  compiler: "GCC 11.3 -O2"
  stripped: true
  pie: true
  aslr_base: "0x555555554000"
  security_flags: ["PIE", "NX", "Canary", "Full RELRO"]

tools_confirmed:
  gdb: "13.2 + pwndbg"
  r2: "5.8.8 + r2ghidra"
  strace: "6.1"
  ltrace: "0.7.3"
  frida: "16.2.1"
  angr: "9.2.90"

whitepaper_loaded:
  - "Intel SDM Vol.2 (x86-64指令集参考)"

obfuscation:
  status: "clean"   # clean / upx_stripped / ollvm / vmprotect
  notes: ""

algorithms_found:
  - name: "RC4"
    confidence: "high"
    function: "0x401234 (sym.encrypt_data)"
    validated: true
    notes: "S盒已确认256字节，PRGA XOR输出已Frida dump验证"
  - name: "MD5"
    confidence: "medium"
    function: "0x402000"
    validated: false
    notes: "发现常数0xd76aa478，待动态确认"

structures_recovered:
  - name: "SessionCtx"
    address: "0x602000 (堆分配)"
    size: 0x38
    fields:
      - "0x00: void* vptr"
      - "0x08: int32_t state"
      - "0x10: void* handler"
      - "0x18: char key[16]"
      - "0x28: uint32_t flags"

functions_analyzed:
  completed:
    - "0x401234 sym.encrypt_data (RC4 PRGA，伪代码已生成)"
    - "0x401100 sym.init_session (SessionCtx 构造)"
  pending:
    - "0x402000 sym.hash_password (疑似MD5，待验证)"
    - "0x403000 sym.verify_token"

dynamic_analysis:
  strace_findings:
    - "open('/etc/shadow') → EACCES (权限检查)"
    - "mprotect(0x555..., EXEC) 在 0x401900 处触发（疑似自解码）"
  ltrace_findings:
    - "strcmp('admin', user_input) @ 0x401500"
    - "EVP_EncryptInit_ex 未被调用（确认非OpenSSL）"
  frida_traces:
    - "sym.encrypt_data: arg0=key_ptr arg1=16 arg2=data_ptr arg3=256"

pending_tasks:
  - "验证 0x402000 MD5 常数（动态 dump 比对）"
  - "分析 0x403000 sym.verify_token 函数"
  - "追踪 mprotect(EXEC) 之后的 OEP（疑似内联解密）"

unresolved:
  - "0x401298 vpxor xmm0,xmm0,xmm1 — SIMD 宽度待白皮书确认"
  - "0x401900 mprotect EXEC 触发点 — 性质未定"

notes: |
  本次分析重点：RC4 算法已完整确认，S盒和PRGA均通过Frida动态验证。
  下一步重点：hash_password 函数 MD5 确认 + verify_token 逆向。
  注意：程序有 /proc/self/status 反调试，已通过GDB fgets patch绕过。
```

将以上 YAML 块保存后，下次对话直接粘贴，我会立即恢复此状态继续分析。
---
````

### M.3 — 快照加载（新对话开始时）

当用户粘贴快照时，执行以下恢复步骤：

```
1. 解析 YAML 结构
2. 输出恢复确认：
   "📂 已加载上下文快照（第 N 轮）
    目标: <file> | 架构: <arch> | 进度: X 个函数已分析
    待继续: <pending_tasks 列表>
    当前轮次重置为: N+1
    从哪里继续？[最后待分析函数 / 指定目标]"
3. 恢复 T.6 工具会话状态
4. 继续持续分析协议（阶段 4）
```

### M.4 — 手动触发快照

用户可随时说"生成快照"/"保存进度"/"snapshot" 手动触发 M.2。

### M.5 — 快照压缩策略（防止快照本身过长）

- 伪代码不写入快照（太长）；只记录函数地址 + 一句话摘要
- 原始汇编不写入快照；只记录关键地址和发现
- 快照目标大小：< 100 行 YAML
- 超过 100 行时，优先保留 `pending_tasks` 和 `unresolved`，截断 `completed` 的详细 notes

---

## 参考文件索引

| 文件 | 内容 | 触发阶段 |
|------|------|---------|
| `references/linux-debug-workflows.md` | Linux 完整调试场景工作流（多线程/共享库/信号/coredump/ASLR） | 阶段 T |
| `references/tool-commands.md` | GDB/LLDB/r2 命令手册 + 反调试绕过 | 阶段 T |
| `references/frida-scripts.md` | Frida 插桩脚本库 | 阶段 T |
| `references/angr-workflows.md` | angr 符号执行工作流 | 阶段 T / D |
| `references/context-snapshot-template.md` | 记忆快照 YAML 模板（完整字段定义） | 阶段 M |
| `references/obfuscation-patterns.md` | UPX/OLLVM/VMProtect 识别与处置 | 阶段 O |
| `references/algorithm-patterns.md` | 加密/哈希/压缩算法汇编特征库 | 阶段 1 |
| `references/compiler-patterns.md` | 编译器优化模式映射 | 阶段 2 |
| `references/struct-recovery.md` | vtable/struct/类型重建 | 阶段 D |
| `references/whitepaper-urls.md` | Intel SDM / ARM DDI / 加密规范 URL | 阶段 0 |

---

## 附录 A：结构认知增强协议（Structure Inference Protocol）

> **核心原则**：结构体推断是多轮迭代过程，每一轮动态观察都应更新置信度。
> 详细方法见 `references/struct-recovery.md`

### A.1 — 多轮推断状态机

每个结构体实例维护一张推断卡片，跨轮次持续更新：

```
┌─────────────────────────────────────────────────┐
│ 结构体推断卡：struct_0x602000                      │
│ 状态：PARTIAL → SUSPECTED → CONFIRMED            │
│ 轮次：发现@T3 → 字段推断@T5 → 动态验证@T8         │
├─────────────────────────────────────────────────┤
│ 已确认字段（动态验证）                             │
│   0x00  void*    vptr       [GDB vtable读取验证]  │
│   0x08  int32_t  state      [strace观察值0/1/2]  │
│   0x18  char[16] key        [Frida dump内容]      │
├─────────────────────────────────────────────────┤
│ 疑似字段（静态推断，待验证）                        │
│   0x10  void*    handler    [访问后call [rax]]    │
│   0x28  uint32_t counter    [单调递增，疑似计数]   │
├─────────────────────────────────────────────────┤
│ 未知区域                                          │
│   0x0c  4字节   [读取但未追踪用途]                 │
│   0x2c  4字节   [疑似 padding]                    │
├─────────────────────────────────────────────────┤
│ 整体置信度：72%                                    │
│ 下一步：bpftrace 追踪 0x10 的函数指针实际指向       │
└─────────────────────────────────────────────────┘
```

### A.2 — 置信度评分规则

| 证据来源 | 加分 | 说明 |
|---------|------|------|
| 动态验证（GDB/Frida 实际读取） | +30 | 最强证据 |
| strace/ltrace 观察到字段被外部函数使用 | +20 | 行为证据 |
| 多函数中相同偏移有一致访问模式 | +15 | 跨函数一致性 |
| 访问指令大小与类型假设一致 | +10 | 静态类型推断 |
| 字段值范围符合类型语义（如 0/1/2 → enum） | +10 | 语义推断 |
| angr 约束求解确认字段边界 | +20 | 符号验证 |
| 仅在一处访问，无交叉引用 | −10 | 孤立证据 |
| 字段值无规律 | −5  | 弱语义 |

**阈值**：
- < 40%：`POSSIBLE`，标注 `[??]`，不写入伪代码类型
- 40–70%：`SUSPECTED`，标注 `[~type]`，写入伪代码但加注释
- 70–90%：`LIKELY`，标注 `[type?]`，写入伪代码
- ≥ 90%：`CONFIRMED`，直接使用类型名

### A.3 — 跨函数类型传播

发现结构体后，向全局扩散类型信息：

```
步骤 1：在所有函数中搜索持有相同地址的寄存器
  r2: axt @ <struct_alloc_point>    → 找所有引用分配点的函数
  GDB: rwatch *(void**)&struct_ptr  → 监控指针赋值

步骤 2：对每个使用该结构体的函数更新签名
  void process(SessionCtx* ctx, ...)  ← 从 void* 升级为具体类型

步骤 3：用类型信息重新解读已分析的函数
  原伪代码: mov rax, [rdi+0x8]      → 现在: ctx->state
  原伪代码: call [rax]              → 现在: ctx->handler()

步骤 4：发现新字段（类型传播可能暴露之前忽略的访问）
  在新函数中看到 [rdi+0x2c]        → 更新结构体推断卡
```

### A.4 — 动态调试协同验证工序

每个结构体字段的验证遵循以下流程：

```
静态推断（r2 pdf 观察访问模式）
      ↓
GDB 条件断点（在字段访问指令处）
  commands: printf "field[0x%x]=%lx\n", offset, value; continue
      ↓
Frida 连续采样（追踪字段值变化轨迹）
  Interceptor.attach 函数入口 → 每次记录字段当前值
      ↓
bpftrace 统计字段访问频率
  uprobe 在访问指令 → 统计访问次数与值分布
      ↓
angr 约束分析（字段值对程序行为的影响）
  修改字段的符号值 → 观察哪些路径被激活
      ↓
生成最终置信度 + 更新推断卡
```

---
