# 12. 悬浮窗、driver、纯内存注入判定

不要把“没看到悬浮窗/刷入动画”直接判为 ELF 失败。

分类：

```text
WebView 配置前端：assets/index.html + JS Bridge，只负责配置。
Java 状态提示窗：WindowManager + TextView，只显示启动/完成提示。
游戏内功能菜单：Canvas/SurfaceView/GLSurfaceView/Overlay Service/native draw loop。
纯内存注入：root 打开 /proc/<pid>/mem，按模块基址写补丁。
driver 链：insmod/modprobe、.ko、/dev/*、sysfs/procfs、Magisk/KernelSU、ioctl。
```

静态搜索：

```text
SYSTEM_ALERT_WINDOW WindowManager TYPE_APPLICATION_OVERLAY TYPE_PHONE addView removeView TextView
Service overlay Canvas SurfaceView GLSurfaceView OpenGL setOnTouchListener
/proc/%d/mem pwrite process_vm_writev ptrace libUE4.so maps cmdline pidof
insmod modprobe .ko /dev/ ioctl sysfs magisk ksu
```

判定：

```text
TextView + WindowManager.addView
  -> 状态提示窗，不是功能菜单。

/proc/<pid>/mem + maps + pwrite
  -> 纯内存注入，不存在传统 driver 刷入过程。

.ko / insmod / ioctl / /dev 节点
  -> 进入 driver 链分析。
```

> 索引：见 SKILL.md 的「章节索引」。
