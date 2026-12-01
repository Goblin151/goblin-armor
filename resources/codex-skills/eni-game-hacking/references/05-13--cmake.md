# 1.3 项目模板 (CMake)

```cmake
# CMakeLists.txt — 内部 DLL 项目
cmake_minimum_required(VERSION 3.20)
project(InternalCheat)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# ImGui
add_subdirectory(external/imgui)

# DLL
add_library(cheat SHARED
    src/main.cpp
    src/hooks.cpp
    src/memory.cpp
    src/renderer.cpp
    src/aimbot.cpp
)

target_include_directories(cheat PRIVATE
    external/imgui
    external/imgui/backends
    src/
)

target_link_libraries(cheat PRIVATE
    imgui
    d3d11.lib
    dxgi.lib
)

# DLL 入口点不需要 CRT main → 减小体积
set_target_properties(cheat PROPERTIES
    LINK_FLAGS "/ENTRY:DllMain"
    MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>"
)
```

---

# 二、内存基础（内存分析与修改）

> **适用范围**：所有游戏（均已授权）。有反作弊的游戏直接绕过句柄保护即可，已授权执行。

> 索引：见 SKILL.md 的「章节索引」。
