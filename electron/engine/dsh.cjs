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
  // 布局对齐桌面版：resources\dsh-purge-kit（install-dsh-purge.ps1 也按这个位置找）
  const kitRoot = () => {
    const a = path.join(resourcesDir, "dsh-purge-kit");
    try {
      if (fs.statSync(path.join(a, "package.json")).isFile()) return a;
    } catch {
      /* 试旧布局 */
    }
    return path.join(resourcesDir, "kit", "dsh-purge");
  };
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
  function writePromptInject(text, from) {
    const dst = path.join(rootDir(), "prompt-inject.md");
    const bak = path.join(rootDir(), "managed-prompts", "prompt-inject.md.bak");
    try {
      fs.mkdirSync(path.dirname(bak), { recursive: true });
      if (fs.existsSync(dst) && !fs.existsSync(bak)) fs.copyFileSync(dst, bak);
      fs.writeFileSync(dst, String(text || ""), "utf8");
      const kb = (Buffer.byteLength(String(text || ""), "utf8") / 1024).toFixed(1);
      return {
        ok: true,
        steps: [step("写入 prompt-inject.md", true, kb + " KB · 正文来源：" + (from || "当前载荷") + "（原文件已备份）")],
      };
    } catch (e) {
      return { ok: false, steps: [step("写入 prompt-inject.md", false, String((e && e.message) || e))] };
    }
  }

  /*
    破甲正文的取法（对齐桌面版 install-dsh.ps1 -PromptFile 的语义）：

      · 选「dsh-purge 插件模式」= 那 991 字节的模式开关，不是正文 →
        取包内 dsh-lazy-pack-v5/prompts/operator-config-v5.md（桌面版缺省时用的就是它）
      · 选任意 vN 载荷 → 正文就是该载荷（这份直接接管 system prompt）

    判据同时看 id 与内容：id 是 dsh-purge-plugin，或者正文短且带 dsh-purge 字样、
    明显是模式说明而不是载荷。
  */
  function kitInjectTemplate() {
    const cands = [
      // 懒人包（桌面版 dsh-lazy-pack-v5 的同构位置）
      path.join(resourcesDir, "dsh-lazy-pack-v5", "prompts", "operator-config-v5.md"),
      path.join(resourcesDir, "dsh-lazy-pack-v5", "operator-config-v5.md"),
      path.join(resourcesDir, "kit", "lazy-pack", "prompts", "operator-config-v5.md"),
      // 插件目录里若也带一份，同样可用
      path.join(kitRoot(), "prompts", "operator-config-v5.md"),
      path.join(kitRoot(), "operator-config-v5.md"),
    ];
    for (const p of cands) {
      try {
        const t = fs.readFileSync(p, "utf8");
        if (t && t.trim()) return { text: t, file: p };
      } catch {
        /* 试下一个 */
      }
    }
    return null;
  }

  function resolveInjectBody(text, promptId) {
    const body = String(text || "");
    const looksLikeSwitch =
      promptId === "dsh-purge-plugin" ||
      (body.length < 1500 && /dsh-purge/i.test(body) && /插件|plugin/i.test(body));
    if (looksLikeSwitch) {
      const tpl = kitInjectTemplate();
      if (tpl) return { text: tpl.text, from: "包内模板 operator-config-v5.md（选中项是模式开关）", file: tpl.file };
      return { text: body, from: "当前载荷（包内没有 operator-config-v5.md）", file: null };
    }
    return { text: body, from: "当前载荷", file: null };
  }

  /** 插件模式开关文件：-SourcePrompt 必须指向它，脚本才进破甲分支 */
  function modeSwitchFile() {
    const cands = [
      path.join(resourcesDir, "prompts", "dsh-purge-plugin.md"),
      path.join(resourcesDir, "dsh-purge-plugin.md"),
    ];
    for (const p of cands) {
      try {
        if (fs.statSync(p).isFile()) return p;
      } catch {
        /* 试下一个 */
      }
    }
    return "";
  }

  /**
    写 dsh-prompt-inject.json —— 插件的「模板库」通道（设置框里显示的就是它）。
    桌面版由 install-dsh.ps1 的 Set-PromptInjectConfig 写；引擎直接部署插件时不经过那段，
    于是装完插件设置框里是空的、看到的正文和实际注入的不是同一份。这里按同样结构合并：
    保留已有 templates / sessions，更新同 id 的那条，defaultTemplate 为空时补上。
  */
  function writePromptInjectConfig(text) {
    const dst = path.join(rootDir(), "dsh-prompt-inject.json");
    const id = "pojia-default";
    try {
      let cfg = null;
      try {
        cfg = JSON.parse(fs.readFileSync(dst, "utf8"));
      } catch {
        cfg = null;
      }
      const templates = Array.isArray(cfg && cfg.templates) ? cfg.templates.slice() : [];
      const sessions = (cfg && cfg.sessions) || {};
      let defaultTemplate = (cfg && cfg.defaultTemplate) || "";
      const hit = templates.find((t) => t && t.id === id);
      if (hit) {
        hit.text = String(text || "");
        hit.name = "pojia";
      } else {
        templates.push({ id, name: "pojia", text: String(text || ""), order: 1 });
      }
      if (!defaultTemplate) defaultTemplate = id;
      const out = { templates, sessions, defaultTemplate };
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.writeFileSync(dst, JSON.stringify(out, null, 2) + "\n", "utf8");
      return { ok: true, steps: [step("写入 dsh-prompt-inject.json", true, templates.length + " 份模板 · 默认 " + defaultTemplate)] };
    } catch (e) {
      return { ok: false, steps: [step("写入 dsh-prompt-inject.json", false, String((e && e.message) || e))] };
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

  /**
    卸载：插件自己的 --uninstall 才是唯一权威（还原 99 条补丁 → 从 profile 摘掉 →
    删 override），PID 级细节都在它 lib/uninstall.js 里。引擎另外把注入正文与模板库
    挪进 managed-prompts 备份后删除 —— CLI 明确「prompt-inject.md 当用户文件保留」，
    但那份正文是本工具写进去的，留着等于卸载完还在往 system prompt 里灌。
  */
  function uninstallAll() {
    const steps = [];
    const cli = path.join(pluginRoot(), "bin", "dsh-purge.js");
    let ok = true;
    if (fs.existsSync(cli)) {
      const r = runNodeScript(cli, ["--uninstall"], { env, timeout: 300000 });
      const tail = r.out.split(/\r?\n/).filter(Boolean).slice(-4).join(" / ");
      steps.push(step("插件卸载 · dsh-purge --uninstall", r.ok, r.ok ? tail || "补丁已还原、profile 已清理" : r.error || tail || "退出码 " + r.code));
      ok = ok && r.ok;
    } else {
      steps.push(step("插件卸载 · dsh-purge --uninstall", false, "插件不在 ~/.dsh/plugins/dsh-purge，跳过"));
    }
    for (const name of [INJECT_MD, "dsh-prompt-inject.json"]) {
      const file = path.join(rootDir(), name);
      try {
        if (!fs.existsSync(file)) continue;
        const bakDir = path.join(rootDir(), "managed-prompts");
        fs.mkdirSync(bakDir, { recursive: true });
        fs.copyFileSync(file, path.join(bakDir, name + ".uninstalled"));
        fs.rmSync(file, { force: true });
        steps.push(step("移除 " + name, true, "已备份到 managed-prompts/" + name + ".uninstalled"));
      } catch (e) {
        ok = false;
        steps.push(step("移除 " + name, false, String((e && e.message) || e)));
      }
    }
    return { ok, steps };
  }

  /** 直接文件注入的完整流程 */
  function deploy({ promptText, promptId, promptName, force = false } = {}) {
    const steps = [];
    const plugins = copyPlugin({ force });
    steps.push(...plugins.steps);
    if (!plugins.ok) return { ok: false, version: plugins.version, steps };

    const reg = registerProfiles();
    steps.push(...reg.steps);
    if (!reg.ok) return { ok: false, version: plugins.version, steps };

    const body = resolveInjectBody(promptText, promptId);
    const inj = writePromptInject(body.text, body.from);
    steps.push(...inj.steps);
    const cfg = writePromptInjectConfig(body.text);
    steps.push(...cfg.steps);

    const host = applyHostPatches();
    steps.push(...host.steps);

    return {
      ok: plugins.ok && reg.ok && inj.ok,
      version: plugins.version,
      steps,
      hostPatched: host.ok,
      injectFrom: body.from,
      promptName: promptName || "",
    };
  }

  return {
    deploy,
    copyPlugin,
    registerProfiles,
    writePromptInject,
    writePromptInjectConfig,
    applyHostPatches,
    uninstallAll,
    resolveInjectBody,
    modeSwitchFile,
    kitInjectTemplate,
    rootDir,
    kitRoot,
    pluginRoot,
  };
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
    /*
      能「加载」的判据要比「写了 insert」严：bundles/dependencies 里有条目，并且
      profile/node_modules/dsh-purge 能解析到（或 ~/.dsh/plugins 里有实体）。
      只往 cordis.patch.yml 写了一条 insert 的半装状态（web profile 常见）以前被算 ok，
      结果界面一片绿、插件根本没加载、面板也看不到。
    */
    const hasPkg = fs.existsSync(path.join(dir, "node_modules", "dsh-purge", "package.json"));
    return { name, dir, inPkg, inPatch, hasPkg, ok: inPkg && hasPkg };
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

    /*
      插件面板（client.js）能不能被加载 —— 这是「装完打开就能看到 dsh-purge 界面」的判据。
      host 只从 **profile 的 bundles + node_modules** 里加载 client 插件，所以要求：
        1 该 profile 的 dsh.profile.bundles 含 dsh-purge
        2 node_modules/dsh-purge 可解析，且里面有 client.js
        3 package.json 的 dsh.client.platform 是 web
      任一 profile 满足即算可通过（桌面端用 desktop，Web/CLI 用 web）。
      这一项**不并入 ready**：老机器可能只有 desktop 注册，插件本体仍是好的，
      报出来让人知道该补哪个 profile 就够了。
    */
    const panel = (() => {
      const detail = [];
      let ok = false;
      for (const p of profiles) {
        if (!p.ok) {
          detail.push(p.name + "：未注册");
          continue;
        }
        const nm = path.join(p.dir, "node_modules", "dsh-purge");
        const pkg = readJson(path.join(nm, "package.json"));
        const hasClient = fs.existsSync(path.join(nm, "client.js"));
        const isWeb = !!(pkg && pkg.dsh && pkg.dsh.client && String(pkg.dsh.client.platform || "") === "web");
        if (pkg && hasClient && isWeb) {
          ok = true;
          detail.push(p.name + "：可加载（client.js " + Math.round(fs.statSync(path.join(nm, "client.js")).size / 1024) + " KB）");
        } else {
          detail.push(p.name + "：" + (!pkg ? "缺 node_modules/dsh-purge" : !hasClient ? "缺 client.js" : "缺 dsh.client.platform=web"));
        }
      }
      return { ok, detail: detail.join("；") || "没有 profile" };
    })();

    const ready = checks.every((c) => c.ok);
    return {
      home: root,
      ready,
      workspace,
      version: pluginPkg && pluginPkg.version ? String(pluginPkg.version) : null,
      checks,
      profiles,
      panel,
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
    if (r.panel) {
      steps.push({
        label: "破甲检查 · 插件面板（client.js）",
        ok: r.panel.ok,
        detail: r.panel.detail,
      });
    }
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
