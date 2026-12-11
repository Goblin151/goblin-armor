"use strict";
/*
  客户端定位器（locate）—— 解决「每次都要手动找路径」。

  为什么单独一层
  --------------
  注入点（AGENTS.md / MEMORY.md / CLAUDE.md…）都在**用户数据目录**里，而这个目录
  不一定叫默认名字：
    · WorkBuddy 国内版 = %USERPROFILE%\.workbuddy，国际版 = \.workbuddy-ai；
      <ConfigDir> 的真实名字还写在 <安装目录>\cli\product.json 的 dataFolderName 里
    · Codex 可能被 CODEX_HOME 指到别的盘、或整个 .codex 搬到了某个盘根
    · Claude 有 CLAUDE_CONFIG_DIR，Cursor/OpenCode 走 XDG_CONFIG_HOME
    · 虚拟机 / 便携版 / OneDrive 重定向后，默认路径全落空

  所以定位要分两问：**客户端装哪了**（exe）→ **它把数据写哪了**（dataDir）。
  拿到 dataDir，注入点才谈得上「自动找到」，否则只能让用户手动选。

  探测手段（都便宜，任一命中即可，全部失败才回落默认路径）：
    1 环境变量（CODEX_HOME / CLAUDE_CONFIG_DIR / XDG_CONFIG_HOME / DSH_HOME / *_HOME）
    2 注册表 Uninstall 键（DisplayName / InstallLocation / DisplayIcon）
    3 开始菜单 .lnk（WScript.Shell 解 TargetPath）
    4 正在运行的进程（Get-Process 的 Path，可执行文件即安装目录）
    5 常见安装根目录逐个列一级子目录（Program Files / LocalAppData\Programs / 各盘符）
    6 便携版：exe 同级的 data / resources\data / userdata
    7 从安装目录里的 product.json / app-config.json 反读真实数据目录名

  全部只读，任何一步失败都吞掉（虚拟机里注册表/快捷方式缺失是常态）。
*/

const fs = require("node:fs");
const path = require("node:path");

/** 每个客户端的定位线索：exe 名、注册表关键字、默认数据目录名、数据目录里的特征文件 */
const CLUES = {
  codex: {
    exeNames: ["codex.exe", "chatgpt.exe"],
    registryKeys: ["codex", "chatgpt"],
    dataDirNames: [".codex"],
    dataMarkers: ["config.toml", "AGENTS.md"],
    envHomes: ["CODEX_HOME"],
    pointFiles: ["AGENTS.md"],
  },
  claude: {
    exeNames: ["claude.exe", "claude desktop.exe"],
    registryKeys: ["claude"],
    dataDirNames: [".claude"],
    dataMarkers: ["CLAUDE.md", "settings.json", "projects"],
    envHomes: ["CLAUDE_CONFIG_DIR"],
    pointFiles: ["CLAUDE.md"],
  },
  cursor: {
    exeNames: ["cursor.exe"],
    registryKeys: ["cursor"],
    dataDirNames: [".cursor"],
    dataMarkers: ["rules", "mcp.json"],
    envHomes: [],
    pointFiles: [path.join("rules", "goblin-v02.mdc")],
  },
  zcode: {
    exeNames: ["zcode.exe"],
    registryKeys: ["zcode"],
    dataDirNames: [".zcode"],
    dataMarkers: ["cli", "AGENTS.md", "install-state.json"],
    envHomes: ["ZCODE_HOME"],
    pointFiles: ["AGENTS.md"],
  },
  opencode: {
    exeNames: ["opencode.exe"],
    registryKeys: ["opencode"],
    dataDirNames: [".config/opencode", ".opencode"],
    dataMarkers: ["AGENTS.md", "skills"],
    envHomes: ["XDG_CONFIG_HOME", "OPENCODE_HOME"],
    pointFiles: ["AGENTS.md"],
  },
  dsh: {
    exeNames: ["deepseek harness.exe", "dsh.exe"],
    registryKeys: ["deepseek harness", "dsh"],
    dataDirNames: [".dsh"],
    dataMarkers: ["profiles", "AGENTS.md", "plugins"],
    envHomes: ["DSH_HOME"],
    pointFiles: ["AGENTS.md"],
  },
  workbuddy: {
    exeNames: ["workbuddy.exe"],
    registryKeys: ["workbuddy"],
    /*
      国际版只认 .workbuddy-ai。以前两个都探，机器上只有国内版目录时会把国际版
      自动定位到 .workbuddy —— 两个变体共用一个客户端安装，但数据目录必须各归各的，
      否则装完一看"有记忆文件"，其实写进了另一个发行版。
    */
    dataDirNames: [".workbuddy-ai"],
    dataMarkers: ["MEMORY.md", "memory", "skills", "app"],
    envHomes: ["WORKBUDDY_HOME"],
    pointFiles: ["MEMORY.md"],
  },
  "workbuddy-cn": {
    exeNames: ["workbuddy.exe"],
    registryKeys: ["workbuddy"],
    dataDirNames: [".workbuddy"],
    dataMarkers: ["MEMORY.md", "memory", "skills", "app"],
    envHomes: ["WORKBUDDY_HOME"],
    pointFiles: ["MEMORY.md"],
  },
};

