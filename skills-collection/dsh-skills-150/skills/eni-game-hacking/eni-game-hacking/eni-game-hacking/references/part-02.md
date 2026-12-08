# 分卷 2/4

## 3.4 注入后的第一件事：获取模块地址

```cpp
// DllMain 中
#include <psapi.h>

uintptr_t GetModuleBaseInProcess(const char* moduleName) {
    HMODULE mods[1024];
    DWORD needed;
    HANDLE hProc = GetCurrentProcess();
    if (EnumProcessModules(hProc, mods, sizeof(mods), &needed)) {
        for (DWORD i = 0; i < needed / sizeof(HMODULE); i++) {
            char name[MAX_PATH] = {0};
            GetModuleBaseNameA(hProc, mods[i], name, sizeof(name));
            if (_stricmp(name, moduleName) == 0) {
                return (uintptr_t)mods[i];
            }
        }
    }
    return 0;
}
```

---

# 四、Hook 实战

> Hook 选择：Inline Hook 直接高效；VTable Hook 更隐蔽；硬件断点最难被扫描到。

## 4.1 x64 Inline Hook（带 Trampoline）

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

## 4.2 VTable Hook（比 Inline 更难被扫描到）

```cpp
// Hook 虚表函数: 不改代码，只改函数指针
void* VTableHook(void* object, int index, void* newFunc) {
    // object 的前 8 字节是指向虚表的指针 (x64)
    uintptr_t* vtable = *(uintptr_t**)object;

    DWORD old;
    VirtualProtect(&vtable[index], sizeof(void*), PAGE_READWRITE, &old);
    void* original = (void*)vtable[index];
    vtable[index] = (uintptr_t)newFunc;
    VirtualProtect(&vtable[index], sizeof(void*), old, &old);

    return original;  // 返回原始函数，用于调用
}
```

## 4.3 游戏常用 Hook 目标

| 目标函数 | 从哪里找 | 能做什么 |
|----------|----------|----------|
| `IDXGISwapChain::Present` / `vkQueuePresentKHR` | VTable 索引 8 / 引擎导出 | ESP 渲染入口 |
| `dealDamage` / `TakeDamage` | IDA 字符串 "TakeDamage" 交叉引用 | 伤害倍率/无敌 |
| `send` / `WSASend` | Ws2_32.dll 导出 | 封包拦截/篡改 |
| `GEngine->Tick` / `UGameEngine::Tick` | UE SDK | 每帧执行自定义逻辑 |
| `APlayerController::ProcessPlayerInput` | UE SDK | 输入自动化 |
| `ServerMove` / `ServerFire` | IDA 搜索字符串 "Server" | 封包级修改移动/射击 |
| `UpdateCamera` / `CalcView` | VTable 或字符串 | 视野修改/FOV |
| `CEconItemSchema::GetItemDefinition` (CS) | 引擎已知偏移 | 皮肤修改 |
| `FireBullets` (Source) | NetVars + sig scan | 无扩散/穿墙射击 |

---

# 五、Unity 引擎专项

> Unity 是目前最容易被逆向的引擎之一，尤其是 Mono 后端。

## 5.1 判断 Unity 版本与后端

```
1. 用 DIE 打开 GameAssembly.dll → 看是否有 Unity 签名
2. 检查文件：
   - 存在 Assembly-CSharp.dll  → Mono 后端
   - 存在 global-metadata.dat    → IL2CPP 后端
3. 版本：GameAssembly.dll → 属性 → 详细信息 → 文件版本
```

## 5.2 Unity Mono — 直接出源码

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

## 5.3 Unity IL2CPP — 半原生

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

## 5.4 Unity 关键偏移速查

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

## 6.1 核心数据定位

```cpp
// 两个最关键的全局变量：GObjects 和 GNames

// 方法1: 特征码扫描
// GObjects 的特征: 有一处代码引用 "Failed to find object Class %s.%s"
// GNames 的特征: 有一处代码引用 ByteProperty

// 方法2: SDK Dumper 自动分析
// 用 Dumper-7 (github.com/Encryqed/Dumper-7) 自动生成完整 SDK

// 方法3: GEngine 定位
// 搜索字符串 "Engine" → 交叉引用 → 找到 GEngine 指针
```

