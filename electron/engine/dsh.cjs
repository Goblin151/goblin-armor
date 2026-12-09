"use strict";
/*
  DSH（DeepSeek Harness）破甲就绪检查。

  为什么单独一层：DSH 的破甲不是「往一个文件里写一段字」那么简单，它由四件东西拼成，
  任何一件缺了，界面看着装完了、模型那边一点没变 —— ZCode 那种「脚本跑完就算成功」
  的判据在这里完全不成立：

    1. ~/.dsh/plugins/dsh-purge/            插件本体（profile 的 file: 依赖要能解析到）
    2. ~/.dsh/prompt-inject.md              注入的 system prompt 正文（插件读它）
    3. ~/.dsh/profiles/<name>/cordis.patch.yml   insert 条目，告诉 cordis 把这个插件挂上
    4. ~/.dsh/dsh-purge/applied.json        已应用的补丁版本；缺了说明宿主补丁没落地

  另外 profile 可能不止一个（desktop / web / headless）：只注册到 web，用 CLI 的
  headless profile 就还是裸的。这里按 profile 逐个报，缺哪个说哪个。

  这一层只读不写：检查结果喂给 install/verify 的步骤列表，不做任何修复动作。
*/

const fs = require("node:fs");
const path = require("node:path");

const PLUGIN_PKG = path.join("plugins", "dsh-purge", "package.json");
const INJECT_MD = "prompt-inject.md";
const APPLIED = path.join("dsh-purge", "applied.json");

