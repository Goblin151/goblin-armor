# 9.2 Hook send/recv 拦截封包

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

> 索引：见 SKILL.md 的「章节索引」。
