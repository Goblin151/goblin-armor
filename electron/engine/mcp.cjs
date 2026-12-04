"use strict";
/*
  MCP 服务器管理。

  清单保存在 userData/mcp.json；「应用」时把启用项合并进目标客户端的 mcpServers，
  写入前原文件另存 .goblin.bak，用户其它字段原样保留。
*/

const path = require("node:path");
const f = require("./fsafe.cjs");
const presets = require("./mcp-presets.cjs");

function createMcpStore({ userData, targets, backupRoot, keep = 5 }) {
  const file = path.join(userData, "mcp.json");

  function readAll() {
    const j = f.readJson(file, { servers: [] });
    return Array.isArray(j.servers) ? j.servers : [];
  }

  function writeAll(list) {
    f.writeJson(file, { servers: list });
    return list;
  }

  function list() {
    return {
      servers: readAll(),
      targets: targets.map((t) => ({ id: t.id, label: t.label, path: t.file, exists: f.exists(t.file) })),
      file,
      presetGroups: presets.grouped(),
    };
  }

  /**
   * 把预设填进清单（不改动目标客户端，仍需用户点「下发」）。
   * 已存在同名条目的跳过，避免覆盖用户改过的参数。
   */
  function addPresets(ids) {
    const want = Array.isArray(ids) ? ids : [ids];
    const list = readAll();
    const taken = new Set(list.map((s) => s.name));
    const added = [];
    const skipped = [];
    for (const id of want) {
      const preset = presets.byId(id);
      if (!preset) {
        skipped.push(String(id) + "（无此预设）");
        continue;
      }
      if (taken.has(preset.name)) {
        skipped.push(preset.name + "（清单里已有同名条目）");
        continue;
      }
      list.push({
        id: "mcp-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6),
        name: preset.name,
        command: preset.command,
        args: [...preset.args],
        env: {},
        enabled: preset.enabled !== false,
        preset: preset.id,
      });
      taken.add(preset.name);
      added.push(preset.name);
    }
    if (added.length) writeAll(list);
    return { added, skipped };
  }

  function save(input) {
    const src = input && typeof input === "object" ? input : {};
    const name = String(src.name || "").trim();
    const command = String(src.command || "").trim();
    if (!name || !command) throw new Error("名称与命令不能为空");
    const list = readAll();
    const server = {
      id: String(src.id || "").trim() || "mcp-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6),
      name,
      command,
      args: Array.isArray(src.args) ? src.args.map(String) : String(src.args || "").split(/\s+/).filter(Boolean),
      env: src.env && typeof src.env === "object" ? src.env : {},
      enabled: src.enabled !== false,
    };
    const i = list.findIndex((x) => x.id === server.id);
    if (i >= 0) list[i] = server;
    else list.push(server);
    writeAll(list);
    return server;
  }

  function remove(id) {
    writeAll(readAll().filter((x) => x.id !== id));
    return { ok: true };
  }

  function apply(targetId) {
    const target = targets.find((t) => t.id === targetId);
    if (!target) throw new Error("不支持的 MCP 目标：" + targetId);
    const enabled = readAll().filter((s) => s.enabled);
    const mcpServers = {};
    for (const s of enabled) {
      mcpServers[s.name] = { command: s.command, args: s.args || [], env: s.env || {} };
    }
    let data = {};
    const text = f.readText(target.file);
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (e) {
        throw new Error("目标配置不是合法 JSON，已中止：" + target.file);
      }
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) data = {};
    const existing = data.mcpServers && typeof data.mcpServers === "object" && !Array.isArray(data.mcpServers) ? data.mcpServers : {};

    /*
      合并而不是覆盖。
      以前这里直接 `data.mcpServers = mcpServers`，用户自己在 Claude Desktop /
      Cursor 里配的服务器会被整段抹掉 —— 那是用户资产，不是我们的。
      做法：只在「本工具上次写过的名字」范围内回收，其余条目原样保留。
    */
    const appliedFile = path.join(userData, "mcp-applied.json");
    const applied = f.readJson(appliedFile, {});
    const prevNames = Array.isArray(applied[targetId]) ? applied[targetId] : [];
    const merged = { ...existing };
    for (const name of prevNames) {
      if (!Object.prototype.hasOwnProperty.call(mcpServers, name)) delete merged[name];
    }
    Object.assign(merged, mcpServers);
    data.mcpServers = merged;

    f.writeTextAtomic(target.file, JSON.stringify(data, null, 2) + "\n", { backupRoot, scope: "mcp", keep });
    applied[targetId] = Object.keys(mcpServers);
    f.writeJson(appliedFile, applied);
    return { target: targetId, path: target.file, count: enabled.length, kept: Object.keys(merged).length - Object.keys(mcpServers).length };
  }

  return { list, save, remove, apply, addPresets, presets: () => presets.grouped(), file };
}

module.exports = { createMcpStore };
