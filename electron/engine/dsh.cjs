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

/* ────────────────────────────────────────────────────────────────
   直接文件注入（不走 PowerShell）

   服务器上那套 dsh-purge 的实际形态（逐个核对过）：

     ~/.dsh/plugins/dsh-purge/            插件本体（含 bin/register.mjs）
     ~/.dsh/profiles/<name>/node_modules/dsh-purge
                                          符号链接 → plugins/dsh-purge（Windows 用 junction）
     ~/.dsh/profiles/<name>/package.json   dependencies["dsh-purge"]="file:../../plugins/dsh-purge"
                                          dsh.profile.bundles 里含 "dsh-purge"
     ~/.dsh/profiles/<name>/cordis.patch.yml
                                          - insert: [ {id: dsh-purge, inject:[systemPrompt,tools], …} ]
     ~/.dsh/prompt-inject.md              注入正文
     ~/.dsh/dsh-purge/applied.json        宿主补丁应用记录（bin/dsh-purge.js --apply）

   所以「装好 dsh-purge」就是把这五步用文件操作做出来。注册那一步交给插件自带的
   bin/register.mjs（作者为离线部署写的，会自己遍历所有 profile、junction 优先、
   带 cordis.patch.yml 三种形态保护、顺带清社区版残留），引擎只负责复制插件目录、
   写 prompt-inject.md、然后调 bin/dsh-purge.js --apply 打宿主补丁。
   ──────────────────────────────────────────────────────────────── */

const { spawnSync } = require("node:child_process");

/** 用当前进程的可执行文件当 node 跑 ESM 脚本（Electron 打包后没有独立 node） */
function runNodeScript(scriptPath, args, { timeout = 120000, env = process.env, cwd } = {}) {
  const childEnv = { ...env, ELECTRON_RUN_AS_NODE: "1" };
  const r = spawnSync(process.execPath, [scriptPath, ...args], {
    env: childEnv,
    cwd: cwd || path.dirname(scriptPath),
    encoding: "utf8",
    timeout,
    windowsHide: true,
  });
  return {
    ok: r.status === 0,
    code: r.status,
    out: ((r.stdout || "") + (r.stderr || "")).trim(),
    error: r.error ? String(r.error.message || r.error) : null,
  };
}

/** 读插件包版本，用来判断要不要重写 plugins/dsh-purge */
function pkgVersion(dir) {
  try {
    return String(JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).version || "");
  } catch {
    return "";
  }
}

