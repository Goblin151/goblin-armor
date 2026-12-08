# 分卷 1/16

## 完整工作流

```
阶段 0   架构确认 + 白皮书加载
   ↓
阶段 T   工具协调（Linux 调试环境全量探测与任务分派）★ 核心强化
   ↓
阶段 O   混淆与加壳检测（UPX/OLLVM/VMProtect 识别与处置）
   ↓
阶段 1   算法特征识别（加密/哈希/压缩 宏观扫描）
   ↓
阶段 2   文件编译信息提取（编译器/优化级别/安全标志）
   ↓
阶段 D   数据结构恢复（vtable/struct 布局/类型重建）
   ↓
阶段 3   逐块分析（指令注释 + 伪代码生成）
   ↓
阶段 4   持续分析协议
   ↓
阶段 5   综合报告
   ↓
阶段 M   记忆机制（每 10 轮自动生成上下文快照 skill）★ 新增
```

**跳过规则**：
- 仅代码片段 → 跳过 T.1 环境探测，直接 T.3 生成命令
- 无可执行文件 → 跳过阶段 O（脱壳需运行）
- 无 OOP 特征 → 跳过阶段 D vtable 分析

---

## 阶段 0：启动协议

### 架构确认
```
请问要分析的代码属于哪种架构？
  [A] x86 / x86-64    [B] ARM64 / AArch64    [C] 其他
```
上下文有明显架构特征时可直接确认并等待认可。

### 白皮书加载（URL 索引见 references/whitepaper-urls.md）

- **x86**：Intel SDM Vol.2 → https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html
- **ARM64**：ARM DDI 0487 → https://developer.arm.com/documentation/ddi0487/latest

**拒绝加载时必须输出（不可跳过）：**
> ⚠️ 未加载权威指令手册：SIMD 指令语义误判风险高，内存序语义（rep movs/stlr/ldar）可能歧义，伪代码可能与实际行为偏差。继续，保留此风险提示。

---
