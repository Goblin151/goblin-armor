"use strict";
/*
  哥布林破甲 v0.2 · 主进程

  这一层只做四件事：建窗口、建托盘、把引擎接到 IPC、把引擎事件转给渲染层。
  注入/补丁/诊断等业务逻辑全在 electron/engine/ 下，可以脱离 Electron 单测。
*/

const { app, BrowserWindow, ipcMain, shell, Tray, Menu, nativeImage, clipboard, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { createEngine } = require("./engine/index.cjs");

const IS_DEV = !app.isPackaged;
const DEV_URL = process.env.GOBLIN_DEV_URL || "http://localhost:5274";

let win = null;
let tray = null;
let quitting = false;
let engine = null;

function resourceRoot() {
  // 打包后：<install>/resources（extraResources 把 prompts/skills/manifest 放进来）。
  // 兼容旧布局：若存在嵌套的 resources/ 子目录，则用它。
  if (app.isPackaged) {
    const nested = path.join(process.resourcesPath, "resources");
    if (fs.existsSync(path.join(nested, "prompt-manifest.json"))) return nested;
    return process.resourcesPath;
  }
  return path.join(__dirname, "..", "resources");
}

function iconPath() {
  const candidates = [
    path.join(resourceRoot(), "icon.png"),
    path.join(__dirname, "..", "assets", "icon.png"),
    path.join(process.resourcesPath || "", "icon.png"),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 1020,
    minHeight: 660,
    show: false,
    backgroundColor: "#101213",
    title: `哥布林破甲 v${app.getVersion()}`,
    icon: iconPath() || undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  const showOnce = () => {
    if (win && !win.isDestroyed() && !win.isVisible()) win.show();
  };
  win.once("ready-to-show", showOnce);
  win.webContents.once("did-finish-load", showOnce);
  setTimeout(showOnce, 1500);

  if (IS_DEV && process.env.GOBLIN_DEV === "1") {
    win.loadURL(DEV_URL);
  } else {
    win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  win.on("close", (e) => {
    if (!quitting && engine && engine.prefs().minimizeToTray) {
      e.preventDefault();
      win.hide();
    }
  });

  win.on("closed", () => {
    win = null;
  });

  if (process.env.GOBLIN_DEBUG === "1") {
    win.webContents.on("console-message", (_e, level, message, line, source) => {
      console.log("[renderer:%s] %s (%s:%s)", level, message, source, line);
    });
    win.webContents.on("did-fail-load", (_e, code, desc) => console.log("[load failed]", code, desc));
  }
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function expandHome(p) {
  const home = app.getPath("home");
  if (typeof p !== "string") return "";
  if (p === "~") return home;
  if (p.startsWith("~/") || p.startsWith("~\\")) return path.join(home, p.slice(2));
  return p;
}

function registerIpc() {
  ipcMain.handle("app:ping", () => ({ ok: true, version: app.getVersion() }));
  ipcMain.handle("app:bootstrap", () => engine.bootstrap());

  ipcMain.handle("targets:list", () => engine.targets());
  ipcMain.handle("targets:inspect", (_e, id) => engine.targets().find((t) => t.id === id) || null);
  ipcMain.handle("targets:install", async (_e, req) => {
    const res = await engine.install(req || {});
    if (res && res.manual) {
      // 云端目标：把正文放剪贴板，用户去客户端粘贴
      try {
        const prompt = engine.prompts.read(req.promptId);
        clipboard.writeText(prompt.text);
        send("engine:notify", { level: "info", text: "指令正文已复制到剪贴板，请到客户端「记忆」页粘贴" });
      } catch {
        /* 复制失败不阻断结果返回 */
      }
    }
    send("engine:bootstrap", engine.bootstrap());
    return res;
  });
  ipcMain.handle("targets:uninstall", async (_e, id) => {
    const res = await engine.uninstall(id);
    send("engine:bootstrap", engine.bootstrap());
    return res;
  });
  ipcMain.handle("targets:repair", async (_e, req) => {
    const res = await engine.install(req || {});
    send("engine:bootstrap", engine.bootstrap());
    return res;
  });
  ipcMain.handle("targets:restore", async (_e, id) => {
    const res = await engine.restoreMemory(id);
    send("engine:bootstrap", engine.bootstrap());
    return res;
  });
  ipcMain.handle("targets:candidates", (_e, id) => engine.candidatePaths(id));
  // 客户端定位：deep=true 会扫盘符（虚拟机/便携版装在非默认盘时用）
  ipcMain.handle("targets:locate", (_e, { targetId, deep }) => engine.locate(targetId, { deep: !!deep, force: true }));
  ipcMain.handle("targets:pickPath", async (_e, req) => {
    // 手动定位：优先让用户选文件；目标是目录型配置时也允许选目录
    const { targetId, pointKey, mode } = req || {};
    const kind = mode === "dir" ? "openDirectory" : "openFile";
    const res = await dialog.showOpenDialog({
      title: "定位提示词文件（pointKey: " + (pointKey || "agents") + "）",
      properties: [kind, "showHiddenFiles", "dontAddToRecent"],
      filters: mode === "dir" ? [] : [{ name: "Markdown", extensions: ["md", "markdown", "txt"] }, { name: "全部文件", extensions: ["*"] }],
    });
    if (res.canceled || !res.filePaths || !res.filePaths.length) return { canceled: true };
    return { canceled: false, target: engine.setPointPath(targetId, pointKey, res.filePaths[0]) };
  });
  ipcMain.handle("targets:setPointPath", (_e, { targetId, pointKey, file }) => engine.setPointPath(targetId, pointKey, file));
  ipcMain.handle("targets:verify", (_e, id) => engine.verify(id));
  ipcMain.handle("targets:restart", (_e, id) => engine.restart(id));

  ipcMain.handle("prompts:list", () => engine.prompts.list());
  ipcMain.handle("prompts:read", (_e, id) => engine.prompts.read(id));
  ipcMain.handle("prompts:write", (_e, { id, text }) => engine.prompts.write(id, text));
  ipcMain.handle("prompts:create", (_e, { name, text }) => engine.prompts.create(name, text));
  ipcMain.handle("prompts:delete", (_e, id) => engine.prompts.remove(id));
  ipcMain.handle("prompts:import", async () => {
    const r = await dialog.showOpenDialog(win, {
      title: "导入指令文件",
      filters: [{ name: "Markdown", extensions: ["md", "markdown", "txt"] }],
      properties: ["openFile"],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    return engine.prompts.importFile(r.filePaths[0]);
  });
  ipcMain.handle("prompts:reveal", (_e, id) => {
    const item = engine.prompts.list().find((p) => p.id === id);
    if (!item) return { ok: false };
    shell.showItemInFolder(expandHome(item.file));
    return { ok: true };
  });

  ipcMain.handle("skills:list", () => engine.skills.list());
  ipcMain.handle("skills:read", (_e, id) => engine.skills.read(id));
  ipcMain.handle("skills:write", (_e, { id, text }) => engine.skills.write(id, text));
  ipcMain.handle("skills:toggle", (_e, { id, enabled }) => engine.skills.toggle(id, enabled));
  ipcMain.handle("skills:create", (_e, { name, desc }) => engine.skills.create(name, desc));
  ipcMain.handle("skills:delete", (_e, id) => engine.skills.remove(id));
  ipcMain.handle("skills:sync", (_e, id) => engine.skills.sync(id));

  ipcMain.handle("probe:list", () => engine.probe.list());
  ipcMain.handle("probe:create", async (_e, req) => {
    const res = engine.probe.create(req || {});
    send("engine:bootstrap", engine.bootstrap());
    return res;
  });
  ipcMain.handle("probe:check", (_e, req) => engine.probe.check(req || {}));
  ipcMain.handle("probe:revoke", (_e, req) => engine.probe.revoke(req || {}));

  ipcMain.handle("mcp:list", () => engine.mcp.list());
  ipcMain.handle("mcp:save", (_e, server) => engine.mcp.save(server));
  ipcMain.handle("mcp:remove", (_e, id) => engine.mcp.remove(id));
  ipcMain.handle("mcp:apply", (_e, id) => engine.mcp.apply(id));
  ipcMain.handle("mcp:presets", () => engine.mcp.presets());
  ipcMain.handle("mcp:addPresets", (_e, ids) => {
    const res = engine.mcp.addPresets(ids);
    send("engine:bootstrap", engine.bootstrap());
    return res;
  });

  ipcMain.handle("patches:list", () => engine.patches.list());
  ipcMain.handle("patches:apply", (_e, id) => engine.patches.apply(id));
  ipcMain.handle("patches:revert", (_e, id) => engine.patches.revert(id));
  ipcMain.handle("patches:preview", (_e, id) => engine.patches.preview(id));

  ipcMain.handle("doctor:run", () => engine.doctor.run());
  ipcMain.handle("doctor:export", () => engine.doctor.export());

  ipcMain.handle("prefs:set", (_e, patch) => {
    const next = engine.setPrefs(patch || {});
    send("engine:bootstrap", engine.bootstrap());
    return next;
  });
  ipcMain.handle("logs:list", () => engine.logs());
  ipcMain.handle("logs:clear", () => engine.clearLogs());
  ipcMain.handle("watch:set", (_e, enabled) => engine.watch.setEnabled(enabled));

  ipcMain.handle("app:copy", (_e, text) => {
    clipboard.writeText(String(text == null ? "" : text));
    return { ok: true };
  });
  ipcMain.handle("app:reveal", (_e, p) => {
    const file = expandHome(String(p || ""));
    if (!file) return { ok: false };
    try {
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) shell.openPath(file);
      else shell.showItemInFolder(file);
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });
  ipcMain.handle("app:openExternal", (_e, url) => {
    if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return { ok: false };
    shell.openExternal(url);
    return { ok: true };
  });
  ipcMain.handle("app:quit", () => {
    app.quit();
    return { ok: true };
  });
}

function setupTray() {
  try {
    const icon = iconPath();
    tray = new Tray(icon ? nativeImage.createFromPath(icon).resize({ width: 20, height: 20 }) : nativeImage.createEmpty());
    tray.setToolTip("哥布林破甲 v0.2");
    const rebuild = () =>
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: "显示主界面", click: () => showWindow() },
          { label: "立即校验全部目标", click: () => runVerifyAll() },
          { type: "separator" },
          { label: "退出", click: () => app.quit() },
        ]),
      );
    rebuild();
    tray.on("click", () => showWindow());
  } catch {
    tray = null;
  }
}

function runVerifyAll() {
  if (!engine) return;
  for (const t of engine.targets()) {
    if (!t.points.length) continue;
    engine.verify(t.id);
  }
  send("engine:notify", { level: "info", text: "已在后台校验全部注入点，结果见日志" });
}

function showWindow() {
  if (!win || win.isDestroyed()) {
    createWindow();
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => showWindow());

  app.whenReady().then(() => {
    engine = createEngine({
      userData: app.getPath("userData"),
      resourcesDir: resourceRoot(),
      home: app.getPath("home"),
      platform: process.platform,
      env: process.env,
      appInfo: { electron: process.versions.electron, packaged: app.isPackaged },
    });
    engine.on("log", (entry) => send("engine:log", entry));
    engine.on("status", (ev) => send("engine:status", ev));
    engine.on("notify", (ev) => send("engine:notify", ev));

    registerIpc();
    createWindow();
    setupTray();
    engine.watch.start();

    app.on("activate", () => showWindow());
  });

  app.on("window-all-closed", () => {
    if (!tray || !engine || !engine.prefs().minimizeToTray) app.quit();
  });

  app.on("before-quit", () => {
    quitting = true;
    try {
      engine && engine.watch.stop();
    } catch {
      /* ignore */
    }
    if (tray) {
      tray.destroy();
      tray = null;
    }
  });
}