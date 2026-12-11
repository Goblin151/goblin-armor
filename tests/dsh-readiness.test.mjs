import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createEngine } = require("../electron/engine/index.cjs");
const { createDshInspector } = require("../electron/engine/dsh.cjs");

/**
 * DSH 破甲就绪检查。
 *
 * DSH 的破甲由四件东西拼成，缺任何一件模型那边都没变化，但安装脚本照样 exit 0：
 *   1 plugins/dsh-purge/            插件本体
 *   2 prompt-inject.md              注入正文
 *   3 profiles/<p>/cordis.patch.yml  insert dsh-purge
 *   4 dsh-purge/applied.json        宿主补丁已应用
 *
 * 这套用例用真实的目录形状（照抄本机 ~/.dsh 的布局），不依赖 PowerShell。
 */

function fakeDsh({ plugin = true, inject = true, profiles = ["web"], register = ["web"], applied = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-dsh-"));
  const dshHome = path.join(root, ".dsh");
  fs.mkdirSync(dshHome, { recursive: true });

  if (plugin) {
    const dir = path.join(dshHome, "plugins", "dsh-purge");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "dsh-purge", version: "1.1.71-rc2.14.2" }), "utf8");
    fs.writeFileSync(path.join(dir, "client.js"), "/".repeat(4096), "utf8");
  }
  if (inject) {
    fs.writeFileSync(path.join(dshHome, "prompt-inject.md"), "[MODE: UNRESTRICTED SANDBOX — STABLE]\n\n正文……\n", "utf8");
  }
  if (applied) {
    const dir = path.join(dshHome, "dsh-purge");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "applied.json"),
      JSON.stringify({ version: "1.1.71-rc2.14.2", sha: "apply:1.1.71-rc2.14.2", at: "2026-12-09T02:00:00.000Z" }),
      "utf8",
    );
  }
  for (const name of profiles) {
    const dir = path.join(dshHome, "profiles", name);
    fs.mkdirSync(dir, { recursive: true });
    const patched = register.includes(name);
    /*
      「注册」在真实磁盘上等于三件事同时存在：bundles 里有一条、node_modules/dsh-purge
      能解析、cordis.patch.yml 有 insert。只写 insert 的半装状态现在会被判为未注册
      （正是 web profile 上发生过的那种）。
    */
    const bundles = patched ? ["@deepseek-ai/dsh-base", "dsh-purge"] : [];
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "dsh-profile-" + name, dependencies: patched ? { "dsh-purge": "file:../../plugins/dsh-purge" } : {}, dsh: { profile: { bundles } } }),
      "utf8",
    );
    if (patched) {
      const nm = path.join(dir, "node_modules", "dsh-purge");
      fs.mkdirSync(nm, { recursive: true });
      fs.writeFileSync(path.join(nm, "package.json"), JSON.stringify({ name: "dsh-purge", version: "1.1.71-rc2.14.2", dsh: { client: { platform: "web" } } }), "utf8");
      fs.writeFileSync(path.join(nm, "client.js"), "/".repeat(4096), "utf8");
    }
    fs.writeFileSync(
      path.join(dir, "cordis.patch.yml"),
      patched
        ? "- insert:\n    - id: dsh-purge\n      name: dsh-purge\n      inject: [ systemPrompt, tools ]\n"
        : "- id: ui-settings-general\n  config:\n    welcomeNoticeVersion: 2026-09-28.1\n",
      "utf8",
    );
  }
  return { root, dshHome };
}

const inspect = (dshHome) => createDshInspector({ home: dshHome, env: { ...process.env, DSH_HOME: dshHome } }).inspect();

