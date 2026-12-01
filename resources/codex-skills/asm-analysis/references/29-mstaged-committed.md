# 阶段 M（增强）：记忆可靠性门控（STAGED → COMMITTED）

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

> 索引：见 SKILL.md 的「章节索引」。
