#!/usr/bin/env node

/**
 * register.mjs — 把 dsh-purge（1.1.71-rc2.14.2 系，适配 DSH 0.2.2-rc.5）注册进 DSH profile
 *
 * 为什么需要它：
 *   哥布林破甲工具是「复制目录 + 手写 profile」的离线部署，不走 `dsh plugin add`，
 *   而 dsh-purge 的 lib/ 只在插件被 cordis 加载之后才跑，鸡生蛋。本脚本补这一步：
 *     1) profile/node_modules/dsh-purge 有一份可解析的包（junction 优先，失败整目录复制）
 *     2) profile package.json 的 dsh.profile.bundles 含 dsh-purge，dependencies 补 file:
 *     3) profile/cordis.patch.yml 写入本体 insert（复用包内 lib/profile-insert.js，
 *        带 `[]` 空 flow / flow-seq / unknown 三种形态保护）
 *     4) 清掉上一代 dsh-purge-community（1.7.20）残留：bundles / dependencies /
 *        node_modules 目录 / 用户层 insert 里的 community 条目
 *
 * 用法：
 *   node bin/register.mjs
 *   node bin/register.mjs --profile <profileDir>
 *   node bin/register.mjs --dsh-home <dshHome>
 *   node bin/register.mjs --dry-run
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  PURGE_NAME as PKG_NAME,
  ensureProfileBodyInsert,
  ensureProfileBundles,
} from "../lib/profile-insert.js";

// 上一代包名（社区版 1.7.20 / 老版 1.1.90），注册新包时一并清理
const LEGACY_NAMES = ["dsh-purge-community", "dsh-purge-panel"];

function argOf(name) {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === name) return argv[i + 1] || "";
    if (argv[i].startsWith(`${name}=`)) return argv[i].slice(name.length + 1);
  }
  return "";
}
const dryRun = process.argv.includes("--dry-run");

function dshHomeOf() {
  const explicit = argOf("--dsh-home");
  if (explicit) return path.resolve(explicit);
  const env = String(process.env.DSH_HOME || "").trim();
  if (env) return path.resolve(env);
  const home = process.env.USERPROFILE || process.env.HOME || "";
  return path.join(home, ".dsh");
}

function profileDirsOf(dshHome) {
  const explicit = argOf("--profile");
  if (explicit) return [path.resolve(explicit)];
  const root = path.join(dshHome, "profiles");
  let names = [];
  try {
    names = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
  const rank = (n) => (n.toLowerCase() === "desktop" ? 0 : n.toLowerCase() === "web" ? 1 : 2);
  return names
    .filter((n) => fs.existsSync(path.join(root, n, "package.json")))
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map((n) => path.join(root, n));
}

function readJSON(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeAtomic(file, text) {
  const tmp = file + ".tmp-register";
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, file);
}

/** 保证 profile/node_modules/<PKG_NAME> 能解析到本插件；顺带清掉 legacy 目录。 */
function ensurePackageInProfile(profileDir, pluginRoot) {
  const nm = path.join(profileDir, "node_modules");
  for (const legacy of LEGACY_NAMES) {
    const old = path.join(nm, legacy);
    const meta = readJSON(path.join(old, "package.json"));
    if (meta && meta.name === legacy) {
      if (!dryRun) fs.rmSync(old, { recursive: true, force: true });
    }
  }
  const target = path.join(nm, PKG_NAME);
  const marker = path.join(target, "package.json");
  const meta = readJSON(marker);
  if (meta && meta.name === PKG_NAME) return { ok: true, state: "present", target };
  if (dryRun) return { ok: true, state: "would-create", target };
  fs.mkdirSync(path.dirname(target), { recursive: true });
  try {
    if (meta) fs.rmSync(target, { recursive: true, force: true });
  } catch { /* 已存在且不可删时下面 junction 会失败并回落到复制 */ }
  try {
    fs.symlinkSync(pluginRoot, target, process.platform === "win32" ? "junction" : "dir");
    return { ok: true, state: "linked", target };
  } catch {
    fs.cpSync(pluginRoot, target, {
      recursive: true,
      dereference: true,
      filter: (src) => {
        const base = path.basename(src);
        return base !== ".git" && base !== "docs";
      },
    });
    return { ok: true, state: "copied", target };
  }
}

/** profile/package.json：bundles 换成 dsh-purge，dependencies 提掉 legacy 键。 */
function ensureBundlesAndDeps(profileDir) {
  const file = path.join(profileDir, "package.json");
  const pkg = readJSON(file);
  if (!pkg) return { ok: false, wrote: false, changes: [], error: "profile package.json 无效" };
  const changes = [];

  pkg.dependencies ||= {};
  for (const legacy of LEGACY_NAMES) {
    if (Object.prototype.hasOwnProperty.call(pkg.dependencies, legacy)) {
      delete pkg.dependencies[legacy];
      changes.push(`-${legacy}`);
    }
  }
  if (!pkg.dependencies[PKG_NAME]) {
    pkg.dependencies[PKG_NAME] = `file:../../plugins/${PKG_NAME}`;
    changes.push(`+${PKG_NAME}`);
  }

  pkg.dsh ||= {};
  pkg.dsh.profile ||= {};
  const bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles.slice() : [];
  const at = bundles.findIndex((n) => n === PKG_NAME || LEGACY_NAMES.includes(n));
  const cleaned = bundles.filter((n) => n !== PKG_NAME && !LEGACY_NAMES.includes(n));
  const pos = at < 0 ? cleaned.length : Math.min(at, cleaned.length);
  cleaned.splice(pos, 0, PKG_NAME);
  const same = cleaned.length === bundles.length && cleaned.every((n, i) => n === bundles[i]);
  if (!same) {
    pkg.dsh.profile.bundles = cleaned;
    changes.push("bundles");
  }

  if (!changes.length) return { ok: true, wrote: false, changes };
  if (!dryRun) writeAtomic(file, `${JSON.stringify(pkg, null, 2)}\n`);
  return { ok: true, wrote: !dryRun, changes };
}

