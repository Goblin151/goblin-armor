# 5.4 Unity 关键偏移速查

```
Mono:
  mono.dll + mono_runtime_invoke   → 动态调用托管方法
  mono.dll + mono_class_from_name   → 按名称获取类
  mono.dll + mono_compile_method    → JIT 编译 → 获取原生地址

IL2CPP:
  GameAssembly.dll + il2cpp_init
  GameAssembly.dll + il2cpp_class_from_name
  GameAssembly.dll + il2cpp_class_get_method_from_name
  GameAssembly.dll + il2cpp_runtime_invoke
  GameAssembly.dll + il2cpp_string_new

注意：IL2CPP 版本不同，导出符号可能被 strip。
      有符号 → 直接 GetProcAddress
      无符号 → 用 Il2CppDumper 的偏移 + sig scan
```

---

# 六、Unreal Engine 专项

> UE 垃圾回收和名字表是逆向入口。一旦拿到 GObjects/GNames，整个世界的结构都展开了。

> 索引：见 SKILL.md 的「章节索引」。
