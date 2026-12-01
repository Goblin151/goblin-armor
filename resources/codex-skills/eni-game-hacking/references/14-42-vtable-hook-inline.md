# 4.2 VTable Hook（比 Inline 更难被扫描到）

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

> 索引：见 SKILL.md 的「章节索引」。
