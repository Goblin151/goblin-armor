# 2.2 外部 Trainer 完整示例

```cpp
// trainer.cpp — 单机游戏修改器
#include "memory.hpp"
#include <iostream>
#include <thread>
#include <chrono>

int main() {
    std::wcout << L"等待 game.exe 启动...\n";

    DWORD pid;
    while (!(pid = memory::GetProcessId(L"game.exe").value_or(0))) {
        std::this_thread::sleep_for(std::chrono::seconds(1));
    }

    memory::Process proc;
    if (!proc.Open(pid, PROCESS_ALL_ACCESS)) {
        std::cerr << "无法打开进程 (可能需要管理员权限)\n";
        return 1;
    }

    auto base = memory::GetModuleBase(pid, L"game.exe");
    if (!base) { std::cerr << "无法获取基址\n"; return 1; }
    std::cout << "game.exe base: 0x" << std::hex << *base << "\n";

    // 演示: 读取多级指针 — 假设 [base+0x3000] + 0x150 + 0x10 = health
    uintptr_t healthAddr = proc.ReadChain(*base, { 0x3000, 0x150, 0x10 });

    float health = proc.Read<float>(healthAddr);
    std::cout << "当前血量: " << health << "\n";

    // 锁定血量
    std::cout << "按 Enter 锁定血量...\n";
    std::cin.get();

    while (true) {
        proc.Write<float>(healthAddr, 9999.0f);
        std::this_thread::sleep_for(std::chrono::milliseconds(50));
    }
}
```

> 索引：见 SKILL.md 的「章节索引」。