const indentOf = (line) => line.match(/^[ ]*/)[0].length;
const isInsertHeader = (line) => /^-\s*insert:\s*$/.test(line);
const isComment = (line) => /^\s*#/.test(line);

function yamlValue(line) {
  const m = line.match(/^\s*-?\s*(?:id|name):\s*(.+?)\s*$/);
  if (!m) return "";
  let v = m[1];
  if (/^['"].*['"]$/.test(v)) v = v.slice(1, -1);
  return v;
}

function isLegacyValue(v) {
  if (!v) return false;
  if (v === PKG_NAME) return false;
  if (LEGACY_NAMES.includes(v)) return true;
  const head = v.split("/")[0];
  return LEGACY_NAMES.includes(head);
}

/**
 * 用户层 profile/cordis.patch.yml：移除上一代（community / panel）手写的 insert 条目。
 * 不清会和 bundle patch 里同 id 条目撞车（cordis 报 already queued）。
 */
function stripLegacyUserInsert(profileDir) {
  const file = path.join(profileDir, "cordis.patch.yml");
  if (!fs.existsSync(file)) return { ok: true, wrote: false, removed: 0 };
  const raw = fs.readFileSync(file, "utf8");
  const lines = raw.split(/\r?\n/);
  const out = [];
  let removed = 0;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!isInsertHeader(line)) {
      out.push(line);
      i += 1;
      continue;
    }
    let end = i + 1;
    while (end < lines.length) {
      const l = lines[end];
      if (l.trim() === "") { end += 1; continue; }
      if (indentOf(l) === 0) break;
      end += 1;
    }
    const block = lines.slice(i, end);
    let itemIndent = -1;
    const starts = [];
    for (let k = 1; k < block.length; k += 1) {
      const l = block[k];
      if (!l.trim() || isComment(l)) continue;
      const m = l.match(/^([ ]+)-\s/);
      if (!m) continue;
      if (itemIndent < 0) itemIndent = m[1].length;
      if (m[1].length === itemIndent) starts.push(k);
    }
    if (!starts.length) {
      out.push(...block);
      i = end;
      continue;
    }
    const items = starts.map((s, idx) => ({
      lines: block.slice(s, idx + 1 < starts.length ? starts[idx + 1] : block.length),
    }));
    const kept = items.filter((it) => !it.lines.some((l) => isLegacyValue(yamlValue(l))));
    removed += items.length - kept.length;
    if (!kept.length) {
      i = end;
      continue;
    }
    out.push(block[0]);
    for (const it of kept) out.push(...it.lines);
    i = end;
  }

  if (!removed) return { ok: true, wrote: false, removed: 0 };
  const next = out.join("\n").replace(/\n{3,}/g, "\n\n");
  if (!dryRun) writeAtomic(file, next.endsWith("\n") ? next : `${next}\n`);
  return { ok: true, wrote: !dryRun, removed };
}

function main() {
  const dshHome = dshHomeOf();
  const dirs = profileDirsOf(dshHome);
  if (!dirs.length) {
    console.error(`[register] 没找到 profile：${path.join(dshHome, "profiles")}`);
    console.error("[register] 先启动一次 DSH，让它生成 profile 再重跑。");
    process.exit(2);
  }
  const pluginRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
  if (dryRun) console.log("[register] dry-run：只打印将要做的改动");
  let failed = 0;
  for (const dir of dirs) {
    const pkg = ensurePackageInProfile(dir, pluginRoot);
    const bundles = ensureBundlesAndDeps(dir);
    // 先清 legacy insert，再写本体 insert：community 那条 id 也叫 dsh-purge，
    // 顺序反过来 ensureProfileBodyInsert 会误判「已存在」直接跳过。
    const strip = stripLegacyUserInsert(dir);
    const body = ensureProfileBodyInsert(dir);
    const ok = pkg.ok && bundles.ok && body.ok !== false && strip.ok;
    if (!ok) failed += 1;
    console.log(
      `  ${ok ? "✓" : "✗"} ${dir}` +
      `  pkg=${pkg.state}` +
      `  bundles=${bundles.wrote ? `written[${(bundles.changes || []).join(" ")}]` : "already"}` +
      `  insert=${body.wrote ? "written" : body.ok === false ? "skipped" : "already"}` +
      `  legacy-insert=${strip.removed ? (strip.wrote ? `removed ${strip.removed}` : `would-remove ${strip.removed}`) : "clean"}`,
    );
    if (!pkg.ok) console.log(`      ! ${pkg.error || pkg.state}`);
    if (!bundles.ok) console.log(`      ! ${bundles.error || "package.json 结构异常"}`);
  }
  process.exit(failed === 0 ? 0 : 1);
}

main();
