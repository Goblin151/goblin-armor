# 5.3 Unity IL2CPP — 半原生

```
IL2CPP 把 C# 编译成了 C++，但不是完全 opaque。

工具链：
1. Il2CppDumper → 输入 GameAssembly.dll + global-metadata.dat
   → 输出: dump.cs (所有类/方法/偏移), script.json (IDA/Ghidra 脚本)

2. 将 script.json 导入 IDA → 自动命名所有函数/地址

3. 写 DLL 注入 + Hook:
   - 通过 dump.cs 找到方法偏移
   - GameAssembly.dll + RVA → 函数实际地址
   - 直接 Inline Hook

4. 运行时 Hook 辅助库 (非注入用):
   - MelonLoader (github.com/LavaGang/MelonLoader) — Unity mod loader
   - BepInEx (github.com/BepInEx/BepInEx) — 另一个 mod 框架
   把 MelonLoader 放到游戏目录 → 自动加载你的 mod DLL，无需手动注入。
```

> 索引：见 SKILL.md 的「章节索引」。