## 6.2 UE 对象遍历链

```
GEngine
  └→ GameViewport
       └→ World (UWorld)
            ├→ PersistentLevel (ULevel)
            │    └→ Actors (TArray<AActor*>)
            │         ├→ LocalPlayer → PlayerController → Pawn (本地玩家)
            │         └→ Other Pawn (其他玩家, NPC)
            ├→ GameState (AGameState)
            │    └→ PlayerArray (所有玩家状态)
            └→ OwningGameInstance
                 └→ LocalPlayers
```

```cpp
// 完整遍历 (需要先 Dump SDK)
void EnumeratePlayers() {
    UWorld* World = *GWorld;   // GWorld 是全局指针，需先定位
    if (!World) return;

    UGameInstance* GI = World->OwningGameInstance;
    if (!GI) return;

    for (int i = 0; i < GI->LocalPlayers.Num(); i++) {
        ULocalPlayer* LP = GI->LocalPlayers[i];
        APlayerController* PC = LP->PlayerController;
        APawn* MyPawn = PC->AcknowledgedPawn;
        // 获取本地玩家坐标
        FVector MyLoc = MyPawn->K2_GetActorLocation();
    }

    ULevel* Level = World->PersistentLevel;
    for (int i = 0; i < Level->Actors.Num(); i++) {
        AActor* Actor = Level->Actors[i];
        if (Actor && Actor->IsA(ACharacter::StaticClass())) {
            ACharacter* Char = static_cast<ACharacter*>(Actor);
            FVector Loc = Char->K2_GetActorLocation();
            float Health = Char->Health;
            // ESP: WorldToScreen(Loc) → 绘制
        }
    }
}
```

## 6.3 UE SDK Dump 流程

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

## 7.1 获取 Present 地址

```cpp
// DX11 Hook: 创建临时设备和交换链获取 VTable
void* GetD3D11PresentAddress() {
    // 创建临时窗口和设备
    WNDCLASSEX wc = { sizeof(WNDCLASSEX), CS_CLASSDC, DefWindowProc, 0, 0,
                      GetModuleHandle(nullptr), nullptr, nullptr, nullptr, nullptr,
                      L"TempDX", nullptr };
    RegisterClassEx(&wc);
    HWND hwnd = CreateWindow(L"TempDX", L"", WS_OVERLAPPEDWINDOW,
                             0, 0, 100, 100, nullptr, nullptr, wc.hInstance, nullptr);

    DXGI_SWAP_CHAIN_DESC sd = {};
    sd.BufferCount = 1;
    sd.BufferDesc.Width = 100;
    sd.BufferDesc.Height = 100;
    sd.BufferDesc.Format = DXGI_FORMAT_R8G8B8A8_UNORM;
    sd.BufferDesc.RefreshRate.Numerator = 60;
    sd.BufferDesc.RefreshRate.Denominator = 1;
    sd.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
    sd.OutputWindow = hwnd;
    sd.SampleDesc.Count = 1;
    sd.Windowed = TRUE;

    ID3D11Device* device = nullptr;
    ID3D11DeviceContext* context = nullptr;
    IDXGISwapChain* swapChain = nullptr;

    D3D11CreateDeviceAndSwapChain(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, 0,
                                   nullptr, 0, D3D11_SDK_VERSION, &sd,
                                   &swapChain, &device, nullptr, &context);

    // D3D11 的 Present 在 VTable[8]
    void* present = (*(void***)swapChain)[8];

    // 清理
    swapChain->Release();
    context->Release();
    device->Release();
    DestroyWindow(hwnd);
    UnregisterClass(L"TempDX", wc.hInstance);

    return present;
}
```

## 7.2 ImGui 内部渲染完整框架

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

## 7.3 ESP 绘制实现