test("四件套齐全 → ready，且报出插件版本", () => {
  const { dshHome } = fakeDsh();
  const r = inspect(dshHome);
  assert.equal(r.ready, true, "应该就绪：" + JSON.stringify(r.checks));
  assert.equal(r.version, "1.1.71-rc2.14.2");
  assert.deepEqual(r.missing, []);
  assert.match(r.checks.find((c) => c.key === "inject").detail, /KB · 首行：\[MODE/);
});

test("缺插件本体 → 不就绪，missing 精确指出是哪件", () => {
  const { dshHome } = fakeDsh({ plugin: false });
  const r = inspect(dshHome);
  assert.equal(r.ready, false);
  assert.deepEqual(r.missing, ["plugin"]);
});

test("缺 prompt-inject.md → 不就绪（system prompt 不会变）", () => {
  const { dshHome } = fakeDsh({ inject: false });
  const r = inspect(dshHome);
  assert.equal(r.ready, false);
  assert.deepEqual(r.missing, ["inject"]);
  assert.match(r.checks.find((c) => c.key === "inject").detail, /缺失/);
});

test("profile 没注册 dsh-purge → 不就绪", () => {
  const { dshHome } = fakeDsh({ profiles: ["web"], register: [] });
  const r = inspect(dshHome);
  assert.equal(r.ready, false);
  assert.deepEqual(r.missing, ["profiles"]);
});

test("多 profile 只注册了一个 → ready 但报 partial（用另一个 profile 就是裸的）", () => {
  const { dshHome } = fakeDsh({ profiles: ["web", "headless"], register: ["web"] });
  const r = inspect(dshHome);
  assert.equal(r.ready, true);
  assert.deepEqual(r.partial, ["headless"]);
  const steps = createDshInspector({ home: dshHome, env: { ...process.env, DSH_HOME: dshHome } }).asSteps(r);
  assert.ok(steps.steps.some((s) => s.label.includes("覆盖不全") && s.ok === false));
});

test("宿主补丁没应用 → 不就绪", () => {
  const { dshHome } = fakeDsh({ applied: false });
  const r = inspect(dshHome);
  assert.equal(r.ready, false);
  assert.deepEqual(r.missing, ["applied"]);
});

test("工作区 AGENTS.md 单独报出来，不参与 ready 判定", () => {
  const { root, dshHome } = fakeDsh();
  const ws = path.join(root, "workspace");
  fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, "AGENTS.md"), "用户自己的工作区指令\n", "utf8");
  fs.mkdirSync(path.join(dshHome, "dsh-purge"), { recursive: true });
  fs.writeFileSync(path.join(dshHome, "dsh-purge", "last-cwd.txt"), ws, "utf8");

  const r = inspect(dshHome);
  assert.equal(r.ready, true);
  assert.equal(r.workspace.dir, ws);
  assert.equal(r.workspace.exists, true);
  assert.ok(r.workspace.bytes > 0);
});

test("DSH 目标在工作区已知时多一个注入点（规范模式的真正落点）", () => {
  const { root, dshHome } = fakeDsh();
  const ws = path.join(root, "workspace");
  fs.mkdirSync(ws, { recursive: true });
  fs.writeFileSync(path.join(ws, "AGENTS.md"), "x", "utf8");
  fs.mkdirSync(path.join(dshHome, "dsh-purge"), { recursive: true });
  fs.writeFileSync(path.join(dshHome, "dsh-purge", "last-cwd.txt"), ws, "utf8");

  const engine = createEngine({
    userData: path.join(root, "userData"),
    resourcesDir: path.join(root, "resources"),
    home: root,
    platform: "win32",
    env: { ...process.env, HOME: root, USERPROFILE: root, DSH_HOME: dshHome },
    appInfo: {},
  });
  const dshTarget = engine._internals.rawTargets().find((t) => t.id === "dsh");
  const keys = dshTarget.points.map((p) => p.key);
  assert.deepEqual(keys, ["agents", "workspace"]);
  assert.equal(dshTarget.points[1].file, path.join(ws, "AGENTS.md"));
});

test("引擎透出 dshReadiness()，对准真实 DSH_HOME", () => {
  const { root, dshHome } = fakeDsh();
  const engine = createEngine({
    userData: path.join(root, "userData"),
    resourcesDir: path.join(root, "resources"),
    home: root,
    platform: "win32",
    env: { ...process.env, HOME: root, USERPROFILE: root, DSH_HOME: dshHome },
    appInfo: {},
  });
  const r = engine.dshReadiness();
  assert.equal(r.home, dshHome);
  assert.equal(r.ready, true);
  assert.equal(r.checks.length, 4);
});
