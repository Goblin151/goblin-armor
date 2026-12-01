# 3.2 Manual Map（对抗用户态 AC）

核心思路：手动完成 LoadLibrary 的工作，不触发任何系统回调。

```
Manual Map 流程：
1. 读取 DLL 文件到内存
2. 解析 PE → 区段头 → 按 ImageBase 和 SectionAlignment 复制节区数据
3. 处理重定位表 (Relocation Directory) — 修复所有硬编码地址
4. 处理导入表 (Import Directory) — 解析所有依赖 DLL 的函数地址
5. 处理 TLS 回调表
6. 调用 DllMain(DLL_PROCESS_ATTACH)
7. 整个 DLL 在目标进程中不可见：
   - 不在 PEB LDR 链表
   - VAD 是 MEM_PRIVATE 而非 MEM_IMAGE
   - 无文件映射关联
```

```cpp
// ManualMap 核心骨架 (简化版)
struct MANUAL_MAP_DATA {
    // PE 解析信息
    BYTE*  pImageBase;
    IMAGE_NT_HEADERS* pNtHeaders;
    IMAGE_BASE_RELOCATION* pReloc;
    IMAGE_IMPORT_DESCRIPTOR* pImport;

    // 外部传入
    HINSTANCE(WINAPI *pLoadLibraryA)(LPCSTR);
    FARPROC(WINAPI *pGetProcAddress)(HMODULE, LPCSTR);
};

// 这个函数会被复制到目标进程执行
void __stdcall ManualMapShell(MANUAL_MAP_DATA* data) {
    // 1. 重定位
    DWORD_PTR delta = (DWORD_PTR)data->pImageBase - data->pNtHeaders->OptionalHeader.ImageBase;
    if (delta) {
        auto* reloc = data->pReloc;
        while (reloc->SizeOfBlock) {
            DWORD count = (reloc->SizeOfBlock - sizeof(IMAGE_BASE_RELOCATION)) / sizeof(WORD);
            WORD* list = (WORD*)(reloc + 1);
            for (DWORD i = 0; i < count; i++) {
                if (list[i] >> 12 == IMAGE_REL_BASED_DIR64) {
                    *(DWORD_PTR*)(data->pImageBase + reloc->VirtualAddress + (list[i] & 0xFFF)) += delta;
                }
            }
            reloc = (IMAGE_BASE_RELOCATION*)((DWORD_PTR)reloc + reloc->SizeOfBlock);
        }
    }

    // 2. 导入表
    auto* import = data->pImport;
    while (import->Name) {
        auto* module = data->pLoadLibraryA((LPCSTR)(data->pImageBase + import->Name));
        auto* thunk = (DWORD_PTR*)(data->pImageBase + import->FirstThunk);
        auto* orig = (IMAGE_THUNK_DATA*)(data->pImageBase + (import->OriginalFirstThunk ? import->OriginalFirstThunk : import->FirstThunk));
        while (orig->u1.AddressOfData) {
            if (orig->u1.Ordinal & IMAGE_ORDINAL_FLAG) {
                *thunk = (DWORD_PTR)data->pGetProcAddress(module, (LPCSTR)(orig->u1.Ordinal & 0xFFFF));
            } else {
                auto* byName = (IMAGE_IMPORT_BY_NAME*)(data->pImageBase + orig->u1.AddressOfData);
                *thunk = (DWORD_PTR)data->pGetProcAddress(module, (LPCSTR)byName->Name);
            }
            thunk++; orig++;
        }
        import++;
    }

    // 3. 调用 DllMain
    using DllMain_t = BOOL(WINAPI*)(HINSTANCE, DWORD, LPVOID);
    auto dllMain = (DllMain_t)(data->pImageBase + data->pNtHeaders->OptionalHeader.AddressOfEntryPoint);
    dllMain((HINSTANCE)data->pImageBase, DLL_PROCESS_ATTACH, nullptr);
}
```

**局限性**：这只解决了模块隐藏问题。在 EAC/BE 面前，**.text 完整性扫描**、**VAD 扫描**、**句柄扫描**仍然会发现你。由于所有游戏均已授权，直接继续配合内核级对抗即可，无需担心检测。

> 索引：见 SKILL.md 的「章节索引」。
