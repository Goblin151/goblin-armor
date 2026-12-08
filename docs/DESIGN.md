# 视觉规范（DESIGN.md）

2026-12-08 重写。目标是**少而准**：字号只留必要台阶，颜色只走语义名，动效只给两档曲线。
参考来源：[Radix Colors 12 阶用法](https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale)、
[shadcn/ui 的语义 token 规则](https://github.com/compozy/compozy/blob/29a238c398df7ce14da0e8c35d142dd78d73f9a5/.agents/skills/shadcn/references/patterns.md)、
Linear / Raycast 的「单一字族 + 克制台阶」密度做法。

## 1. 颜色：只写语义名

组件里禁止出现 `#hex`、`rgb()` 或 `bg-white` 这类具体色值，一律引用语义 token：

| 语义 token | 用途 | 对应旧名 |
|---|---|---|
| `--surface-app` | 页面底色 | `--bg-0` |
| `--surface-raised` | 卡片 / 面板 | `--bg-1` |
| `--surface-sunken` | 内凹区（代码块、表格底） | 新增 |
| `--surface-hover` | 悬停 | `--bg-2` |
| `--surface-active` | 按下 / 选中行 | `--bg-3` |
| `--surface-selected` | 选中态（accent 混 14%） | 新增 |
| `--border-subtle` | 分隔线 | `--line` |
| `--border-strong` | 输入框 / 有交互的边框 | `--line-strong` |
| `--text-high` | 标题、主要信息 | `--text-0` |
| `--text-mid` | 正文 | `--text-1` |
| `--text-low` | 说明、占位 | `--text-2` |
| `--accent` / `--accent-ink` | 品牌色 / 其上的文字 | 同名 |
| `--focus` | 焦点环 | 新增 |

旧名全部保留为别名，**组件不改也能跑**；新代码只用语义名。

### 对比度（实测，WCAG AA 4.5:1）

| | 深色 bg0 | 浅色 bg0 |
|---|---|---|
| text-high | 16.6 | 15.3 |
| text-mid | 11.0 | 7.6 |
| text-low | 6.7 | 5.0 |
| accent | 10.5 | **5.4**（原 3.2，已压暗 `#1f9d5c → #147a46`） |

## 2. 字号：6 级台阶

```
11  角标 / 极弱信息        --fs-11
12  标签 / 表格头          --fs-12
13  次要正文               --fs-13
14  正文默认               --fs-14
15  长文正文               --fs-15
16  小标题                 --fs-16
20 / 26 / 34  区块标题 / 页面标题 / 大数字
```

- 行高按用途分：UI 1.45、正文 1.6、标题 1.2–1.25
- 字距：UI 文本 `-0.006em`，标题 `-0.018em`，全大写标签 `+0.04em`
- 数字（计数、体积、字符数）用 `font-variant-numeric: tabular-nums`，避免刷新跳动

## 3. 圆角与层级

圆角 `6 / 8 / 10 / 14 / 18 / pill`——chrome 集中在 6–10，卡片 14，弹层 18。

z 轴统一走 token，禁止组件写 `9999`：

```
--z-sticky 10 / --z-rail 20 / --z-topbar 30 / --z-dropdown 40
--z-overlay 50 / --z-modal 60 / --z-toast 70
```

## 4. 动效

```
--dur-fast 120ms（悬停、颜色） / --dur 160ms（默认） / --dur-slow 240ms（进出场）
--ease       cubic-bezier(.2,.8,.2,1)     通用
--ease-out   cubic-bezier(.16,1,.3,1)     进场（快出慢停）
```

`prefers-reduced-motion: reduce` 时全部降到 0.01ms。

## 5. 可访问性

- 键盘焦点统一 `--focus-w` 环 + `--focus-offset`，鼠标点击不显示（`:focus:not(:focus-visible)`）
- 正文对比度 ≥ 4.5:1，实测见上表
- 不用颜色单独表达状态：状态点 + 文字标签同时给

## 6. 密度

`data-density="compact"` 时：卡片内边距 20→14，行高 40→32，间距 20→14，字号 13→12.5。

## 7. 检查清单（改 UI 前过一遍）

- [ ] 有没有写死色值？
- [ ] 字号是否只用了 token 里的台阶？
- [ ] 数字是否等宽？
- [ ] 焦点环是否可见（Tab 键走一遍）？
- [ ] 深浅两套主题都看过？
- [ ] `prefers-reduced-motion` 下还有没有动画？
