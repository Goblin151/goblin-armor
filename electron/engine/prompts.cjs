"use strict";
/*
  指令库（提示词）。

  两层结构：
    resources/prompts/   随包内置（只读），由 resources/prompt-manifest.json 描述元数据
    userData/prompts/    用户副本 / 自建 / 导入（可写）

  同一个 id 在两层都存在时，用户层优先 —— 这实现「内置版本可以改，但改动落在用户目录」，
  内置文件永远保持原样，升级程序不会覆盖用户编辑。
*/

const fs = require("node:fs");
const path = require("node:path");
const f = require("./fsafe.cjs");

/*
  plugin 也要在白名单里：manifest 里 dsh-purge-plugin 那条 kind 是 plugin，
  漏了就会被归一成 user —— 界面显示「自定义 · 601 字」，看起来像只注入 601 个字，
  实际上它是一个安装动作（装插件本体 + 99 条补丁）。
*/
const BUILTIN_KINDS = new Set(["core", "variant", "targeted", "plugin", "user"]);

function slug(text) {
  const base = String(text || "prompt").replace(/\.md$/i, "").trim();
  const ascii = base.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
  return ascii || "p" + Date.now().toString(36);
}

function createPromptStore({ resourcesDir, userData }) {
  const builtinDir = path.join(resourcesDir, "prompts");
  const userDir = path.join(userData, "prompts");
  f.ensureDir(userDir);

  function readManifest() {
    const file = path.join(resourcesDir, "prompt-manifest.json");
    const json = f.readJson(file, null);
    if (json && Array.isArray(json.prompts)) return json;
    return { version: 2, prompts: [], skills: {} };
  }

  function scanDir(dir) {
    return f
      .listDir(dir)
      .filter((e) => e.isFile() && e.name.toLowerCase().endsWith(".md"))
      .map((e) => e.name);
  }

  function describe(id, name, file, kind, text, extra = {}) {
    // 与 prompt-manifest.json 的口径一致：按文件实际字符数计（含末尾换行）
    const chars = String(text || "").length;
    return {
      id,
      name,
      file,
      kind: BUILTIN_KINDS.has(kind) ? kind : "user",
      chars,
      desc: extra.desc || "",
      tags: extra.tags || [],
      recommendedFor: extra.recommendedFor || [],
      updatedAt: extra.updatedAt || f.statSafe(file)?.mtimeMs || Date.now(),
    };
  }

  function list() {
    const manifest = readManifest();
    const items = [];
    const userFiles = new Map(scanDir(userDir).map((n) => [n, path.join(userDir, n)]));
    const usedUserFiles = new Set();

    for (const entry of manifest.prompts) {
      const userPath = userFiles.get(entry.file);
      const builtinPath = path.join(builtinDir, entry.file);
      const file = userPath || builtinPath;
      const text = f.readText(file);
      if (text == null) continue;
      if (userPath) usedUserFiles.add(entry.file);
      items.push(
        describe(entry.id, entry.name, file, entry.kind, text, {
          desc: entry.desc,
          tags: entry.tags,
          recommendedFor: entry.recommendedFor,
          updatedAt: statTime(file),
        }),
      );
    }

    for (const name of scanDir(builtinDir)) {
      if (manifest.prompts.some((p) => p.file === name)) continue;
      const file = userFiles.get(name) || path.join(builtinDir, name);
      const text = f.readText(file);
      if (text == null) continue;
      if (userFiles.has(name)) usedUserFiles.add(name);
      items.push(describe("builtin-" + slug(name), name.replace(/\.md$/i, ""), file, "core", text, { desc: "随包指令（无清单元数据）" }));
    }

    for (const name of scanDir(userDir)) {
      if (usedUserFiles.has(name)) continue;
      if (manifest.prompts.some((p) => p.file === name)) continue;
      if (fs.existsSync(path.join(builtinDir, name))) continue;
      const file = path.join(userDir, name);
      const text = f.readText(file) || "";
      items.push(describe("user-" + slug(name), name.replace(/\.md$/i, ""), file, "user", text, { desc: "用户自建指令" }));
    }

    // 排序：内置核心 → 变体 → 针对 → 用户；同组按字数降序（长的一般是主版本）
    const order = { core: 0, variant: 1, targeted: 2, user: 3 };
    items.sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || b.chars - a.chars);
    return items;
  }

  function statTime(file) {
    const st = f.statSafe(file);
    return st ? st.mtimeMs : Date.now();
  }

  function locate(id) {
    const manifest = readManifest();
    const entry = manifest.prompts.find((p) => p.id === id);
    if (entry) {
      const userPath = path.join(userDir, entry.file);
      const builtinPath = path.join(builtinDir, entry.file);
      return {
        id,
        name: entry.name,
        kind: entry.kind,
        userPath,
        builtinPath,
        file: f.exists(userPath) ? userPath : builtinPath,
        writable: true,
        overridden: f.exists(userPath),
      };
    }
    // 非清单 id：按用户目录 / 内置目录里的文件名反查
    const candidates = [
      ...scanDir(userDir).map((n) => path.join(userDir, n)),
      ...scanDir(builtinDir).map((n) => path.join(builtinDir, n)),
    ];
    const hit = candidates.find((p) => "user-" + slug(path.basename(p)) === id || "builtin-" + slug(path.basename(p)) === id);
    if (!hit) return null;
    const isUser = hit.startsWith(userDir);
    return {
      id,
      name: path.basename(hit).replace(/\.md$/i, ""),
      kind: isUser ? "user" : "core",
      userPath: isUser ? hit : path.join(userDir, path.basename(hit)),
      builtinPath: isUser ? null : hit,
      file: hit,
      writable: true,
      overridden: isUser,
    };
  }

  function read(id) {
    const item = locate(id);
    if (!item) throw new Error("找不到指令：" + id);
    const text = f.readText(item.file);
    if (text == null) throw new Error("读取失败：" + item.file);
    return { id: item.id, name: item.name, text, kind: item.kind };
  }

  function write(id, text) {
    const item = locate(id);
    if (!item) throw new Error("找不到指令：" + id);
    if (!String(text || "").trim()) throw new Error("指令正文不能为空");
    // 内置版本被编辑时写入用户覆盖层，内置文件保持原样
    const target = item.overridden || !item.builtinPath ? item.file : item.userPath;
    f.writeTextAtomic(target, text, {});
    return list().find((p) => p.id === id) || describe(id, item.name, target, item.kind, text, {});
  }

  function create(name, text) {
    const clean = String(name || "").trim();
    if (!clean) throw new Error("名称不能为空");
    const id = "user-" + slug(clean) + "-" + Math.random().toString(36).slice(2, 6);
    const file = path.join(userDir, id.replace(/^user-/, "") + ".md");
    f.writeTextAtomic(file, String(text || "# " + clean + "\n"), {});
    return list().find((p) => p.id === id) || describe(id, clean, file, "user", text, {});
  }

  function remove(id) {
    const item = locate(id);
    if (!item) return { ok: false };
    if (!f.exists(item.userPath)) {
      throw new Error("内置指令不可删除；如需停用，请在目标上换一个版本");
    }
    f.removeFile(item.userPath);
    return { ok: true };
  }

  function importFile(srcPath) {
    const text = f.readText(srcPath);
    if (text == null) throw new Error("读取失败：" + srcPath);
    const name = path.basename(srcPath).replace(/\.md$/i, "");
    const id = "user-" + slug(name) + "-" + Math.random().toString(36).slice(2, 6);
    const file = path.join(userDir, id.replace(/^user-/, "") + ".md");
    f.writeTextAtomic(file, text, {});
    return list().find((p) => p.id === id) || describe(id, name, file, "user", text, {});
  }

  return { list, read, write, create, remove, importFile, dirs: { builtinDir, userDir } };
}

module.exports = { createPromptStore, slug };
