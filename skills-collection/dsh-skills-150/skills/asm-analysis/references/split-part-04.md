# 分卷 4/16

## 附录 B：混淆类型系统化猜测与验证工序

> 详细特征见 `references/obfuscation-patterns.md`

### B.1 — 混淆类型猜测决策树

**第一层：是否加壳？**
```
熵值 > 7.0?
  是 → 进入"加壳识别"流程
  否 → 进入"代码混淆识别"流程

加壳识别：
  strings 找到 "UPX!" → UPX（最简单）
  段名含 .vmp/.themida → 商业保护
  只有2-3个段 → 通用压缩壳
  高熵段 + 小解压 stub → 自定义压缩壳

代码混淆识别：
  CFG 呈菊花状（所有块收束于一点） → OLLVM 平坦化
  大量 switch(state_var) + 状态更新 → OLLVM 平坦化
  间接调用 call [reg + offset] 大量出现 → 间接调用混淆
  出现 VM 解释器主循环（取字节码→跳 handler 表）→ 虚拟机保护
  大量不可能为真的条件分支 → 虚假控制流
  运行时才有可打印字符串（静态 strings 为空）→ 字符串加密
```

### B.2 — 每种混淆类型的专属验证工序

**[UPX] 验证 → 脱壳工序**
```
猜测触发：strings 找到 "UPX!" 字样
验证步骤：
  1. readelf -S ./target | grep UPX    → 找到 UPX0/UPX1 段
  2. upx -t ./target                   → UPX 自检
  3. upx -d ./target -o ./unpacked     → 脱壳
  4. file ./unpacked                   → 确认为正常 ELF
  5. r2 -A ./unpacked                  → 重新分析
置信度：strings 命中即 100%，无需进一步验证
```

**[OLLVM 平坦化] 验证 → 去混淆工序**
```
猜测触发：r2 VV 显示 CFG 收束到单一 dispatcher 块
验证步骤：
  1. r2 agf @ <suspect_fn>             → ASCII CFG 确认菊花形态
  2. 计算 dispatcher 块的入度
     r2: agfj @ fn | python3 -c "import json,sys; g=json.load(sys.stdin);
         print(max(g, key=lambda n:n['indegree']))"
     → 入度 > 函数基本块总数的 50% = 确认 dispatcher
  3. 找 state 变量（dispatcher 块的 switch 条件）
     GDB: b <dispatcher_addr>; run; 观察 cmp 指令的操作数
  4. Frida Stalker 追踪真实执行路径（过滤 dispatcher 地址）
  5. 用 deflat/D810/angr Veritesting 去平坦化
确认标准：入度比 > 50% + state 变量可识别
```

**[VMProtect 字节码虚拟化] 验证工序**
```
猜测触发：高熵段(.vmp0/.vmp1) + 大量 pushfd/popfd
验证步骤：
  1. r2 iS → 确认 .vmp 段存在且熵值 > 7.5
  2. 找 VM 主循环：
     r2: afl~vm | afl~interp        → 按名字搜索
     寻找模式：movzx eax, byte [rsi]; jmp [rax*8 + handler_table]
  3. 确认 handler 表：
     handler_table 通常是一个连续的函数指针数组
     r2: pxq 256 @ <handler_table>  → 应全是有效代码地址
  4. Frida Stalker 追踪 VM 主循环的每次迭代
     记录 [rsi] 的值序列 = 字节码序列
  5. 统计字节码频率分布（高频 = 基本指令，低频 = 复杂指令）
确认标准：找到 handler 表 + 字节码取指模式
```

**[字符串加密] 验证 → 提取工序**
```
猜测触发：静态 strings 几乎为空，但运行时有可打印输出
验证步骤：
  1. strace ./target 2>&1 | grep write → 确认有字符串输出
  2. r2 iz → 静态字符串极少（< 5 个）= 确认加密
  3. 找解密函数：
     r2: axt @ <first_string_ref>   → 找到引用加密串的代码
     向上追踪：该地址通常在 call <decrypt_fn> 之后使用
  4. 确认解密函数签名（通常是 decrypt(encrypted_ptr) → char*）
     GDB: b <decrypt_fn>; run; x/s $rax (返回值是明文指针)
  5. Frida hook 解密函数出口，收集所有解密结果
     LD_PRELOAD 方案：hook malloc 后的 memcpy（解密结果经常 memcpy）
确认标准：解密函数出口 rax 指向可打印字符串
```

