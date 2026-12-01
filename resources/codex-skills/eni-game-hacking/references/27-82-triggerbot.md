# 8.2 Triggerbot（自动扳机）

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

> 索引：见 SKILL.md 的「章节索引」。
