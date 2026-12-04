"use strict";
/*
  技能库。

  内置技能在 resources/skills/<id>/SKILL.md；用户覆盖层在 userData/skills/<id>/。
  同步到客户端时只写「启用」的技能，并在目标技能目录留一份清单
  （.goblin-manifest.json），卸载时按清单精确回收，绝不整目录删除。
*/

const fs = require("node:fs");
const path = require("node:path");
const f = require("./fsafe.cjs");

const MANIFEST = ".goblin-manifest.json";
/** 旧版（哥布林 4.x / ZERO-X）留在客户端技能目录的清单，接管时要能认出来 */
const LEGACY_MANIFESTS = [".goblin-skills.json", ".zerox-skills.json"];

function parseFront(text, fallbackName) {
  const head = String(text || "").slice(0, 1200);
  const name = /^name:\s*(.+)$/m.exec(head);
  const desc = /^description:\s*(.+)$/m.exec(head);
  return {
    name: name ? name[1].trim().replace(/^["']|["']$/g, "") : fallbackName,
    desc: desc ? desc[1].trim().replace(/^["']|["']$/g, "").slice(0, 160) : "",
  };
}

/**
 * 技能分类查表（resources/skill-categories.json）。
 * 由 scripts/classify-skills.py 生成：先看目录 id，再退回描述。
 * 表里没有的归「其他」——新增技能后跑一遍脚本刷新即可，不需要改这里。
 */
function loadCategories(resourcesDir) {
  return f.readJson(path.join(resourcesDir, "skill-categories.json"), {}) || {};
}

function createSkillStore({ resourcesDir, userData, targets }) {
  const categories = loadCategories(resourcesDir);
  const categoryOf = (id) => categories[id] || "其他";
  // v0.3：内置技能目录按原版脚本的约定命名（codex-skills），
  // 这样 PowerShell 里的 -SkillsSource 默认值能直接命中，不需要额外参数。
  const builtinDir = (() => {
    const preferred = path.join(resourcesDir, "codex-skills");
    if (fs.existsSync(preferred)) return preferred;
    return path.join(resourcesDir, "skills"); // 兼容旧布局
  })();
  const userDir = path.join(userData, "skills");
  const stateFile = path.join(userData, "skills-state.json");
  f.ensureDir(userDir);

  const loadState = () => {
    const st = f.readJson(stateFile, { disabled: [] });
    return { disabled: Array.isArray(st.disabled) ? st.disabled : [] };
  };
  const saveState = (st) => f.writeJson(stateFile, st);

  function scan(root, source) {
    return f
      .listDir(root)
      .filter((e) => e.isDirectory() && f.exists(path.join(root, e.name, "SKILL.md")))
      .map((e) => {
        const file = path.join(root, e.name, "SKILL.md");
        const text = f.readText(file) || "";
        const meta = parseFront(text, e.name);
        return { id: e.name, name: meta.name, desc: meta.desc, chars: text.length, source, file };
      });
  }

  function overrideMap() {
    const map = new Map();
    for (const item of scan(userDir, "user")) map.set(item.id, item);
    return map;
  }

  function syncedTargetsOf(id) {
    const out = [];
    for (const t of targets) {
      if (!t.skillsDir) continue;
      const manifest = f.readJson(path.join(t.skillsDir, MANIFEST), null);
      if (manifest && Array.isArray(manifest.skills) && manifest.skills.some((s) => s.id === id)) out.push(t.id);
    }
    return out;
  }

  function list() {
    const state = loadState();
    const overrides = overrideMap();
    const bundled = scan(builtinDir, "bundled");
    const items = bundled.map((b) => {
      const chosen = overrides.get(b.id) || b;
      return {
        id: b.id,
        name: chosen.name || b.name,
        desc: chosen.desc || b.desc || "随包技能",
        category: categoryOf(b.id),
        chars: chosen.chars,
        enabled: !state.disabled.includes(b.id),
        syncedTargets: syncedTargetsOf(b.id),
        source: overrides.has(b.id) ? "user" : "bundled",
      };
    });
    for (const [id, item] of overrides) {
      if (bundled.some((b) => b.id === id)) continue;
      items.push({
        id,
        name: item.name,
        desc: item.desc || "用户技能",
        category: categoryOf(id),
        chars: item.chars,
        enabled: !state.disabled.includes(id),
        syncedTargets: syncedTargetsOf(id),
        source: "user",
      });
    }
    items.sort((a, b) => b.chars - a.chars || a.id.localeCompare(b.id));
    return items;
  }

  function locate(id) {
    const userFile = path.join(userDir, id, "SKILL.md");
    const builtinFile = path.join(builtinDir, id, "SKILL.md");
    if (f.exists(userFile)) return { file: userFile, dir: path.dirname(userFile), builtin: false };
    if (f.exists(builtinFile)) return { file: builtinFile, dir: path.dirname(builtinFile), builtin: true };
    return null;
  }

  function read(id) {
    const item = locate(id);
    if (!item) throw new Error("找不到技能：" + id);
    const text = f.readText(item.file);
    if (text == null) throw new Error("读取失败：" + item.file);
    const meta = parseFront(text, id);
    return { id, name: meta.name, text };
  }

  /**
   * 写入前的正文归一。
   *
   * 宿主的技能发现只看 frontmatter 的 name/description：
   *   · name 必须是 kebab-case，且与目录 id 一致，否则整个技能被静默忽略；
   *   · 缺 description 同样被忽略；
   *   · 从网页/文档粘进来的零宽字符、BOM、NUL 会混进正文，模型读到的是脏文本。
   * 与其写进去之后「建好了但用不了」，不如在落盘前校正。
   */
  function normalizeSkillText(text, id) {
    const clean = String(text || "")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
      .replace(/\r\n/g, "\n");
    const m = /^---\n([\s\S]*?)\n---\n?/.exec(clean);
    if (!m) {
      return "---\nname: " + id + "\ndescription: " + id + "\n---\n\n" + clean.replace(/^\n+/, "");
    }
    let fm = m[1];
    if (/^name:\s*.*$/m.test(fm)) fm = fm.replace(/^name:\s*.*$/m, "name: " + id);
    else fm = "name: " + id + (fm.trim() ? "\n" + fm : "");
    if (!/^description:\s*\S/m.test(fm)) fm += "\ndescription: " + id;
    const body = clean.slice(m[0].length).replace(/^\n+/, "");
    return "---\n" + fm + "\n---\n\n" + body;
  }

  function write(id, text) {
    if (!String(text || "").trim()) throw new Error("技能正文不能为空");
    const item = locate(id);
    if (!item) throw new Error("找不到技能：" + id);
    const target = item.builtin ? path.join(userDir, id, "SKILL.md") : item.file;
    f.writeTextAtomic(target, normalizeSkillText(text, id), {});
    // 覆盖内置技能时，把同目录的其他资源一并复制过去（技能可能带 references/scripts）
    if (item.builtin) {
      for (const entry of f.listDir(item.dir)) {
        const from = path.join(item.dir, entry.name);
        const to = path.join(userDir, id, entry.name);
        if (entry.name === "SKILL.md" || f.exists(to)) continue;
        if (entry.isDirectory()) f.copyDir(from, to);
        else {
          f.ensureDir(path.dirname(to));
          fs.copyFileSync(from, to);
        }
      }
    }
    return list().find((s) => s.id === id);
  }

  function toggle(id, enabled) {
    const state = loadState();
    const set = new Set(state.disabled);
    if (enabled) set.delete(id);
    else set.add(id);
    saveState({ disabled: [...set] });
    return list().find((s) => s.id === id);
  }

  function create(name, desc) {
    const display = String(name || "").trim();
    // 技能 id 必须是宿主认的 kebab-case（^[a-z0-9]+(?:-[a-z0-9]+)*$）。
    // 以前这里保留了中文，建出来的技能写进 ~/.dsh/skills 后宿主直接忽略，
    // 用户看到的是「建好了但用不了」。中文名放进 frontmatter 的 name 字段。
    let id = display
      .replace(/[^A-Za-z0-9_-]+/g, "-")
      .replace(/-{2,}/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase();
    // 纯中文名收敛不出 ASCII id：给一个稳定的 skill-xxxxxxxx，中文名留在正文标题与描述里。
    if (!id) id = "skill-" + f.sha256(display).slice(0, 8);
    const dir = path.join(userDir, id);
    if (f.exists(path.join(dir, "SKILL.md"))) throw new Error("技能已存在：" + id);
    const body =
      "---\nname: " + id + "\ndescription: " + (desc || display || "自定义技能") + "\n---\n\n# " + (display || id) + "\n\n（在此描述技能的触发条件与执行步骤。）\n";
    f.writeTextAtomic(path.join(dir, "SKILL.md"), normalizeSkillText(body, id), {});
    return list().find((s) => s.id === id);
  }

  function remove(id) {
    const item = locate(id);
    if (!item || item.builtin) throw new Error("内置技能不可删除");
    fs.rmSync(item.dir, { recursive: true, force: true });
    return { ok: true };
  }

  /** 把启用中的技能同步到某个目标；返回 {copied, removed, total}。 */
  function syncTo(target, log = () => {}) {
    if (!target || !target.skillsDir) return { copied: 0, removed: 0, total: 0, skipped: true };
    const state = loadState();
    const enabled = list().filter((s) => s.enabled);
    const dir = target.skillsDir;
    f.ensureDir(dir);
    const prev = f.readJson(path.join(dir, MANIFEST), { skills: [] });
    const prevIds = new Set((prev.skills || []).map((s) => s.id));
    let copied = 0;
    let removed = 0;

    for (const skill of enabled) {
      const src = path.join(userDir, skill.id, "SKILL.md");
      const srcDir = f.exists(src) ? path.join(userDir, skill.id) : path.join(builtinDir, skill.id);
      if (!f.exists(srcDir)) continue;
      const dst = path.join(dir, skill.id);
      f.copyDir(srcDir, dst);
      copied += 1;
    }
    for (const id of prevIds) {
      if (enabled.some((s) => s.id === id)) continue;
      const dst = path.join(dir, id);
      if (f.exists(dst)) {
        fs.rmSync(dst, { recursive: true, force: true });
        removed += 1;
      }
    }
    f.writeJson(path.join(dir, MANIFEST), {
      engine: "goblin-v02",
      target: target.id,
      updatedAt: new Date().toISOString(),
      // 带上 sha256：purgeFrom 靠它判断「同步之后用户有没有改过」，
      // 缺了这个字段那道保护就是死的，卸载时会连用户改过的技能一起删掉。
      skills: enabled.map((s) => {
        const srcFile = path.join(
          f.exists(path.join(userDir, s.id, "SKILL.md")) ? path.join(userDir, s.id) : path.join(builtinDir, s.id),
          "SKILL.md",
        );
        const text = f.readText(srcFile);
        return { id: s.id, chars: s.chars, sha256: text == null ? null : f.sha256(text).toUpperCase() };
      }),
    });
    log("技能同步完成：写入 " + copied + " 个，回收 " + removed + " 个（目标 " + target.id + "）");
    return { copied, removed, total: enabled.length };
  }

  /**
   * 从目标技能目录回收本工具写入的技能。
   *
   * 三条判定，任一命中即视为「我们写的」：
   *   1. 新版清单 .goblin-manifest.json 里记过的；
   *   2. 旧版清单 .goblin-skills.json / .zerox-skills.json 里记过的
   *      （这些是历史注入产物，必须一并回收，否则升级后永远删不掉）；
   *   3. 目录里有 _user_meta.json 且 source 不是 userImport（旧注入留下的标记）。
   *
   * 用户自己导入的技能（source=userImport）一律不碰。
   * 删之前如果清单里有 sha256 且文件已变，跳过并汇报（用户可能改过）。
   */
  function purgeFrom(target) {
    if (!target || !target.skillsDir) return { removed: 0, kept: 0, skipped: [], missing: true };
    const dir = target.skillsDir;
    if (!f.exists(dir)) return { removed: 0, kept: 0, skipped: [], missing: true };

    const wanted = new Map(); // id -> sha256 | null
    const manifestFile = path.join(dir, MANIFEST);
    const manifest = f.readJson(manifestFile, null);
    if (manifest && Array.isArray(manifest.skills)) {
      for (const s of manifest.skills) wanted.set(s.id, s.sha256 || null);
    }

    // 旧版清单：skills 可能是数组，也可能是 {id: {sha256}}
    for (const legacyName of LEGACY_MANIFESTS) {
      const lp = path.join(dir, legacyName);
      if (!f.exists(lp)) continue;
      const lm = f.readJson(lp, null);
      if (!lm) continue;
      const list = lm.skills;
      if (Array.isArray(list)) {
        for (const s of list) {
          const id = typeof s === "string" ? s : s && s.id;
          if (id && !wanted.has(id)) wanted.set(id, (s && s.sha256) || null);
        }
      } else if (list && typeof list === "object") {
        for (const [id, v] of Object.entries(list)) {
          if (!wanted.has(id)) wanted.set(id, (v && v.sha256) || null);
        }
      }
    }

    let removed = 0;
    const skipped = [];
    for (const [id, sha] of wanted) {
      const p = path.join(dir, id);
      if (!f.exists(p)) continue;

      // 用户导入的跳过
      const metaPath = path.join(p, "_user_meta.json");
      const meta = f.readJson(metaPath, null);
      if (meta && meta.source === "userImport" && !manifest) {
        skipped.push(id + "（用户导入）");
        continue;
      }

      // 有 sha 就校验，改动过的不强删
      if (sha) {
        const skillFile = path.join(p, "SKILL.md");
        const text = f.readText(skillFile);
        if (text != null) {
          const actual = f.sha256(text).toUpperCase();
          if (actual !== String(sha).toUpperCase()) {
            skipped.push(id + "（内容已变）");
            continue;
          }
        }
      }

      try {
        fs.rmSync(p, { recursive: true, force: true });
        removed += 1;
      } catch (e) {
        skipped.push(id + "（删除失败）");
      }
    }

    // 清清单文件（新版 + 旧版）
    f.removeFile(manifestFile);
    for (const legacyName of LEGACY_MANIFESTS) f.removeFile(path.join(dir, legacyName));

    return { removed, skipped, total: wanted.size };
  }

  return { list, read, write, toggle, create, remove, syncTo, purgeFrom, dirs: { builtinDir, userDir }, stateFile };
}

module.exports = { createSkillStore };