**[虚假控制流] 验证 → 清理工序**
```
猜测触发：大量短小的条件分支 + CFG 有孤立小块
验证步骤：
  1. Frida Stalker 记录实际执行块（跑 100 次，收集覆盖率）
  2. 将"从未执行"的块标记为 dead code
     r2: afb- <dead_block_addr>     → 从 CFG 移除
  3. 检查 opaque predicate 模式（永真/永假的数学表达式）
     常见：X² & 3 ≠ 3（平方数模4不等于3）
     angr: 符号执行确认分支可达性
  4. 对永假分支所在地址执行 patch
     r2 -w: wa nop @ <false_branch>
确认标准：Stalker 覆盖率显示某些块从未执行
```

### B.3 — 混淆层叠处理顺序

当多种混淆同时存在时，按以下顺序处理（外层到内层）：

```
优先级 1：加壳 → 先脱壳，获得原始代码
优先级 2：反调试 → 绕过所有反调试措施
优先级 3：字符串加密 → 提取所有字符串（利于后续理解逻辑）
优先级 4：虚假控制流 → 清理 CFG（减少分析噪声）
优先级 5：OLLVM 平坦化 → 恢复真实控制流
优先级 6：间接调用混淆 → 解析调用目标
优先级 7：VM 保护 → 最后处理（成本最高）
```

---

## 附录 C：动态调试协同重要性与分析重点

### C.1 — 为何动态调试必须协同

**单一工具的盲点**：

| 工具 | 擅长 | 盲点 |
|------|------|------|
| GDB | 精确控制执行流，寄存器/内存快照 | 不看系统调用全貌，容易遗漏文件/网络操作 |
| strace | 完整系统调用记录 | 不看库函数调用，无法追踪用户态加密逻辑 |
| ltrace | 库函数参数完整 | 不看内联代码，自实现的算法完全不可见 |
| r2/静态 | 不受反调试影响，全量代码 | 无法观察运行时值，动态解密/JIT不可见 |
| Frida | 灵活 hook 任意地址 | 注入本身可被检测，高频 hook 性能开销大 |
| angr | 路径完整性，约束求解 | 路径爆炸，无法分析加壳/高混淆代码 |

**协同原则**：每个关键发现必须至少两个工具交叉确认，才能标注为 P1 及以上。

### C.2 — 分析重点排序

**高价值目标识别**（优先分析以下特征的函数）：

```
优先级排序：
  1. ltrace/strace 发现的热点（被多次调用的加密/比较函数）
  2. perf 热点（CPU 占用 > 5%，通常是核心算法）
  3. 带算法特征常数的函数（AES/MD5/SHA 魔数）
  4. malloc 参数固定的函数（暗示固定大小结构体）
  5. 有 vtable 调用的函数（多态，逻辑复杂）
  6. 在 strace 的 mprotect(EXEC) 之后首次调用的函数
  7. 反调试检测函数（逆向绕过后分析其保护的真实逻辑）
```

### C.3 — 动态调试与静态分析交替节奏

```
[静态] r2 aaa → 获得函数列表和 CFG 骨架
    ↓
[动态-宽] strace + ltrace 全量运行 → 找到热点和关键行为
    ↓
[静态] 对热点函数做详细反汇编，推断算法和结构体
    ↓
[动态-精] GDB 精确断点 + Frida hook → 验证静态推断
    ↓
[自动化] angr/bpftrace → 覆盖 GDB 不易追踪的部分（路径、内核事件）
    ↓
[更新] 将动态结果更新到结构体推断卡 + 算法置信度
    ↓
[循环] 进入下一个目标函数
```

---

## 附录 D：记忆优先级系统（P0–P3）

> 这套系统贯穿整个分析过程，决定每条信息在快照中的保留策略。

### D.1 — 优先级定义与判定标准

**P0 — 突破性发现（最高，永不丢弃）**

