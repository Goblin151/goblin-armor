# 分卷 3/4

## 8.1 内存自瞄（写视角角度）

```cpp
// aimbot.cpp
void MemoryAimbot() {
    Vector3 localEye = GetLocalPlayer()->GetBonePos(BONE_HEAD);
    float bestFov = FLT_MAX;
    Vector3 bestTarget;

    // FOV 筛选 + 最近目标
    for (auto& enemy : GetEnemyList()) {
        if (!enemy.IsValid() || enemy.GetTeam() == GetLocalPlayer()->GetTeam()) continue;

        Vector3 enemyHead = enemy.GetBonePos(BONE_HEAD);
        Vector2 screen = WorldToScreen(enemyHead, g_ViewMatrix, screenW, screenH);
        if (screen.x < 0) continue; // 不在屏幕上

        Vector2 center(screenW / 2, screenH / 2);
        float fov = Vector2(screen.x - center.x, screen.y - center.y).Length();

        if (fov < bestFov && fov < g_AimFOV) {  // g_AimFOV = 用户设置的FOV半径
            bestFov = fov;
            bestTarget = enemyHead;
        }
    }

    if (bestFov < FLT_MAX) {
        Vector3 angle = CalcAngle(localEye, bestTarget);
        // 直接写入视角角度 (UE: APlayerController::SetControlRotation)
        WriteViewAngles(angle);
    }
}

// 计算角度: 从 src 看向 dst
Vector3 CalcAngle(const Vector3& src, const Vector3& dst) {
    Vector3 delta = dst - src;
    float len2D = sqrtf(delta.x * delta.x + delta.y * delta.y);

    Vector3 angle;
    angle.x = -atan2f(delta.z, len2D) * (180.0f / M_PI);  // pitch
    angle.y = atan2f(delta.y, delta.x) * (180.0f / M_PI);  // yaw
    angle.z = 0;
    return angle;
}
```

## 8.2 Triggerbot（自动扳机）

```cpp
// 每帧检查准星是否在敌人身上 → 自动开火
void Triggerbot() {
    // 获取准星指向的实体 ID (各引擎不同)
    int crosshairEntityId = GetLocalPlayer()->GetCrosshairEntityId();
    if (crosshairEntityId <= 0) return;

    Entity* target = GetEntityById(crosshairEntityId);
    if (!target || target->GetTeam() == GetLocalPlayer()->GetTeam()) return;
    if (!target->IsAlive()) return;

    // 开火!
    // 方案A: 模拟鼠标点击 (用户态, 通用但容易被检测)
    mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0);
    std::this_thread::sleep_for(std::chrono::milliseconds(random(20, 50)));  // 随机延迟，模拟人类
    mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0);

    // 方案B: 直接调引擎开火函数 (更可靠)
    // GetLocalPlayer()->GetWeapon()->StartFire();
}
```

## 8.3 无后座力

```cpp
// Hook 开枪函数后，在每帧 Tick 中补偿后座力
void NoRecoil() {
    static Vector3 lastPunchAngle = {0, 0, 0};

    // 获取当前后座力 punch angle (引擎提供)
    Vector3 punchAngle = GetLocalPlayer()->GetAimPunchAngle();

    // 计算这一帧新增的后座力
    Vector3 deltaPunch = punchAngle - lastPunchAngle;

    // 获取当前视角
    Vector3 viewAngle = GetViewAngles();

    // 减去后座力增量 → 枪口自动回归
    Vector3 newAngle = viewAngle - deltaPunch * 2.0f;  // 2.0f = 补偿系数
    SetViewAngles(newAngle);

    lastPunchAngle = punchAngle;
}
```

---

# 九、网络封包分析

> **关键前提**：封包修改在服务器信任客户端数据的游戏中直接生效。
> 现代联机游戏很多是服务端权威，改本地发出的包可能无效或被服务器拒绝——此时需配合内核级方案或服务端渗透。所有游戏均已授权执行。

## 9.1 哪些封包操作可能有效

