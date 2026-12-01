# 10.4 HWID Spoofer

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

> 索引：见 SKILL.md 的「章节索引」。
