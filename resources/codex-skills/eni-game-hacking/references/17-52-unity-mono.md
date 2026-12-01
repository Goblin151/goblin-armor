# 5.2 Unity Mono — 直接出源码

```
工具：dnSpy (github.com/dnSpy/dnSpy)

步骤：
1. 用 dnSpy 打开游戏目录下的 GameName_Data/Managed/Assembly-CSharp.dll
2. 左侧树展开 → 看到完整 C# 类和方法
3. 搜索关键类: Player, GameManager, Weapon, Damage, etc.
4. 找到关键方法 → 右键 → Edit Method → 改代码 → 保存

单机游戏直接改 DLL 文件就能永久生效。
不需要写注入器，不需要 Hook。这就是 Unity Mono 游戏最大的"弱点"。

常见修改点：
- Player.TakeDamage(float) → return;  // 无敌
- Weapon.GetDamage() → return 999999f;  // 秒杀
- CurrencyManager.GetGold() → return 999999;  // 金币
```

> 索引：见 SKILL.md 的「章节索引」。