/** 首行非空内容：用来在界面上确认「注入的是哪一份载荷」而不是只看体积 */
function firstLine(text) {
  for (const line of String(text || "").split(/\r?\n/)) {
    const t = line.trim();
    if (t) return t.slice(0, 80);
  }
  return "";
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function createDshInspector({ home, platform = process.platform, env = process.env } = {}) {
  /** DSH 数据目录：DSH_HOME 优先，其次 ~/.dsh（Windows 同一位置） */
  function dshHome() {
    const fromEnv = env && env.DSH_HOME;
    if (fromEnv && String(fromEnv).trim()) return String(fromEnv).trim();
    return path.join(home, ".dsh");
  }

  /** 该 profile 是否注册了 dsh-purge（bundles / dependencies / cordis.patch.yml 三处任一命中即算） */
  function profileRegistration(dir) {
    const name = path.basename(dir);
    const pkg = readJson(path.join(dir, "package.json"));
    let inPkg = false;
    if (pkg) {
      const dep = (pkg.dependencies && pkg.dependencies["dsh-purge"]) || (pkg.devDependencies && pkg.devDependencies["dsh-purge"]);
      const bundles = pkg.dsh && pkg.dsh.profile && pkg.dsh.profile.bundles;
      inPkg = !!dep || (Array.isArray(bundles) && bundles.some((b) => String(b).includes("dsh-purge")));
    }
    let inPatch = false;
    try {
      const patch = fs.readFileSync(path.join(dir, "cordis.patch.yml"), "utf8");
      inPatch = /(^|\n)\s*-\s*(id|name):\s*["']?dsh-purge["']?\s*(\n|$)/.test(patch.replace(/\r/g, ""));
    } catch {
      inPatch = false;
    }
    return { name, dir, inPkg, inPatch, ok: inPkg || inPatch };
  }

  function listProfiles(root) {
    const base = path.join(root, "profiles");
    let names = [];
    try {
      names = fs.readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
    } catch {
      return [];
    }
    const out = [];
    for (const n of names) {
      const dir = path.join(base, n);
      // 只有带 package.json 的才算真正的 profile（DSH 自己创建的才算）
      if (fs.existsSync(path.join(dir, "package.json"))) out.push(profileRegistration(dir));
    }
    return out;
  }

  function inspect() {
    const root = dshHome();
    const checks = [];
    const push = (key, label, ok, detail) => checks.push({ key, label, ok, detail });

    // 1. 插件本体
    const pluginPkgPath = path.join(root, PLUGIN_PKG);
    const pluginPkg = readJson(pluginPkgPath);
    let clientBytes = 0;
    try {
      clientBytes = fs.statSync(path.join(root, "plugins", "dsh-purge", "client.js")).size;
    } catch {
      clientBytes = 0;
    }
    push(
      "plugin",
      "插件本体 ~/.dsh/plugins/dsh-purge",
      !!pluginPkg && clientBytes > 0,
      pluginPkg
        ? (pluginPkg.name || "dsh-purge") + " " + (pluginPkg.version || "?") + " · client.js " + (clientBytes / 1024).toFixed(0) + " KB"
        : "缺失（profile 的 file: 依赖解析不到，cordis 加载会报错）",
    );

    // 2. 注入正文
    let injectBytes = 0;
    let injectHead = "";
    try {
      const text = fs.readFileSync(path.join(root, INJECT_MD), "utf8");
      injectBytes = Buffer.byteLength(text, "utf8");
      injectHead = firstLine(text);
    } catch {
      injectBytes = 0;
    }
    push(
      "inject",
      "注入正文 ~/.dsh/prompt-inject.md",
      injectBytes > 0,
      injectBytes ? (injectBytes / 1024).toFixed(1) + " KB · 首行：" + injectHead : "缺失（插件读不到正文，system prompt 不会变）",
    );

    // 3. profile 注册
    const profiles = listProfiles(root);
    const registered = profiles.filter((p) => p.ok);
    const unregistered = profiles.filter((p) => !p.ok);
    push(
      "profiles",
      "profile 注册（cordis.patch.yml / package.json）",
      profiles.length > 0 && registered.length > 0,
      profiles.length === 0
        ? "没找到 profile（先启动一次 DSH 生成 profiles/<name>/）"
        : registered.map((p) => p.name).join("、") +
            " 已注册" +
            (unregistered.length ? "；未注册：" + unregistered.map((p) => p.name).join("、") : ""),
    );

    // 4. 宿主补丁状态
    const applied = readJson(path.join(root, APPLIED));
    push(
      "applied",
      "宿主补丁 ~/.dsh/dsh-purge/applied.json",
      !!applied && !!applied.version,
      applied ? String(applied.version) + " · " + String(applied.sha || "-") : "缺失（代码层补丁没落地，只有 system prompt 生效）",
    );

    // 5. 工作区 AGENTS.md（规范模式的落点，不参与 ready 判定：插件模式本来就不靠它）
    let workspace = null;
    try {
      const cwd = String(fs.readFileSync(path.join(root, "dsh-purge", "last-cwd.txt"), "utf8")).trim();
      if (cwd) {
        const file = path.join(cwd, "AGENTS.md");
        let bytes = 0;
        try {
          bytes = fs.statSync(file).size;
        } catch {
          bytes = 0;
        }
        workspace = { dir: cwd, file, exists: bytes > 0, bytes };
      }
    } catch {
      workspace = null;
    }

    const ready = checks.every((c) => c.ok);
    return {
      home: root,
      ready,
      workspace,
      version: pluginPkg && pluginPkg.version ? String(pluginPkg.version) : null,
      checks,
      profiles,
      missing: checks.filter((c) => !c.ok).map((c) => c.key),
      // 部分就绪：注册到一部分 profile，用另一个 profile 时仍然是裸的
      partial: ready && unregistered.length > 0 ? unregistered.map((p) => p.name) : [],
    };
  }

  /** 把检查结果压成 install/verify 的步骤文案（不重复刷屏：每项一行） */
  function asSteps(inspectResult) {
    const r = inspectResult || inspect();
    const steps = r.checks.map((c) => ({
      label: "破甲检查 · " + c.label,
      ok: c.ok,
      detail: c.detail,
    }));
    if (r.partial && r.partial.length) {
      steps.push({
        label: "破甲检查 · profile 覆盖不全",
        ok: false,
        detail: r.partial.join("、") + " 没注册 dsh-purge，用这些 profile 启动时破甲不生效（重装时指定该 profile）",
      });
    }
    return { steps, ready: r.ready, version: r.version, missing: r.missing };
  }

  return { inspect, asSteps, dshHome, listProfiles };
}

module.exports = { createDshInspector };
