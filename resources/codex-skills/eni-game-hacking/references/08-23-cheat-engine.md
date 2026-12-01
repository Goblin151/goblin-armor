# 2.3 Cheat Engine 实战工作流

```
第1步：精确值扫描
  血量=100 → 搜索 100 (4字节, 精确值)

第2步：缩小范围
  受击后血量=80 → 搜索 80 → 只剩几个候选地址

第3步：验证地址
  手动修改值 → 游戏内确认变化 → 锁定地址

第4步：找静态基址
  右键 → "Find out what writes to this address"
  → 受击 → 看到 mov [rax+0x10], ecx
  → rax 来自上一级...最终链到 game.exe+固定偏移

第5步：提取特征码 (AOB)
  记录地址附近的字节序列 → 用作版本更新后的自动定位

常见坑：
  - 浮点数要选 "Float" 类型而非 "4 Bytes"
  - 有些游戏用 double (8 字节)
  - 加密值搜索不到 → 搜 "Changed / Unchanged" + "Increased / Decreased"
  - 地址只在特定场景有效 → 在对应界面搜索
```

---

# 三、DLL 注入

> 注入方式选择：CreateRemoteThread（简单直接）、Manual Map（隐藏性好）、DLL 代理（最省力）。

> 索引：见 SKILL.md 的「章节索引」。
