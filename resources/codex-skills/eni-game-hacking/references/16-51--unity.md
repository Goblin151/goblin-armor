# 5.1 判断 Unity 版本与后端

```
1. 用 DIE 打开 GameAssembly.dll → 看是否有 Unity 签名
2. 检查文件：
   - 存在 Assembly-CSharp.dll  → Mono 后端
   - 存在 global-metadata.dat    → IL2CPP 后端
3. 版本：GameAssembly.dll → 属性 → 详细信息 → 文件版本
```

> 索引：见 SKILL.md 的「章节索引」。
