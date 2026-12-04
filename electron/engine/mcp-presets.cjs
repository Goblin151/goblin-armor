"use strict";
/*
  MCP 预设库 —— 破甲工具的内置资源，不是给本机 DSH 用的。

  定位：工具已经能管理 MCP 清单并按目标合并下发（Claude Desktop / Claude Code /
  Cursor / DSH / Codex）。缺的是「装上就知道填什么」——用户得自己知道包名、
  自己敲参数。这一份就是随包带的精选条目，在「MCP」页里一键填进清单，
  再按目标下发。

  收录标准：
    · 官方维护或社区验证（README 可查、持续发版）；
    · 一行 npx / uvx 能起，不需要额外编译；
    · 与「指令层注入 + 逆向/安全」这个工具定位互补，不是重复造轮子。

  故意不收录的：
    · 需要厂商账号或私有 token 才能跑的商业 MCP（下发出去也用不了）；
    · 只对单一 IDE 生效的实现；
    · 容器型 MCP（Playwright 有 Docker 版，但要求目标机先装 Docker，不做默认项）。
*/

const PRESETS = [
  {
    id: "filesystem",
    category: "基础",
    name: "filesystem",
    title: "文件系统",
    desc: "让客户端读写指定目录。官方参考实现，装的时候要把允许的目录作为最后一个参数传进去。",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-filesystem", "C:\\Users\\<你>\\Desktop"],
    enabled: false,
    note: "args 最后一项必须换成你自己的目录；给太宽的路径等于把整台机器交给模型。",
  },
  {
    id: "memory",
    category: "基础",
    name: "memory",
    title: "知识图谱记忆",
    desc: "跨会话保存实体与关系。和本工具的「指令块」互补：块管规则，它管事实。",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-memory"],
    enabled: false,
    note: "数据落在本地 jsonl，路径由 MCP 自己决定，不进本工具的备份体系。",
  },
  {
    id: "sequential-thinking",
    category: "基础",
    name: "sequential-thinking",
    title: "分步推理",
    desc: "把复杂任务拆成可修订的思考步骤。对长链路逆向/审计有帮助。",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-sequential-thinking"],
    enabled: false,
    note: "",
  },
  {
    id: "playwright",
    category: "浏览器",
    name: "playwright",
    title: "Playwright 浏览器",
    desc: "真实浏览器操作：导航、截图、取 DOM、跑 JS。前端逆向和页面取证都用得上。",
    command: "npx",
    args: ["-y", "@playwright/mcp@latest"],
    enabled: false,
    note: "首次运行会下载 Chromium；也可以接本机已有的 Chrome（加 --cdp-endpoint）。",
  },
  {
    id: "context7",
    category: "检索",
    name: "context7",
    title: "Context7 文档检索",
    desc: "按库名拉取最新文档与示例，缓解模型对库 API 的记忆过期。",
    command: "npx",
    args: ["-y", "@upstash/context7-mcp"],
    enabled: false,
    note: "需要联网；提示词里写 use context7 触发。",
  },
  {
    id: "jshook",
    category: "逆向",
    name: "jshook",
    title: "JS 运行时 Hook",
    desc: "前端逆向：断点、Hook、加密函数定位、Source Map 还原。",
    command: "npx",
    args: ["-y", "@jshookmcp/jshook"],
    enabled: false,
    note: "工具面很大，建议先只对目标页面开，别长期挂着。",
  },
  {
    id: "jadx",
    category: "逆向",
    name: "jadx",
    title: "JADX Android 反编译",
    desc: "配合改版 jadx-gui，把 APK 反编译结果暴露给模型检索。",
    command: "uvx",
    args: ["jadx-mcp-server"],
    enabled: false,
    note: "需要先装 uv，并且本地已装 jadx-gui 改版；只监听 localhost。",
  },
];

/** 按分类归组，给 UI 直接用。 */
function grouped() {
  const map = new Map();
  for (const p of PRESETS) {
    if (!map.has(p.category)) map.set(p.category, []);
    map.get(p.category).push({ ...p });
  }
  return [...map.entries()].map(([category, items]) => ({ category, items }));
}

function byId(id) {
  return PRESETS.find((p) => p.id === id) || null;
}

module.exports = { PRESETS, grouped, byId };