const MAX_DEPTH_SCAN = 3;

function existsDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function existsFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

/** 目录里命中了几个特征文件（0 = 不像数据目录） */
function markerScore(dir, markers) {
  let hit = 0;
  for (const m of markers || []) {
    const p = path.join(dir, m);
    if (existsFile(p) || existsDir(p)) hit += 1;
  }
  return hit;
}

function norm(p) {
  const raw = String(p || "").trim();
  if (!raw) return ""; // 空串不能过 path.normalize：它会返回 "."
  try {
    return path.normalize(raw).replace(/[\\/]+$/, "");
  } catch {
    return raw;
  }
}

/**
 * 盘符 / 常见安装根目录。虚拟机里客户端常被装在 D:\、桌面或 PortableApps 下，
 * 只扫 Program Files 会全部落空。
 */
function installRoots(env, platform) {
  const roots = [];
  const push = (p) => {
    if (p && !roots.includes(p)) roots.push(p);
  };
  if (platform === "win32") {
    const pf = env.ProgramFiles || "C:\\Program Files";
    const pf86 = env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const local = env.LOCALAPPDATA || "";
    const roaming = env.APPDATA || "";
    push(pf);
    push(pf86);
    push(local ? path.join(local, "Programs") : "");
    push(local ? path.join(local, "Apps") : "");
    push(roaming ? path.join(roaming, "Programs") : "");
    push("C:\\ProgramData\\chocolatey\\lib");
    for (let c = 68; c <= 90; c++) {
      // D: ~ Z:（C 盘已在上面）
      const drive = String.fromCharCode(c) + ":\\";
      push(path.join(drive, "Program Files"));
      push(path.join(drive, "Programs"));
      push(path.join(drive, "Apps"));
      push(path.join(drive, "Tools"));
      push(path.join(drive, "Software"));
      push(path.join(drive, "PortableApps"));
    }
  } else {
    push("/Applications");
    push("/usr/local/bin");
    push(path.join(env.HOME || "", ".local", "bin"));
  }
  return roots;
}

