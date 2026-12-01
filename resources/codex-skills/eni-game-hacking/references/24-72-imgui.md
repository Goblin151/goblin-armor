# 7.2 ImGui 内部渲染完整框架

```cpp
// renderer.cpp
#include "imgui.h"
#include "imgui_impl_dx11.h"
#include "imgui_impl_win32.h"
#include <d3d11.h>

// 全局状态
static bool g_Initialized = false;
static ID3D11Device* g_pDevice = nullptr;
static ID3D11DeviceContext* g_pContext = nullptr;
static ID3D11RenderTargetView* g_pRTV = nullptr;
static DetourHook g_PresentHook;

// Present Hook
HRESULT STDMETHODCALLTYPE HookedPresent(IDXGISwapChain* pSwapChain, UINT SyncInterval, UINT Flags) {
    if (!g_Initialized) {
        // 获取设备和上下文用于 ImGui 初始化
        pSwapChain->GetDevice(__uuidof(ID3D11Device), (void**)&g_pDevice);
        g_pDevice->GetImmediateContext(&g_pContext);

        // 获取渲染目标
        ID3D11Texture2D* pBackBuffer = nullptr;
        pSwapChain->GetBuffer(0, __uuidof(ID3D11Texture2D), (void**)&pBackBuffer);
        g_pDevice->CreateRenderTargetView(pBackBuffer, nullptr, &g_pRTV);
        pBackBuffer->Release();

        // 获取窗口句柄 (用于 Win32 输入)
        DXGI_SWAP_CHAIN_DESC sd;
        pSwapChain->GetDesc(&sd);

        // 初始化 ImGui
        ImGui::CreateContext();
        ImGui_ImplWin32_Init(sd.OutputWindow);
        ImGui_ImplDX11_Init(g_pDevice, g_pContext);
        ImGui::StyleColorsDark();

        g_Initialized = true;
    }

    // === 渲染 ESP ===
    ImGui_ImplDX11_NewFrame();
    ImGui_ImplWin32_NewFrame();
    ImGui::NewFrame();

    // 在这里绘制所有 ESP 元素 (见 7.3)
    RenderESPOverlay();

    ImGui::Render();

    g_pContext->OMSetRenderTargets(1, &g_pRTV, nullptr);
    ImGui_ImplDX11_RenderDrawData(ImGui::GetDrawData());

    // 调用原始 Present
    return g_PresentHook.GetOriginal<decltype(&HookedPresent)>()(pSwapChain, SyncInterval, Flags);
}
```

> 索引：见 SKILL.md 的「章节索引」。