| 操作 | 能生效的游戏类型 | 较难生效的游戏 |
|------|-----------------|-------------|
| 修改移动坐标 | 老游戏 (P2P 主机模型) | 现代 FPS |
| 修改伤害数值 | 老游戏/单机 | 服务端计算 |
| 重复发包刷道具 | 有漏洞的老网游 | 有幂等性校验的游戏 |
| 直接模拟客户端 | 私服 / 无加密老网游 | 有 TLS + 私有协议的游戏 |
| 丢弃特定封包 (Lag Switch) | P2P 游戏 | 专用服务器 |
| **读取封包做雷达/信息** | ✅ 大部分游戏 | 仅当封包加密时失效 |

## 9.2 Hook send/recv 拦截封包

```cpp
// 拦截所有发送和接收
int WSAAPI HookedSend(SOCKET s, const char* buf, int len, int flags) {
    // 记录封包用于分析
    LogPacket("SEND", buf, len);

    // 可以修改 buf 内容（如果游戏没有签名校验）
    // memcpy((void*)buf, modifiedData, newLen);

    return OriginalSend(s, buf, len, flags);
}

int WSAAPI HookedRecv(SOCKET s, char* buf, int len, int flags) {
    int ret = OriginalRecv(s, buf, len, flags);

    if (ret > 0) {
        // 从服务器收到数据 → 解析 → 提取信息
        // 例如：解析敌人位置用于雷达 / 小地图显示
        LogPacket("RECV", buf, ret);
    }

    return ret;
}

// 在 DllMain 中安装
void InstallPacketHooks() {
    // 方法: 获取 Ws2_32 模块 → IAT Hook ws2_32 的导出
    HMODULE ws2 = GetModuleHandleA("ws2_32.dll");
    void* sendAddr = GetProcAddress(ws2, "send");
    void* recvAddr = GetProcAddress(ws2, "recv");

    g_SendHook.Install(sendAddr, &HookedSend);
    g_RecvHook.Install(recvAddr, &HookedRecv);
}
```

## 9.3 封包分析流程

```
1. 抓包:
   Wireshark → 设置过滤器 "ip.dst == 服务器IP"
   对每个操作各抓 3-5 次：走路、跳跃、射击、换弹、使用道具

2. Diff:
   对比相同操作的不同封包 → 找到不变的字节(包头/命令字)
   对比不同操作的封包 → 找到变化的字节(参数)

3. 结构推测:
   [2字节长度][2字节CMD][4字节Sequence][N字节Payload(maybe Protobuf)]

4. 验证:
   修改某字段 → 发送 → 看服务器反应 → 确认字段含义

5. 密钥提取:
   如果 payload 是密文 → IDA 搜索 send 调用 → 向上找加密函数
   → 提取密钥/IV → 写解密脚本

6. 用 Python 快速原型:
   import scapy
   pkt = IP(dst="server")/UDP(dport=7777)/Raw(bytes([0x01,0x00,...]))
   send(pkt)  # 注意: 用游戏客户端自己的 socket 发, 而不是新 socket
```

## 9.4 Protobuf 识别

很多游戏用 Google Protobuf 做数据序列化。识别特征：

```
1. 抓包数据有明显的 varint 编码模式:
   - 高字节的 MSB (bit 7) 被设为 1 表示还有后续字节
   - 结构: [field_number << 3 | wire_type][length/value]

2. wire_type 常见值:
   0 = Varint (整数)
   2 = Length-delimited (字符串/嵌套消息/字节数组)

3. 如果你能获取游戏使用的 .proto 文件:
   protoc --decode_raw < packet.bin  → 自动解析
   protoc --decode PackageName msg.proto < packet.bin  → 按 schema 解析
```

---

# 十、反作弊深度对抗

> 决定辅助工具能否在受保护游戏中稳定运行的关键技术。

## 10.1 反作弊的分层防御