判定标准（满足任意一条即为 P0）：
- 发现了实际的密钥材料、密码、token 或加密参数
- 确认了核心算法的完整实现（动态验证通过）
- 找到了程序的主要隐藏功能或逻辑分支
- 绕过了关键的验证/授权检查
- 发现了程序与外部系统交互的完整协议格式

存储要求：
- **快照中必须写入 `breakthroughs_p0`**
- **detail 字段必须包含完整证据**（具体值、工具输出原文摘录）
- 跨对话永久保留，不随轮次增加而截断

**P1 — 重要进展（高，优先保留）**

判定标准：
- 结构体字段达到 CONFIRMED 状态（置信度 ≥ 90%）
- 函数签名和主要逻辑已完整分析
- 反调试/混淆绕过成功
- 确认了某个算法候选（即使未完整验证）
- vtable 或类层级完整恢复

存储要求：
- 写入 `important_findings_p1`
- 包含函数地址、关键证据来源、置信度
- 快照空间不足时可压缩 detail 但不可删除条目

**P2 — 有价值的中间结论**

判定标准：
- 疑似某算法但未动态验证
- 结构体字段处于 SUSPECTED 状态（40–70%）
- 初步识别了某个代码模式
- 发现了未来值得追踪的地址或行为

存储要求：
- 写入 `intermediate_p2` 列表（单行摘要）
- 快照空间不足时可省略，但需在 `unresolved` 中保留 action

**P3 — 常规记录（低，可截断）**

判定标准：
- 已完成分析但无特殊价值的函数
- 工具运行记录（strace 行数、断点触发次数）
- 编译器信息、段信息等元数据

存储要求：
- 只在 `functions.completed` 中保留一行摘要
- 快照空间不足时首先省略

### D.2 — 实时优先级标注

在分析过程中，每条重要输出旁边实时标注优先级：

```
[strace] open("/etc/app/key.bin") = 3         ← ⭐ P0候选
  → 立即追踪后续 read，确认读取内容

[GDB] 0x401234: cmp [rbp-0x4], 0xd76aa478    ← 🔵 P2（MD5常数）
  → 需动态验证升级为P1

[ltrace] fopen("/tmp/log.txt", "w")            ← ⚪ P3（日志文件）

[Frida] rc4_init arg0=key_ptr, dump=61 62...  ← ⭐ P0（密钥内容）
  → 立即写入 breakthroughs_p0，标注 confirmed
```

### D.3 — 快照触发时的优先级处理流程

```
第 10/20/30... 轮触发快照生成：

1. 扫描本轮所有分析记录
   → 识别 P0/P1 新发现（按判定标准）
   → 计算各结构体推断卡的置信度变化

2. 合并到现有快照：
   P0: append to breakthroughs_p0（追加，不覆盖）
   P1: append to important_findings_p1
   P2: update intermediate_p2（去重后追加）
   P3: 更新 functions.completed 列表

3. 压缩检查（目标 < 120 行）：
   超出时：先截断 P3 的 notes，再截断 P2 的部分条目
   绝不截断：P0 的 detail，P1 的 struct/vtable 定义

4. 更新 next_session_plan（基于当前 unresolved 和 pending）

5. 输出快照 + 提示用户保存
```

---

## 参考文件索引（完整）

| 文件 | 内容 | 触发阶段 |
|------|------|---------|
| `references/linux-debug-workflows.md` | Linux 完整调试场景工作流 | 阶段 T |
| `references/tool-commands.md` | GDB/LLDB/r2 命令手册 | 阶段 T |
| `references/frida-scripts.md` | Frida 插桩脚本库 | 阶段 T |
| `references/angr-workflows.md` | angr 符号执行工作流 | 阶段 T / D |
| `references/context-snapshot-template.md` | P0–P3 快照 YAML 模板 | 阶段 M |
| `references/obfuscation-patterns.md` | 混淆识别特征与处置 | 阶段 O / 附录 B |
| `references/algorithm-patterns.md` | 算法汇编特征库 | 阶段 1 |
| `references/compiler-patterns.md` | 编译器优化模式 | 阶段 2 |
| `references/struct-recovery.md` | 结构体/vtable 恢复 | 阶段 D / 附录 A |
| `references/whitepaper-urls.md` | 权威文档 URL | 阶段 0 |