/** 在安装根下按名字找 exe：先直接拼，再扫一层（最多 3 层深、每层限 200 项） */
function findExeUnder(root, exeNames, depth = 0, budget = { n: 0 }) {
  if (!root || depth > MAX_DEPTH_SCAN || budget.n > 4000) return null;
  let entries = [];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return null;
  }
  // 先看本层文件（精确命中 exe）
  for (const e of entries) {
    if (!e.isFile()) continue;
    if (exeNames.includes(e.name.toLowerCase())) return path.join(root, e.name);
  }
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    budget.n += 1;
    if (budget.n > 4000) return null;
    const dir = path.join(root, e.name);
    let inner = [];
    try {
      inner = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const f of inner) {
      if (f.isFile() && exeNames.includes(f.name.toLowerCase())) return path.join(dir, f.name);
    }
    // 再深一层（很多安装器会套 version / bin 子目录）
    for (const f of inner) {
      if (!f.isDirectory()) continue;
      const sub = path.join(dir, f.name);
      let files = [];
      try {
        files = fs.readdirSync(sub, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const g of files) {
        if (g.isFile() && exeNames.includes(g.name.toLowerCase())) return path.join(sub, g.name);
      }
    }
  }
  return null;
}

/** 从安装目录反读数据目录名：product.json 的 dataFolderName（WorkBuddy/ZCode 这类 VS Code 壳） */
function dataFolderFromProduct(appDir) {
  const cands = [
    path.join(appDir, "cli", "product.json"),
    path.join(appDir, "resources", "app", "product.json"),
    path.join(appDir, "product.json"),
    path.join(appDir, "app", "product.json"),
  ];
  for (const p of cands) {
    try {
      const j = JSON.parse(fs.readFileSync(p, "utf8"));
      const name = j.dataFolderName || j.dataDirName;
      if (name && String(name).trim()) return String(name).trim();
    } catch {
      /* 试下一个 */
    }
  }
  return "";
}

/** 便携版：exe 同级 data / userdata / resources\data */
function portableDataDirs(appDir) {
  const out = [];
  for (const rel of ["data", "userdata", "user-data", path.join("resources", "data")]) {
    const p = path.join(appDir, rel);
    if (existsDir(p)) out.push(p);
  }
  return out;
}

/**
 * 主入口：给定目标 id 与环境，返回定位结果。
 *
 * 返回：
 *   { targetId, exe, appDir, dataDirs[], evidence[], pointCandidates[] }
 *   evidence 是给人看的一句话解释（注册表/进程/盘符扫描/环境变量/默认路径）。
 *
 * @param {object} o
 * @param {string} o.targetId
 * @param {string} o.home
 * @param {object} [o.env]
 * @param {string} [o.platform]
 * @param {object} [o.windows] 可注入的 Windows 查询结果（测试用）
 *        { registry: [{name, location, icon}], shortcuts: [exePath], processes: {name: exePath} }
 */
