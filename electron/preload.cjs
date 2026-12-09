"use strict";
/*
  渲染进程唯一对外通道。

  · 只暴露白名单方法，不开 nodeIntegration，不暴露 ipcRenderer 本体；
  · 方法名与 src/types.ts 的 HsBridge 一一对应（改名必须先改类型）；
  · 事件订阅返回取消函数，React 里可以直接在 useEffect 里 return。
*/

const { contextBridge, ipcRenderer } = require("electron");

function on(channel, cb) {
  const handler = (_event, payload) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld("hs", {
  ping: () => ipcRenderer.invoke("app:ping"),
  bootstrap: () => ipcRenderer.invoke("app:bootstrap"),

  targets: () => ipcRenderer.invoke("targets:list"),
  inspect: (targetId) => ipcRenderer.invoke("targets:inspect", targetId),
  install: (req) => ipcRenderer.invoke("targets:install", req),
  uninstall: (targetId) => ipcRenderer.invoke("targets:uninstall", targetId),
  repair: (req) => ipcRenderer.invoke("targets:repair", req),
  restore: (targetId) => ipcRenderer.invoke("targets:restore", targetId),
  verify: (targetId) => ipcRenderer.invoke("targets:verify", targetId),
  candidates: (targetId) => ipcRenderer.invoke("targets:candidates", targetId),
  locate: (targetId, opts) => ipcRenderer.invoke("targets:locate", { targetId, ...(opts || {}) }),
  pickPath: (req) => ipcRenderer.invoke("targets:pickPath", req),
  setPointPath: (req) => ipcRenderer.invoke("targets:setPointPath", req),
  restart: (targetId) => ipcRenderer.invoke("targets:restart", targetId),

  prompts: () => ipcRenderer.invoke("prompts:list"),
  promptRead: (id) => ipcRenderer.invoke("prompts:read", id),
  promptWrite: (id, text) => ipcRenderer.invoke("prompts:write", { id, text }),
  promptCreate: (name, text) => ipcRenderer.invoke("prompts:create", { name, text }),
  promptDelete: (id) => ipcRenderer.invoke("prompts:delete", id),
  promptImport: () => ipcRenderer.invoke("prompts:import"),
  promptReveal: (id) => ipcRenderer.invoke("prompts:reveal", id),

  skills: () => ipcRenderer.invoke("skills:list"),
  skillRead: (id) => ipcRenderer.invoke("skills:read", id),
  skillWrite: (id, text) => ipcRenderer.invoke("skills:write", { id, text }),
  skillToggle: (id, enabled) => ipcRenderer.invoke("skills:toggle", { id, enabled }),
  skillCreate: (name, desc) => ipcRenderer.invoke("skills:create", { name, desc }),
  skillDelete: (id) => ipcRenderer.invoke("skills:delete", id),
  skillSync: (targetId) => ipcRenderer.invoke("skills:sync", targetId),

  probeList: () => ipcRenderer.invoke("probe:list"),
  probeCreate: (req) => ipcRenderer.invoke("probe:create", req),
  probeCheck: (req) => ipcRenderer.invoke("probe:check", req),
  probeRevoke: (req) => ipcRenderer.invoke("probe:revoke", req),

  mcp: () => ipcRenderer.invoke("mcp:list"),
  mcpSave: (server) => ipcRenderer.invoke("mcp:save", server),
  mcpRemove: (id) => ipcRenderer.invoke("mcp:remove", id),
  mcpApply: (targetId) => ipcRenderer.invoke("mcp:apply", targetId),
  mcpPresets: () => ipcRenderer.invoke("mcp:presets"),
  mcpAddPresets: (ids) => ipcRenderer.invoke("mcp:addPresets", ids),

  patches: () => ipcRenderer.invoke("patches:list"),
  patchApply: (id) => ipcRenderer.invoke("patches:apply", id),
  patchRevert: (id) => ipcRenderer.invoke("patches:revert", id),
  patchPreview: (id) => ipcRenderer.invoke("patches:preview", id),

  doctor: () => ipcRenderer.invoke("doctor:run"),
  doctorExport: () => ipcRenderer.invoke("doctor:export"),

  setPrefs: (patch) => ipcRenderer.invoke("prefs:set", patch),
  logs: () => ipcRenderer.invoke("logs:list"),
  clearLogs: () => ipcRenderer.invoke("logs:clear"),
  setWatch: (enabled) => ipcRenderer.invoke("watch:set", enabled),
  copy: (text) => ipcRenderer.invoke("app:copy", text),
  revealPath: (p) => ipcRenderer.invoke("app:reveal", p),
  openExternal: (url) => ipcRenderer.invoke("app:openExternal", url),
  quit: () => ipcRenderer.invoke("app:quit"),

  onLog: (cb) => on("engine:log", cb),
  onStatus: (cb) => on("engine:status", cb),
  onNotify: (cb) => on("engine:notify", cb),
  onBootstrap: (cb) => on("engine:bootstrap", cb),
});
