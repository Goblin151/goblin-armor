# 阶段 M：记忆机制（Context Memory）★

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

> 索引：见 SKILL.md 的「章节索引」。