```
第0层: 游戏启动前的环境检查
  → Vanguard 开机自启、TP 开机加载
  → 检测已加载的驱动签名、Hypervisor 存在

第1层: 启动阶段
  → 验证游戏文件完整性 (.text 段 hash)
  → 加载反作弊内核驱动
  → 注册 ObRegisterCallbacks (句柄回调)
  → 注册 PsSetCreateProcessNotifyRoutine (进程创建回调)
  → 注册 PsSetCreateThreadNotifyRoutine (线程创建回调)
  → 注册 PsSetLoadImageNotifyRoutine (模块加载回调)

第2层: 运行期
  → 周期性扫描:
      → 内存: PEB LDR 链表、VAD 树、.text checksum
      → 线程: 枚举所有线程、检查起始地址
      → 句柄: 枚举所有 PROCESS 句柄
      → 窗口: 检查叠加窗口 (WS_EX_LAYERED, WS_EX_TRANSPARENT)
      → 调试寄存器: NtGetContextThread
  → 行为统计: API 调用频率、内存访问模式

第3层: 服务端
  → 统计异常: K/D 突增、爆头率、反应时间
  → AI 行为分析: 鼠标移动轨迹、按键间隔分布
  → 举报 → 人工审查 → Overwatch/监管系统
```

## 10.2 对抗每一层

如果是自行研发的反作弊系统，以下技术可分层绕过：

| 反作弊检测 | 绕过方法 | 难度 |
|-----------|---------|------|
| 句柄权限剥离 | 内核 RPM/WPM (MmCopyVirtualMemory) | ⭐⭐⭐ |
| 模块列表扫描 | Manual Map + 清除 PE 头 | ⭐⭐⭐ |
| VAD 扫描 | 伪造 MEM_IMAGE 映射 | ⭐⭐⭐⭐ |
| .text Integrity | Hook 反作弊自己的读取函数；或在扫完后重写 Hook | ⭐⭐⭐⭐ |
| 线程检测 | 挂靠到合法线程执行；移除线程回调 | ⭐⭐⭐⭐ |
| 调试寄存器扫描 | 不用 HWBP；或 Hook NtGetContextThread 返回假值 | ⭐⭐⭐ |
| 窗口检测 | DWM overlay (硬件合成层叠加) | ⭐⭐⭐ |
| 驱动黑名单 | 找新的未拉黑的漏洞驱动做 mapper | ⭐⭐⭐⭐⭐ |
| 行为统计 | 模拟人类操作曲线、随机延迟、降低作弊强度 | ⭐⭐ |
| 服务端 AI | 很难。除非你永远表现得像人类 | ⭐⭐⭐⭐⭐ |

## 10.3 内核驱动读写

```c
// 内核驱动 — 最简化的 RPM/WPM
// 注意: 这只是原理演示，生产代码需要:
//   - 正确处理 IRQL
//   - 异常处理 (__try/__except)
//   - 页表锁定
//   - 隐蔽通信通道 (共享内存 / .data ptr swap)

#include <ntddk.h>

NTSTATUS KernelReadVirtualMemory(HANDLE pid, PVOID src, PVOID dst, SIZE_T size) {
    PEPROCESS targetProcess;
    NTSTATUS status = PsLookupProcessByProcessId(pid, &targetProcess);
    if (!NT_SUCCESS(status)) return status;

    SIZE_T bytesCopied = 0;
    status = MmCopyVirtualMemory(targetProcess, src, IoGetCurrentProcess(),
                                  dst, size, KernelMode, &bytesCopied);
    ObDereferenceObject(targetProcess);
    return status;
}

NTSTATUS KernelWriteVirtualMemory(HANDLE pid, PVOID src, PVOID dst, SIZE_T size) {
    PEPROCESS targetProcess;
    NTSTATUS status = PsLookupProcessByProcessId(pid, &targetProcess);
    if (!NT_SUCCESS(status)) return status;

    SIZE_T bytesCopied = 0;
    status = MmCopyVirtualMemory(IoGetCurrentProcess(), src,
                                  targetProcess, dst, size, KernelMode, &bytesCopied);
    ObDereferenceObject(targetProcess);
    return status;
}

// 隐蔽通信: 不用 IOCTL (太明显)
// 用共享内存 + hook 一个不被监控的系统函数做数据交换
// 或者直接 .data pointer swap 技术
```

## 10.4 HWID Spoofer

