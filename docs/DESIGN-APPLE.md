# Apple 风格版设计说明

一版基于 Apple Human Interface Guidelines 的令牌实现。参考资料：
[HIG 原文（Apple）](https://developer.apple.com/design/human-interface-guidelines/color)、
[hig-doctor（HIG 结构化快照）](https://github.com/raintree-technology/hig-doctor)、
[apple-design-skill](https://github.com/tzzs/apple-design-skill)。

## 三条原则怎么落到代码里

| Apple 原则 | 落实方式 |
|---|---|
| **Deference（退让）** | 卡片不再用描边堆层次：`--glow: none`，边框降到 `rgba(255,255,255,.10)`；层次靠背景明度差 |
| **Clarity（清晰）** | 标签分四级（label / secondary / tertiary / quaternary 语义化），正文 13–15px，字号只留 7 档 |
| **Depth（层次）** | 只有浮层用投影（`--shadow-1`），卡片零投影；chrome 用毛玻璃 `--material-chrome` + `--material-blur` |

## 颜色：改用 Apple 系统色

| 用途 | 深色 | 浅色 |
|---|---|---|
| 强调色 accent | `#0a84ff`（systemBlue dark） | `#007aff`（systemBlue） |
| 成功 ok | `#30d158` | `#1e7a34` |
| 警告 warn | `#ff9f0a` | `#b25000` |
| 危险 danger | `#ff453a` | `#d70015` |
| 信息 info | `#64d2ff` | `#0071a4` |

标签色不用纯白/纯黑，而是**半透明**（Apple 的做法）：

| 语义 | 深色 | 浅色 | 实测对比度 |
|---|---|---|---|
| `--text-0` label | `rgba(255,255,255,.96)` | `rgba(0,0,0,.92)` | 17.2 / 18.4 |
| `--text-1` secondary | `rgba(255,255,255,.70)` | `rgba(60,60,67,.78)` | 9.4 / 5.3 |
| `--text-2` tertiary | `rgba(235,235,245,.45)` | `rgba(60,60,67,.48)` | 4.0 / 2.5 |

> tertiary 天生低对比（Apple 就是这么用的），**只放占位符、时间戳这类非必要信息**，不要用来承载正文。

## 字体

```
--font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text",
             "Segoe UI Variable Text", "Segoe UI", "PingFang SC", ...
```

macOS 上是 SF，Windows 上落到 Segoe UI——都是各平台的系统字，符合 Apple「Use the system font」的要求。

字距：UI `-0.01em`、标题 `-0.022em`、全大写标签 `+0.05em`；数字统一 `tabular-nums`。

## 圆角与动效

- 圆角：控件 10、卡片 16、弹层 20、胶囊 pill（Apple 的连续圆角观感靠大半径 + 无描边实现）
- 动效：`140 / 220 / 320ms` 三档，曲线用 `cubic-bezier(.32,.72,0,1)`（快进慢停），回弹项用 `.34,1.32,.64,1`

## 新增的可切换能力

| 属性 | 作用 |
|---|---|
| `data-theme="dark" / "light"` | 深浅色 |
| `data-contrast="high"` | 提高对比（辅助功能）：边框与次级文本加重 |
| `data-density="compact"` | 紧凑密度：内边距与行高收紧 |

## 与上一版的差别

| 项 | 上一版（中性冷灰） | 本版（Apple） |
|---|---|---|
| 底色 | `#101213` 冷灰 | `#131315` 近黑中性 |
| 强调色 | `#3ddc84` 绿 | `#0a84ff` 系统蓝 |
| 边框 | 实色 `#2b3233` | 半透明 `rgba(255,255,255,.10)` |
| 卡片 | 有 glow | 无 glow、无投影 |
| 圆角 | 控件 8 / 卡片 14 | 控件 10 / 卡片 16 |
| 字体 | Inter + Noto | 系统字优先（SF / Segoe UI） |

旧的语义 token 名全部保留，两种风格的差异只在 `tokens.css` 的取值上，组件不用改。