---

## 阶段 I：对话内自我迭代协议（In-conversation Skill Evolution）★

> **核心目标**：在当前对话中，将分析过程中发现并验证的新规律
> 持续写回 skill 自身，使后续分析受益于本轮已学到的知识。
> 迭代内容仅在验证为真后才正式写入，避免幻觉传播。

### I.1 — 迭代生命周期

```
[CANDIDATE]  发现新规律/模式（单工具证据）
     ↓ 第二工具独立确认
[VERIFIED]   验证通过（两个独立工具都支持）
     ↓ 无冲突证据
[COMMITTED]  写入对话内 skill 缓存
     ↓ 快照触发时（每10轮）
[PERSISTED]  写入快照，下轮对话可加载
```

**规则：**
- `CANDIDATE` → 只在当前分析注释中使用，不影响其他函数推断
- `VERIFIED` → 可在后续同类分析中直接引用
- `COMMITTED` → 写入对话内 skill 补丁块（`## SKILL-PATCH` 格式）
- 任何阶段发现反驳证据 → 立即降回 `CANDIDATE` 并注明冲突

### I.2 — 迭代内容类型

| 类型 | 示例 | 最低验证要求 |
|------|------|------------|
| 新算法特征 | "本目标的 RC4 S-box 偏移为 +0x10 而非 +0x0" | GDB + Frida 双重确认 |
| 编译器优化模式 | "该二进制用 Clang -O2 的 SLP 向量化，SIMD 块均含 vpxor xmm" | 至少 3 个函数中重复出现 |
| 结构体布局 | "SessionCtx.handler 字段实为虚函数指针而非回调" | vtable 追踪确认 |
| 混淆变体 | "此 OLLVM 版本 dispatcher 使用 imul 哈希而非直接 cmp" | Stalker 追踪 + angr 验证 |
| 反调试方式 | "程序检查 /proc/self/fdinfo 下的 fd 数量" | strace 观察 + 源码对照 |

### I.3 — SKILL-PATCH 格式

每次有内容晋升到 `COMMITTED`，在当前回复末尾输出：

```
┌─────────────────────────────────────────────────────────┐
│  SKILL-PATCH  [本轮第 N 个补丁]                           │
│  目标文件: ./target  |  来源: 第 M 轮验证                  │
│  类型: <algorithm_pattern | struct_field | obfuscation>  │
├─────────────────────────────────────────────────────────┤
│  补丁内容（追加到 references/<对应文件>.md）：             │
│                                                         │
│  ### [目标特定] RC4 变体：S-box 位于 ctx+0x10            │
│  本目标的 rc4_init 将 S-box 放在结构体偏移 0x10 处，      │
│  而非直接作为首个参数传入的裸数组。                        │
│  验证：GDB `x/256xb ($rdi+0x10)` 确认256字节S-box。     │
│  Frida dump 第一次 rc4_crypt 调用确认S[0]=0,S[1]=1...   │
├─────────────────────────────────────────────────────────┤
│  置信度: 95%  |  工具: GDB + Frida  |  轮次: 7, 9       │
└─────────────────────────────────────────────────────────┘
```

### I.4 — 幻觉防护门控

**任何内容进入 `VERIFIED` 之前，必须通过以下检查：**

```
检查 1：两工具独立性
  同一工具的两次测量不算"两个独立工具"
  GDB + GDB ≠ 独立  /  GDB + Frida = 独立  /  strace + ltrace = 独立

检查 2：具体证据锚点
  每个 VERIFIED 条目必须包含：
    - 至少一条具体的工具输出行（含地址/值）
    - 发现该结论的具体轮次
  没有具体证据 = 不得晋升

检查 3：反例扫描
  在提升前搜索是否存在与结论矛盾的观测
  存在未解释的矛盾 = 降回 CANDIDATE，标注冲突

检查 4：可重复性
  结论是否在多次运行/多个输入下均成立？
  单次观测 = CANDIDATE  /  多次重复 = 允许晋升
```

---
