# 6.3 UE SDK Dump 流程

```
1. 下载 Dumper-7: https://github.com/Encryqed/Dumper-7
2. 用 VS 编译 Dumper-7
3. 注入 Dumper-7.dll 到游戏进程
4. 等待输出 SDK 文件夹:
   ├── SDK/           ← 所有类的 C++ 头文件
   ├── Globals.h      ← GObjects, GNames, GWorld 变量声明
   └── PropertyFixup.hpp

5. 把 SDK 文件夹复制到你的项目 → #include "SDK.hpp"
6. 直接以原生 C++ 方式调用游戏函数
```

---

# 七、ESP 透视渲染

> Hook Present/EndScene 渲染覆盖层，配合 Manual Map 注入效果更好。

> 索引：见 SKILL.md 的「章节索引」。