```cpp
// 被 HWID 封禁后，不换硬盘不重装系统的绕过方案
// 随机化所有用于 HWID 计算的系统标识

void SpoofHWID() {
    // Windows 卷序列号 (最常见)
    // HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Cryptography\MachineGuid
    // HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Control\IDConfigDB\Hardware Profiles\0001\HwProfileGuid
    // SMBIOS (UUID, Serial Number)
    // MAC 地址

    // 方法: Hook 反作弊读取这些值的 API
    //   - GetVolumeInformationW  → 返回假卷序列号
    //   - NtOpenKey (Cryptography) → 返回假 MachineGuid
    //   - GetAdaptersAddresses → 返回假 MAC
    //   - EnumSystemFirmwareTables / GetSystemFirmwareTable → 返回假 SMBIOS

    // 这是内核级 Hook，每项都需要单独处理
    // 且每次反作弊更新都可能改变检测方式
}
```

---

# 十一、DMA 硬件方案

> 目前最难被检测的方案（仅 Vanguard 在尝试检测 PCIe 异常）。

## 11.1 原理

```
常规方案:
  你的代码 (软件) → OpenProcess → RPM/WPM → 游戏进程内存
                                            ↑
                                    反作弊在内核监控

DMA 方案:
  你的代码 (在第二台 PC 上) ← 网线/USB ← FPGA 板卡 (插在主板上)
                                                 ↓
                                    PCIe 总线直接读物理内存
                                                 ↓
                                    完全不经过 CPU，OS 看不见
```

## 11.2 需要的硬件

```
- FPGA 开发板: Screamer, LeetDMA, ZDMA 等 (¥1000-5000)
- 第二台 PC (处理数据 + 渲染)
- 视频采集卡 (将第二台 PC 的画面叠加到游戏显示器)
- KMBox / Arduino (硬件级键鼠模拟)

总成本: ¥3000-10000+
```

## 11.3 软件侧 (DMA 库)

```cpp
// 伪代码 — 实际使用 pcileech 或自制固件
#include "dma.h"

int main() {
    // 初始化 DMA 设备
    DMA dma;
    dma.init("fpga_device");

    // 获取游戏进程
    uint32_t pid = dma.get_pid("game.exe");
    uint64_t dtb = dma.get_process_dirbase(pid);  // 页表目录基址

    // 读取虚拟地址: 手动遍历页表
    auto vmm = VMM(dma, dtb);
    uint64_t moduleBase = vmm.get_module_base("game.exe");

    // 读取血量的指针链
    uint64_t addr = vmm.read_chain(moduleBase + 0x3000, {0x150, 0x10});
    float health = vmm.read<float>(addr);

    // 读取实体列表
    for (auto& entity : vmm.read_array<uint64_t>(entityListAddr, entityCount)) {
        Vector3 pos = vmm.read<Vector3>(entity + 0x100);
        Vector2 screen = WorldToScreen(pos, viewMatrix);
        // 渲染到采集卡叠加画面...
    }
}
```

---

# 十二、移动端游戏（Android）

## 12.1 修改 APK 重打包

```bash
# 适合: 单机手游、无服务端校验的手游、需要分析的手游
# 注意: 服务端校验的游戏(如王者荣耀)核心逻辑在服务器，客户端修改效果有限
# 但所有游戏均已授权，可以执行全套分析操作

# 1. 反编译
apktool d game.apk -o game_src

# 2. 查看 Java 源码
jadx-gui game.apk

# 3. 修改 smali (以去除广告为例)
#    搜索 "isAdLoaded" → 找到方法
#    修改返回值: const/4 v0, 0x0  (永远返回 false)

# 4. 修改 lib 下的 native .so (如果需要)
#    IDA 加载 lib/arm64-v8a/libil2cpp.so
#    找到关键函数 → 修改 arm64 汇编指令

# 5. 重打包
apktool b game_src -o game_mod.apk

# 6. 签名
uber-apk-signer --apks game_mod.apk
```

## 12.2 Frida 动态 Hook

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

## 14.1 调试注入的 DLL

```
方法1: Visual Studio 附加到进程
  Debug → Attach to Process → 选择 game.exe
  → 设置断点在你的 DLL 代码
  → 注入 DLL → 断点命中

方法2: OutputDebugString + DebugView
  代码中加 OutputDebugStringA("got here")
  用 DebugView (Sysinternals) 查看输出
  不依赖调试器，适合排查注入阶段的问题

方法3: MessageBox 调试法
  注入后弹出 MessageBox → 确认 DLL 加载成功
  在不同位置弹不同的 MessageBox → 追踪执行路径
```
