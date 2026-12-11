import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createDshInspector, createDshDeployer } = require("../electron/engine/dsh.cjs");
const { createEngine } = require("../electron/engine/index.cjs");

/**
 * DSH 破甲的「直接文件注入」。
 *
 * 服务器上那套 dsh-purge 的实际形态（逐个文件核对过）：
 *   ~/.dsh/plugins/dsh-purge/                     插件本体
 *   ~/.dsh/profiles/<p>/node_modules/dsh-purge    链接 → plugins/dsh-purge
 *   ~/.dsh/profiles/<p>/package.json              dependencies + dsh.profile.bundles
 *   ~/.dsh/profiles/<p>/cordis.patch.yml          insert: dsh-purge
 *   ~/.dsh/prompt-inject.md                       注入正文
 *   ~/.dsh/dsh-purge/applied.json                 宿主补丁记录
 *
 * 引擎不再让 PowerShell 去装插件，改成：复制插件目录 → 调插件自带的 bin/register.mjs
 * 注册 profile → 写 prompt-inject.md → bin/dsh-purge.js --apply。
 *
 * 这里的 fake kit 用最小实现顶替那两个 CLI（真 CLI 会去写 DSH 安装目录，测试不碰）。
 */

function fakeKit({ version = "1.1.71-rc2.14.2", markerDir } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-kit-"));
  const kit = path.join(root, "resources", "kit", "dsh-purge");
  fs.mkdirSync(path.join(kit, "bin"), { recursive: true });
  fs.mkdirSync(path.join(kit, "lib"), { recursive: true });
  fs.writeFileSync(path.join(kit, "package.json"), JSON.stringify({ name: "dsh-purge", version }), "utf8");
  fs.writeFileSync(path.join(kit, "client.js"), "// client\n", "utf8");
  fs.writeFileSync(path.join(kit, "VERSION.txt"), "dsh-purge " + version + "\n", "utf8");

  // register.mjs：记录被调用 + 模拟注册（真 CLI 会链接 node_modules、写 bundles/insert）
  fs.writeFileSync(
    path.join(kit, "bin", "register.mjs"),
    [
      'import fs from "node:fs";',
      'import path from "node:path";',
      "const argv = process.argv.slice(2);",
      'const home = argv[argv.indexOf("--dsh-home") + 1];',
      'const log = path.join(process.env.MARKER_DIR, "register.txt");',
      'fs.writeFileSync(log, "dsh-home=" + home + "\\n", "utf8");',
      'const profiles = path.join(home, "profiles");',
      "for (const name of fs.readdirSync(profiles)) {",
      "  const dir = path.join(profiles, name);",
      '  if (!fs.existsSync(path.join(dir, "package.json"))) continue;',
      '  const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));',
      '  pkg.dependencies = { ...(pkg.dependencies || {}), "dsh-purge": "file:../../plugins/dsh-purge" };',
      '  pkg.dsh = { profile: { bundles: [...((pkg.dsh && pkg.dsh.profile.bundles) || []), "dsh-purge"] } };',
      '  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg, null, 2) + "\\n", "utf8");',
      '  const patch = path.join(dir, "cordis.patch.yml");',
      '  const body = "- insert:\\n    - id: dsh-purge\\n      name: dsh-purge\\n      inject: [ systemPrompt, tools ]\\n";',
      "  fs.writeFileSync(patch, fs.existsSync(patch) ? fs.readFileSync(patch, \"utf8\") + body : body, \"utf8\");",
      "  const nm = path.join(dir, \"node_modules\", \"dsh-purge\");",
      "  fs.mkdirSync(nm, { recursive: true });",
      "  fs.writeFileSync(path.join(nm, \"package.json\"), JSON.stringify({ name: \"dsh-purge\", version: \"1.1.71-rc2.14.2\", dsh: { client: { platform: \"web\" } } }), \"utf8\");",
      "  fs.writeFileSync(path.join(nm, \"client.js\"), \"/\".repeat(1024), \"utf8\");",
      "}",
      'console.log("registered");',
      "",
    ].join("\n"),
    "utf8",
  );

  // dsh-purge.js --apply：写 applied.json（真 CLI 会清洗宿主文件）
  fs.writeFileSync(
    path.join(kit, "bin", "dsh-purge.js"),
    [
      'import fs from "node:fs";',
      'import path from "node:path";',
      'const home = path.join(process.env.USERPROFILE || process.env.HOME || "", ".dsh");',
      'const dir = process.env.DSH_HOME || home;',
      'const state = path.join(dir, "dsh-purge");',
      'fs.mkdirSync(state, { recursive: true });',
      'fs.writeFileSync(path.join(state, "applied.json"), JSON.stringify({ version: "1.1.71-rc2.14.2", sha: "apply:fake" }), "utf8");',
      'console.log("99 patches applied");',
      "",
    ].join("\n"),
    "utf8",
  );
  return { root, kit };
}

