# 4.1 x64 Inline Hook（带 Trampoline）

```cpp
// hook.hpp
#pragma once
#include <Windows.h>
#include <cstring>
#include <vector>

class DetourHook {
    BYTE*   m_target  = nullptr;
    BYTE*   m_trampoline = nullptr;  // 原始函数(打补丁后可安全调用)
    BYTE    m_originalBytes[14] = {};  // 保存原始 14 字节
    size_t  m_patchSize = 14;

public:
    // 安装 Hook: target → detour
    bool Install(void* target, void* detour) {
        m_target = (BYTE*)target;
        DWORD old;

        // 1. 保存原始字节
        if (!VirtualProtect(m_target, m_patchSize, PAGE_EXECUTE_READWRITE, &old)) return false;
        memcpy(m_originalBytes, m_target, m_patchSize);

        // 2. 分配 Trampoline
        m_trampoline = (BYTE*)VirtualAlloc(nullptr, 32, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
        if (!m_trampoline) { VirtualProtect(m_target, m_patchSize, old, &old); return false; }

        // 3. 构造 Trampoline: [原始14字节] + [mov rax, 原始函数+14; jmp rax]
        memcpy(m_trampoline, m_originalBytes, m_patchSize);
        BYTE* afterOriginal = m_target + m_patchSize;
        m_trampoline[m_patchSize + 0] = 0x48; m_trampoline[m_patchSize + 1] = 0xB8;   // mov rax,
        *(BYTE**)(&m_trampoline[m_patchSize + 2]) = afterOriginal;
        m_trampoline[m_patchSize + 10] = 0xFF; m_trampoline[m_patchSize + 11] = 0xE0;  // jmp rax

        // 4. 写入跳转到 Hook: mov rax, detour; jmp rax
        BYTE jmp[14] = {};
        jmp[0] = 0x48; jmp[1] = 0xB8;
        *(BYTE**)(&jmp[2]) = detour;
        jmp[10] = 0xFF; jmp[11] = 0xE0;
        memcpy(m_target, jmp, sizeof(jmp));

        VirtualProtect(m_target, m_patchSize, old, &old);
        return true;
    }

    // 移除 Hook
    void Remove() {
        if (!m_target) return;
        DWORD old;
        VirtualProtect(m_target, m_patchSize, PAGE_EXECUTE_READWRITE, &old);
        memcpy(m_target, m_originalBytes, m_patchSize);
        VirtualProtect(m_target, m_patchSize, old, &old);
        if (m_trampoline) VirtualFree(m_trampoline, 0, MEM_RELEASE);
    }

    // 获取可安全调用的原始函数指针
    template<typename T>
    T GetOriginal() { return reinterpret_cast<T>(m_trampoline); }
};
```

**实际使用**：

```cpp
// hooks.cpp
#include "hook.hpp"

// Hook Present 做渲染
using Present_t = HRESULT(STDMETHODCALLTYPE*)(IDXGISwapChain*, UINT, UINT);
Present_t OriginalPresent = nullptr;

DetourHook g_PresentHook;

HRESULT STDMETHODCALLTYPE HookedPresent(IDXGISwapChain* swapChain, UINT syncInterval, UINT flags) {
    // 在这里渲染 ESP overlay
    RenderESP();

    // 调用原始 Present
    return g_PresentHook.GetOriginal<Present_t>()(swapChain, syncInterval, flags);
}

void InstallHooks() {
    // 获取 IDXGISwapChain::Present 地址（见 七、ESP 章节）
    void* presentAddr = GetPresentAddress();
    g_PresentHook.Install(presentAddr, &HookedPresent);
    OriginalPresent = g_PresentHook.GetOriginal<Present_t>();
}
```

> 索引：见 SKILL.md 的「章节索引」。