function locateTarget({ targetId, home, env = process.env, platform = process.platform, windows = null, deep = false } = {}) {
  const clue = CLUES[targetId];
  if (!clue) return { targetId, exe: "", appDir: "", dataDirs: [], evidence: [], pointCandidates: [] };

  const evidence = [];
  const dataDirs = [];
  let exe = "";
  let appDir = "";

  // 1) 环境变量指的数据目录
  for (const key of clue.envHomes || []) {
    const v = env[key];
    if (!v || !String(v).trim()) continue;
    const dir = String(v).trim();
    if (existsDir(dir)) {
      dataDirs.push({ dir: norm(dir), source: "环境变量 " + key });
      evidence.push(key + "=" + dir);
    }
  }

  // 2) 默认位置（home 下的点目录）
  for (const name of clue.dataDirNames || []) {
    const dir = name.startsWith(".") || !name.includes("/") ? path.join(home, name) : path.join(home, name);
    if (existsDir(dir) && markerScore(dir, clue.dataMarkers) > 0) {
      dataDirs.push({ dir: norm(dir), source: "默认数据目录" });
      evidence.push("默认数据目录：" + name);
    }
  }

  // 3) 注册表 / 快捷方式 / 进程（Windows 侧数据由调用方一次性查好传进来，便于测试与提速）
  const win = windows || { registry: [], shortcuts: [], processes: {} };
  const matchKey = (s) => {
    const low = String(s || "").toLowerCase();
    return (clue.registryKeys || []).some((k) => low.includes(k));
  };

  for (const row of win.registry || []) {
    if (!matchKey(row.name) && !matchKey(row.location)) continue;
    const icon = String(row.icon || "").replace(/^"|"$/g, "").replace(/,\d+$/, "");
    const cand = icon && /\.exe$/i.test(icon) ? icon : "";
    const loc = String(row.location || "").replace(/^"|"$/g, "");
    if (cand && existsFile(cand)) {
      exe = exe || cand;
      appDir = appDir || path.dirname(cand);
      evidence.push("注册表：" + row.name);
    } else if (loc && existsDir(loc)) {
      const hit = findExeUnder(loc, clue.exeNames);
      if (hit) {
        exe = exe || hit;
        appDir = appDir || path.dirname(hit);
        evidence.push("注册表 InstallLocation：" + row.name);
      }
    }
  }

  for (const p of win.shortcuts || []) {
    if (!exe && existsFile(p) && clue.exeNames.includes(path.basename(p).toLowerCase())) {
      exe = p;
      appDir = path.dirname(p);
      evidence.push("开始菜单快捷方式");
    }
  }

  for (const [name, p] of Object.entries(win.processes || {})) {
    if (!exe && p && existsFile(p) && clue.exeNames.includes(String(name).toLowerCase())) {
      exe = p;
      appDir = path.dirname(p);
      evidence.push("正在运行的进程：" + name);
    }
  }

  /*
    4) 盘符 / 安装根扫描 —— 只有 deep 才做。
       列表接口（8 个目标一起刷）如果每个都扫盘，虚拟机上一刷就是好几秒；
       详情页 /「重新探测」按钮才值得付这个代价。
  */
  if (!exe && deep) {
    for (const root of installRoots(env, platform)) {
      const hit = findExeUnder(root, clue.exeNames);
      if (hit) {
        exe = hit;
        appDir = path.dirname(hit);
        evidence.push("目录扫描：" + root);
        break;
      }
    }
  }

  // 5) 从安装目录反推数据目录名（VS Code 壳的 product.json / 便携版 data 目录）
  if (appDir) {
    for (const d of portableDataDirs(appDir)) {
      dataDirs.push({ dir: norm(d), source: "便携版数据目录" });
    }
    const folder = dataFolderFromProduct(appDir);
    if (folder) {
      const near = norm(path.join(path.dirname(appDir), folder));
      const under = norm(path.join(appDir, folder));
      if (existsDir(near)) dataDirs.push({ dir: near, source: "product.json dataFolderName" });
      else if (existsDir(under)) dataDirs.push({ dir: under, source: "product.json dataFolderName" });
      // VS Code 壳：数据也可能落在 %APPDATA%\<folder>
      const roaming = env.APPDATA ? path.join(env.APPDATA, folder) : "";
      if (roaming && existsDir(roaming)) dataDirs.push({ dir: norm(roaming), source: "APPDATA/" + folder });
      evidence.push("product.json: dataFolderName=" + folder);
    }
  }

  // 6) 注入点候选：每个数据目录 × 目标特征文件
  const pointCandidates = [];
  const seen = new Set();
  for (const { dir, source } of dataDirs) {
    for (const rel of clue.pointFiles || []) {
      const p = norm(path.join(dir, rel));
      if (seen.has(p)) continue;
      seen.add(p);
      pointCandidates.push({ path: p, exists: existsFile(p), source, dataDir: dir });
    }
  }

  // 去重（同一目录多个来源时保留第一个）
  const uniqDirs = [];
  const dirSeen = new Set();
  for (const d of dataDirs) {
    if (dirSeen.has(d.dir)) continue;
    dirSeen.add(d.dir);
    uniqDirs.push(d);
  }

  return {
    targetId,
    exe: norm(exe),
    appDir: norm(appDir),
    dataDirs: uniqDirs,
    evidence,
    pointCandidates,
    installed: !!exe,
    dataDir: uniqDirs.length ? uniqDirs[0].dir : "",
  };
}

module.exports = { locateTarget, CLUES, installRoots, findExeUnder, markerScore };