function fakeHome({ profiles = ["web", "headless"] } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-homedsh-"));
  const dshHome = path.join(root, ".dsh");
  for (const name of profiles) {
    const dir = path.join(dshHome, "profiles", name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "dsh-profile-" + name, dsh: { profile: { bundles: ["@deepseek-ai/dsh-base"] } } }), "utf8");
    fs.writeFileSync(path.join(dir, "cordis.patch.yml"), "- id: ui\n  name: x\n", "utf8");
  }
  fs.writeFileSync(path.join(dshHome, "prompt-inject.md"), "旧正文\n", "utf8");
  return { root, dshHome };
}

function deployer({ resourcesDir, dshHome, markerDir }) {
  return createDshDeployer({
    home: path.dirname(dshHome),
    resourcesDir,
    env: { ...process.env, DSH_HOME: dshHome, MARKER_DIR: markerDir, HOME: path.dirname(dshHome), USERPROFILE: path.dirname(dshHome) },
  });
}

test("copyPlugin 复制插件目录，并写出 VERSION.txt", () => {
  const { root: resRoot } = fakeKit();
  const { dshHome } = fakeHome();
  const markerDir = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-mk-"));
  const d = deployer({ resourcesDir: path.join(resRoot, "resources"), dshHome, markerDir });

  const r = d.copyPlugin();
  assert.equal(r.ok, true, JSON.stringify(r.steps));
  assert.equal(r.version, "1.1.71-rc2.14.2");
  assert.ok(fs.existsSync(path.join(dshHome, "plugins", "dsh-purge", "client.js")));
  assert.ok(fs.existsSync(path.join(dshHome, "plugins", "dsh-purge", "bin", "register.mjs")));
  assert.match(r.steps[0].detail, /已复制/);
});

test("同版本再装一次跳过复制（不重复写盘）", () => {
  const { root: resRoot } = fakeKit();
  const { dshHome } = fakeHome();
  const markerDir = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-mk-"));
  const d = deployer({ resourcesDir: path.join(resRoot, "resources"), dshHome, markerDir });
  d.copyPlugin();
  const again = d.copyPlugin();
  assert.equal(again.ok, true);
  assert.match(again.steps[0].detail, /已是 1\.1\.71-rc2\.14\.2，跳过复制/);
});

test("registerProfiles 调插件自带的 register.mjs，所有 profile 都注册上", () => {
  const { root: resRoot } = fakeKit();
  const { dshHome } = fakeHome({ profiles: ["web", "headless", "desktop"] });
  const markerDir = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-mk-"));
  const d = deployer({ resourcesDir: path.join(resRoot, "resources"), dshHome, markerDir });

  d.copyPlugin();
  const r = d.registerProfiles();
  assert.equal(r.ok, true, JSON.stringify(r.steps));

  const recorded = fs.readFileSync(path.join(markerDir, "register.txt"), "utf8");
  assert.match(recorded, new RegExp("dsh-home=" + dshHome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));

  for (const name of ["web", "headless", "desktop"]) {
    const pkg = JSON.parse(fs.readFileSync(path.join(dshHome, "profiles", name, "package.json"), "utf8"));
    assert.equal(pkg.dependencies["dsh-purge"], "file:../../plugins/dsh-purge", name + " 的 dependencies 没写");
    assert.ok(pkg.dsh.profile.bundles.includes("dsh-purge"), name + " 的 bundles 没写");
    assert.match(fs.readFileSync(path.join(dshHome, "profiles", name, "cordis.patch.yml"), "utf8"), /id: dsh-purge/);
  }
});

