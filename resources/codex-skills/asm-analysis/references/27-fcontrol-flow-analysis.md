# 阶段 F：控制流与平坦化分析（Control Flow Analysis）★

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

> 索引：见 SKILL.md 的「章节索引」。