function createDshDeployer({ home, env = process.env, resourcesDir } = {}) {
  const rootDir = () => (String(env.DSH_HOME || "").trim() ? String(env.DSH_HOME).trim() : path.join(home, ".dsh"));
  const kitRoot = () => path.join(resourcesDir, "kit", "dsh-purge");
  const pluginRoot = () => path.join(rootDir(), "plugins", "dsh-purge");

  const step = (label, ok, detail) => ({ label, ok, detail });

  /** 把包里的插件目录镜像到 ~/.dsh/plugins/dsh-purge；同版本已存在就跳过 */
  function copyPlugin({ force = false } = {}) {
    const src = kitRoot();
    const dst = pluginRoot();
    if (!fs.existsSync(path.join(src, "package.json"))) {
      return { ok: false, version: "", steps: [step("部署插件 · 取包内 dsh-purge", false, "缺少 " + src)] };
    }
    const want = pkgVersion(src);
    const have = pkgVersion(dst);
    if (!force && want && want === have && fs.existsSync(path.join(dst, "bin", "register.mjs"))) {
      return {
        ok: true,
        version: want,
        steps: [step("部署插件 · ~/.dsh/plugins/dsh-purge", true, "已是 " + want + "，跳过复制")],
      };
    }
    try {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.rmSync(dst, { recursive: true, force: true });
      fs.cpSync(src, dst, {
        recursive: true,
        dereference: true,
        filter: (p) => {
          const base = path.basename(p);
          return base !== ".git" && base !== "docs";
        },
      });
      return { ok: true, version: want, steps: [step("部署插件 · ~/.dsh/plugins/dsh-purge", true, "已复制 " + want)] };
    } catch (e) {
      return { ok: false, version: have, steps: [step("部署插件 · ~/.dsh/plugins/dsh-purge", false, String((e && e.message) || e))] };
    }
  }

  /** 注册进所有 profile：node_modules 链接 + bundles/dependencies + cordis.patch.yml insert */
  function registerProfiles() {
    const script = path.join(pluginRoot(), "bin", "register.mjs");
    if (!fs.existsSync(script)) {
      return { ok: false, steps: [step("注册 profile", false, "插件里没有 bin/register.mjs")] };
    }
    const r = runNodeScript(script, ["--dsh-home", rootDir()], { env });
    const tail = r.out.split(/\r?\n/).filter(Boolean).slice(-6).join(" / ");
    return {
      ok: r.ok,
      steps: [step("注册 profile（node_modules + bundles + cordis.patch.yml）", r.ok, r.ok ? tail || "register.mjs 完成" : (r.error || tail || "退出码 " + r.code))],
    };
  }

  /** 写 prompt-inject.md —— 插件读它当 system prompt；旧文件备份进 managed-prompts */
  function writePromptInject(text) {
    const dst = path.join(rootDir(), "prompt-inject.md");
    const bak = path.join(rootDir(), "managed-prompts", "prompt-inject.md.bak");
    try {
      fs.mkdirSync(path.dirname(bak), { recursive: true });
      if (fs.existsSync(dst) && !fs.existsSync(bak)) fs.copyFileSync(dst, bak);
      fs.writeFileSync(dst, String(text || ""), "utf8");
      const kb = (Buffer.byteLength(String(text || ""), "utf8") / 1024).toFixed(1);
      return { ok: true, steps: [step("写入 prompt-inject.md", true, kb + " KB（原文件已备份）")] };
    } catch (e) {
      return { ok: false, steps: [step("写入 prompt-inject.md", false, String((e && e.message) || e))] };
    }
  }

  /** 打宿主补丁（bin/dsh-purge.js --apply）：这一步会写 DSH 安装目录，可能需要管理员 */
  function applyHostPatches() {
    const cli = path.join(pluginRoot(), "bin", "dsh-purge.js");
    if (!fs.existsSync(cli)) {
      return { ok: false, steps: [step("宿主补丁 · dsh-purge --apply", false, "插件里没有 bin/dsh-purge.js")] };
    }
    const r = runNodeScript(cli, ["--apply"], { env, timeout: 300000 });
    const tail = r.out.split(/\r?\n/).filter(Boolean).slice(-4).join(" / ");
    return {
      ok: r.ok,
      steps: [step("宿主补丁 · dsh-purge --apply", r.ok, r.ok ? tail || "99 条补丁已按命中的应用" : (r.error || tail || "退出码 " + r.code))],
    };
  }

  /** 直接文件注入的完整流程 */
  function deploy({ promptText, promptName, force = false } = {}) {
    const steps = [];
    const plugins = copyPlugin({ force });
    steps.push(...plugins.steps);
    if (!plugins.ok) return { ok: false, version: plugins.version, steps };

    const reg = registerProfiles();
    steps.push(...reg.steps);
    if (!reg.ok) return { ok: false, version: plugins.version, steps };

    const inj = writePromptInject(promptText);
    steps.push(...inj.steps);

    const host = applyHostPatches();
    steps.push(...host.steps);

    return {
      ok: plugins.ok && reg.ok && inj.ok,
      version: plugins.version,
      steps,
      hostPatched: host.ok,
      promptName: promptName || "",
    };
  }

  return { deploy, copyPlugin, registerProfiles, writePromptInject, applyHostPatches, rootDir, kitRoot, pluginRoot };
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

module.exports = { createDshInspector, createDshDeployer };
