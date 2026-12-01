"use strict";
/*
  MCP 服务器管理。

  清单保存在 userData/mcp.json；「应用」时把启用项合并进目标客户端的 mcpServers，
  写入前原文件另存 .goblin.bak，用户其它字段原样保留。
*/

const path = require("node:path");
const f = require("./fsafe.cjs");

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
    };
  }

  function save(input) {
    const name = String((input && input.name) || "").trim();
    const command = String((input && input.command) || "").trim();
    if (!name || !command) throw new Error("名称与命令不能为空");
    const list = readAll();
    const server = {
      id: String((input && input.id) || "").trim() || "mcp-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6),
      name,
      command,
      args: Array.isArray(input.args) ? input.args.map(String) : String(input.args || "").split(/\s+/).filter(Boolean),
      env: input.env && typeof input.env === "object" ? input.env : {},
      enabled: input.enabled !== false,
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
    data.mcpServers = mcpServers;
    f.writeTextAtomic(target.file, JSON.stringify(data, null, 2) + "\n", { backupRoot, scope: "mcp", keep });
    return { target: targetId, path: target.file, count: enabled.length };
  }

  return { list, save, remove, apply, file };
}

module.exports = { createMcpStore };
