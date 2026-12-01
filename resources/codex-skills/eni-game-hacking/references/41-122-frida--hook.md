# 12.2 Frida 动态 Hook

```javascript
// hook.js — 运行时动态修改，不需要重打包
// 启动: frida -U -l hook.js com.game.package

// Hook Java 方法
Java.perform(() => {
    // 修改返回值
    const SomeClass = Java.use("com.game.SomeClass");
    SomeClass.isVip.implementation = function() {
        console.log("isVip called → returning true");
        return true;
    };

    // 修改参数
    SomeClass.takeDamage.implementation = function(damage) {
        console.log("Original damage:", damage);
        return this.takeDamage(0);  // 免疫
    };
});

// Hook Native 函数 (IL2CPP)
const il2cpp = Module.findBaseAddress("libil2cpp.so");
if (il2cpp) {
    // Player::TakeDamage (通过 Il2CppDumper 获取偏移)
    const takeDamage = il2cpp.add(0x12345678);
    Interceptor.attach(takeDamage, {
        onEnter(args) {
            console.log("TakeDamage called, damage arg:", args[1].toInt32());
            args[1] = ptr(0);  // 伤害改为 0
        },
        onLeave(retval) {
            console.log("TakeDamage returned:", retval);
        }
    });
}

// SSL Pinning 绕过
const SSLSocketFactory = Java.use("javax.net.ssl.SSLSocketFactory");
// ... 覆盖 TrustManager 信任所有证书
```

---

# 十三、完整项目结构

```
CheatProject/
├── CMakeLists.txt
├── README.md
├── external/                    # 第三方库
│   └── imgui/                   # Dear ImGui
├── src/
│   ├── main.cpp                 # DLL 入口
│   ├── pch.h                    # 预编译头
│   ├── memory/
│   │   ├── memory.hpp           # 内存读写封装
│   │   ├── pattern_scan.cpp     # 特征码扫描
│   │   └── pointer_chain.cpp    # 多级指针链
│   ├── hooks/
│   │   ├── detour.hpp           # Inline Hook 类
│   │   ├── present_hook.cpp     # DX Present Hook
│   │   ├── network_hook.cpp     # send/recv Hook
│   │   └── game_functions.cpp   # 游戏逻辑 Hook
│   ├── engine/
│   │   ├── sdk.hpp              # 引擎 SDK 头文件
│   │   ├── entity.hpp           # 实体结构定义
│   │   └── w2s.hpp              # 世界转屏幕
│   ├── features/
│   │   ├── esp.cpp              # 透视 ESP
│   │   ├── aimbot.cpp           # 自瞄
│   │   ├── misc.cpp             # 杂项 (飞天/无后座等)
│   │   └── config.cpp           # 配置保存/加载
│   ├── renderer/
│   │   ├── renderer.cpp         # 渲染初始化
│   │   ├── menu.cpp             # ImGui 菜单 UI
│   │   └── fonts/
│   └── utils/
│       ├── logging.cpp          # 日志
│       ├── xorstr.hpp           # 编译时字符串加密
│       └── math.hpp             # 向量/矩阵运算
├── injector/                    # 独立注入器项目
│   ├── CMakeLists.txt
│   ├── injector.cpp
│   └── manual_map.cpp
└── tests/
    └── test_target.cpp          # 测试用简单程序
```

---

# 十四、开发调试技巧

> 索引：见 SKILL.md 的「章节索引」。