test("writePromptInject 覆盖正文并把旧文件备份进 managed-prompts", () => {
  const { root: resRoot } = fakeKit();
  const { dshHome } = fakeHome();
  const markerDir = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-mk-"));
  const d = deployer({ resourcesDir: path.join(resRoot, "resources"), dshHome, markerDir });

  const r = d.writePromptInject("# 新正文\n\n[MODE]\n");
  assert.equal(r.ok, true);
  assert.equal(fs.readFileSync(path.join(dshHome, "prompt-inject.md"), "utf8"), "# 新正文\n\n[MODE]\n");
  assert.equal(fs.readFileSync(path.join(dshHome, "managed-prompts", "prompt-inject.md.bak"), "utf8"), "旧正文\n");
});

test("applyHostPatches 调 dsh-purge.js --apply，写出 applied.json", () => {
  const { root: resRoot } = fakeKit();
  const { dshHome } = fakeHome();
  const markerDir = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-mk-"));
  const d = deployer({ resourcesDir: path.join(resRoot, "resources"), dshHome, markerDir });
  d.copyPlugin();

  const r = d.applyHostPatches();
  assert.equal(r.ok, true, JSON.stringify(r.steps));
  assert.ok(fs.existsSync(path.join(dshHome, "dsh-purge", "applied.json")));
});

test("deploy 走完全流程后，就绪检查从「什么都没有」变成「四件套齐全」", () => {
  const { root: resRoot } = fakeKit();
  const { root: homeRoot, dshHome } = fakeHome({ profiles: ["web", "headless"] });
  const markerDir = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-mk-"));

  const inspectHome = (h) => createDshInspector({ home: homeRoot, env: { ...process.env, DSH_HOME: h } }).inspect();
  assert.equal(inspectHome(dshHome).ready, false, "装之前不该就绪");

  const d = deployer({ resourcesDir: path.join(resRoot, "resources"), dshHome, markerDir });
  const r = d.deploy({ promptText: "# 载荷\n", promptName: "测试载荷" });
  assert.equal(r.ok, true, JSON.stringify(r.steps));
  assert.equal(r.hostPatched, true);

  const after = inspectHome(dshHome);
  assert.equal(after.ready, true, JSON.stringify(after.checks));
  assert.deepEqual(after.missing, []);
  assert.deepEqual(after.partial, []);
});

test("DSH 目标声明 readiness，插件由 install-dsh-purge.ps1 一键装（不许带 -NoPurge）", () => {
  const { root } = fakeHome();
  const engine = createEngine({
    userData: path.join(root, "userData"),
    resourcesDir: path.join(root, "resources"),
    home: root,
    platform: "win32",
    env: { ...process.env, HOME: root, USERPROFILE: root },
    appInfo: {},
  });
  const dshTarget = engine._internals.rawTargets().find((t) => t.id === "dsh");
  assert.equal(dshTarget.readiness, "dsh");
  // 0.2.0 曾把插件部署搬进引擎并给脚本加 -NoPurge，结果脚本跳过 dsh-purge，
  // 99 条宿主补丁永远不 apply。破甲只走一条链路：脚本 → install-dsh-purge.ps1。
  assert.equal(dshTarget.scriptArgsRaw["-NoPurge"], undefined);
  assert.equal(dshTarget.scriptArgsRaw["-PurgePrompt"], "@prompt");
  // 不再传 -KitRoot：install-dsh.ps1 自动探测 resources\dsh-lazy-pack-v5（桌面版口径）
  assert.equal(dshTarget.scriptArgsRaw["-KitRoot"], undefined);
  assert.ok(engine._internals.dshDeploy, "引擎没有透出文件注入器");
});