```cpp
void RenderESPOverlay() {
    // 获取屏幕尺寸
    ImGuiIO& io = ImGui::GetIO();
    float screenW = io.DisplaySize.x;
    float screenH = io.DisplaySize.y;

    // 获取本地玩家和敌人列表（具体实现取决于引擎）
    Vector3 localPos = GetLocalPlayerPosition();
    auto enemies = GetEnemyList();

    for (const auto& enemy : enemies) {
        if (!enemy.IsValid() || enemy.IsDead()) continue;

        // 转换骨骼坐标到屏幕
        Vector2 headScreen = WorldToScreen(enemy.GetBonePos(BONE_HEAD), g_ViewMatrix, screenW, screenH);
        Vector2 feetScreen  = WorldToScreen(enemy.GetBonePos(BONE_PELVIS), g_ViewMatrix, screenW, screenH);

        if (headScreen.x < 0 || feetScreen.x < 0) continue;

        // 方框大小
        float boxHeight = feetScreen.y - headScreen.y;
        float boxWidth = boxHeight * 0.55f;
        ImVec2 boxMin = { headScreen.x - boxWidth / 2, headScreen.y };
        ImVec2 boxMax = { headScreen.x + boxWidth / 2, headScreen.y + boxHeight };

        ImDrawList* draw = ImGui::GetBackgroundDrawList();

        // 1. 方框 ESP — 按队伍着色
        ImU32 boxColor = enemy.GetTeam() == LOCAL_TEAM ? IM_COL32(0, 255, 0, 200) : IM_COL32(255, 0, 0, 200);
        draw->AddRect(boxMin, boxMax, boxColor, 0.0f, 0, 1.5f);

        // 2. 血条 — 在方框左侧
        float hpRatio = enemy.GetHealth() / enemy.GetMaxHealth();
        float barX = boxMin.x - 6;
        draw->AddRectFilled({ barX, boxMin.y }, { barX + 3, boxMax.y },
                            IM_COL32(0, 0, 0, 150));  // 背景
        draw->AddRectFilled({ barX, boxMin.y + boxHeight * (1 - hpRatio) },
                            { barX + 3, boxMax.y },
                            IM_COL32(0, 255, 0, 255));

        // 3. 距离文字
        float distance = (enemy.GetPosition() - localPos).Length() / 100.0f;
        char buf[64];
        snprintf(buf, sizeof(buf), "%.0fm", distance);
        draw->AddText({ boxMax.x + 2, boxMin.y }, IM_COL32(255, 255, 255, 255), buf);

        // 4. 骨骼 ESP
        DrawSkeleton(draw, enemy, g_ViewMatrix, screenW, screenH);
    }
}

void DrawSkeleton(ImDrawList* draw, const Entity& enemy, ViewMatrix_t matrix, float w, float h) {
    // 常见骨骼连接对 (取决于游戏)
    static const std::pair<int, int> bones[] = {
        {BONE_HEAD, BONE_NECK}, {BONE_NECK, BONE_CHEST},
        {BONE_CHEST, BONE_LEFT_SHOULDER}, {BONE_LEFT_SHOULDER, BONE_LEFT_ELBOW},
        {BONE_LEFT_ELBOW, BONE_LEFT_HAND},
        {BONE_CHEST, BONE_RIGHT_SHOULDER}, {BONE_RIGHT_SHOULDER, BONE_RIGHT_ELBOW},
        {BONE_RIGHT_ELBOW, BONE_RIGHT_HAND},
        {BONE_PELVIS, BONE_LEFT_KNEE}, {BONE_LEFT_KNEE, BONE_LEFT_FOOT},
        {BONE_PELVIS, BONE_RIGHT_KNEE}, {BONE_RIGHT_KNEE, BONE_RIGHT_FOOT},
    };

    for (auto [b1, b2] : bones) {
        Vector2 s1 = WorldToScreen(enemy.GetBonePos(b1), matrix, w, h);
        Vector2 s2 = WorldToScreen(enemy.GetBonePos(b2), matrix, w, h);
        if (s1.x > 0 && s2.x > 0) {
            draw->AddLine({ s1.x, s1.y }, { s2.x, s2.y },
                          IM_COL32(255, 255, 255, 200), 1.0f);
        }
    }
}
```

---

# 八、自瞄 (Aimbot)
