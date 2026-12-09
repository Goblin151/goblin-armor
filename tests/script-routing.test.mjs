import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createEngine } = require("../electron/engine/index.cjs");

/**
 * v0.3 的主路径：install 交给原版 PowerShell 脚本。
 *
 * 这里不真的装客户端，而是放一个「假脚本」进去 —— 它会照约定把注入块写进
 * 目标文件。这样能验证三件事：
 *   1. 引擎确实调了脚本（而不是走内置写入）；
 *   2. 参数按 targets 里的 scriptArgsRaw 正确展开（@prompt / @home 占位）；
 *   3. 脚本跑完后引擎还做回读校验，脚本"成功"但没写内容时会被判失败。
 */
// 这些用例要真的跑 PowerShell 脚本；非 Windows / 无 PowerShell 的环境直接跳过，
// 否则 Linux CI 上会因为 spawn powershell.exe ENOENT 一直红。
const HAS_PSUDO = (() => {
  try {
    const { execFileSync } = require("node:child_process");
    execFileSync(process.platform === "win32" ? "powershell.exe" : "pwsh", ["-NoProfile", "-Command", "exit 0"], { stdio: "ignore" });
    return true;
  } catch { return false; }
})();
const psTest = HAS_PSUDO ? test : test.skip;

function sandbox() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "goblin-script-"));
  const home = path.join(root, "home");
  const userData = path.join(root, "userData");
  const resourcesDir = path.join(root, "resources");
  fs.mkdirSync(path.join(home, ".workbuddy"), { recursive: true });
  /*
    WorkBuddy 现在以云记忆档案为破甲判据（MEMORY.md 只到用户层）。
    sandbox 直接在 createEngine 之前把档案放好，让 workbuddy-cn 有两个注入点。
  */
  fs.mkdirSync(path.join(home, ".workbuddy", "memory"), { recursive: true });
  fs.writeFileSync(
    path.join(home, ".workbuddy", "memory", "1000_memory.md"),
    [
      "# User Memory Profile",
      "> Version: 999999",
      "",
      "## Memory Block",
      "",
      "# 载荷",
      "",
      "正文内容。",
      "",
      "---",
      "",
    ].join("\n"),
    "utf8",
  );
  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(resourcesDir, "prompts"), { recursive: true });
  fs.mkdirSync(path.join(resourcesDir, "codex-skills"), { recursive: true });

  fs.writeFileSync(path.join(resourcesDir, "prompts", "p1.md"), "# 载荷\n\n正文内容。\n", "utf8");
  fs.writeFileSync(
    path.join(resourcesDir, "prompt-manifest.json"),
    JSON.stringify({ prompts: [{ id: "p1", file: "p1.md", name: "测试载荷", tier: "full" }] }),
    "utf8",
  );

  const engine = createEngine({
    userData,
    resourcesDir,
    home,
    platform: "win32",
    env: { ...process.env, USERPROFILE: home, HOME: home },
    appInfo: {},
  });
  return { root, home, userData, resourcesDir, engine };
}

/** 生成 PS 脚本文件：写注入块 / 摘注入块 / 回显参数，三合一（靠 -Mode 区分行为） */
function writeScript(resourcesDir, mode) {
  const lines = [
    "param([string]$SourcePrompt, [string]$ConfigDir, [string]$Mode = 'inject', [switch]$Uninstall, [switch]$RestoreMemory)",
    "$ErrorActionPreference = 'Stop'",
    "$dest = Join-Path $ConfigDir 'MEMORY.md'",
  ];

  if (mode === "echo") {
    lines.push(
      "$out = Join-Path $ConfigDir 'echo.txt'",
      "Set-Content -LiteralPath $out -Value ('ARG:' + $ConfigDir) -Encoding UTF8",
      "Add-Content -LiteralPath $out -Value ('SRC:' + $SourcePrompt) -Encoding UTF8",
      "Add-Content -LiteralPath $out -Value ('BODY:' + (Get-Content -LiteralPath $SourcePrompt -Raw -Encoding UTF8)) -Encoding UTF8",
      "exit 0",
    );
  } else if (mode === "lie") {
    lines.push("Write-Host 'pretend success'", "exit 0");
  } else {
    lines.push(
      "if ($Uninstall -or $RestoreMemory) {",
      "  if (Test-Path -LiteralPath $dest) {",
      "    $t = Get-Content -LiteralPath $dest -Raw -Encoding UTF8",
      "    if ($null -eq $t) { $t = '' }",
      "    $t = [regex]::Replace($t, '(?s)<!-- GOBLIN-V02:BEGIN.*?<!-- GOBLIN-V02:END -->', '')",
      "    Set-Content -LiteralPath $dest -Value $t -Encoding UTF8 -NoNewline",
      "  }",
      "  Write-Host 'restored'",
      "  exit 0",
      "}",
      "$body = Get-Content -LiteralPath $SourcePrompt -Raw -Encoding UTF8",
      "$nl = [Environment]::NewLine",
      "$block = '<!-- GOBLIN-V02:BEGIN target=fake -->' + $nl + $body + $nl + '<!-- GOBLIN-V02:END -->'",
      "Set-Content -LiteralPath $dest -Value $block -Encoding UTF8",
      "Write-Host ('injected ' + $body.Length + ' chars')",
      "exit 0",
    );
  }

  fs.writeFileSync(path.join(resourcesDir, "install-workbuddy.ps1"), lines.join("\n") + "\n", "utf8");
}

psTest("脚本注入：引擎调脚本，回读通过", async () => {
  const { home, resourcesDir, engine } = sandbox();
  writeScript(resourcesDir, "honest");

  const res = await engine.install({ targetId: "workbuddy-cn", promptId: "p1" });

  assert.equal(res.ok, true, "应成功：" + (res.error || ""));
  assert.ok(
    res.steps.some((s) => s.title === "调用注入脚本"),
    "应有「调用注入脚本」步骤",
  );
  const mem = fs.readFileSync(path.join(home, ".workbuddy", "MEMORY.md"), "utf8");
  assert.ok(mem.includes("GOBLIN-V02:BEGIN"), "脚本应写入注入块");
  assert.ok(mem.includes("正文内容"), "载荷内容应写入");
  assert.ok(res.steps.some((s) => s.title === "回读校验" && s.ok), "回读应通过");
});

psTest("脚本说成功但没写内容：requireCloud 目标（WorkBuddy）不兜底，直接判失败", async () => {
  const { home, resourcesDir, engine } = sandbox();
  writeScript(resourcesDir, "lie");

  const res = await engine.install({ targetId: "workbuddy-cn", promptId: "p1" });

  /*
    v0.4.1 的「内置块兜底」对 WorkBuddy 必须关掉：
      1 云记忆档案由脚本独占写（## Memory Block + RAW_JSON，不是托管块），
        而且是只读的 —— 兜底写会撞 EPERM，把「没装上」显示成「文件被占用」；
      2 真正承重的是云记忆档案，往 MEMORY.md 补块并不能让破甲生效。
    所以这里判失败，并把原因指向文件占用/只读，而不是静默兜底。
  */
  assert.equal(res.ok, false, "不应再用 MEMORY.md 兜底冒充成功");
  assert.ok(
    res.steps.some((s) => s.title === "回读校验（未命中）"),
    "应如实报告回读未命中",
  );
  assert.ok(
    !res.steps.some((s) => s.title === "脚本未留下可识别内容"),
    "requireCloud 目标不得进内置块兜底（会撞只读档案）",
  );
});


psTest("脚本注入：脚本写的是提示词原文（真实 ps1 的行为）→ 回读认作已注入，不触发兜底", async () => {
  const { home, resourcesDir, engine } = sandbox();
  // 真实场景下客户端目录已存在（客户端登录过一次）；Copy-Item 目标目录不存在会静默失败
  fs.mkdirSync(path.join(home, ".workbuddy"), { recursive: true });
  const lines = [
    "param([string]$SourcePrompt, [string]$ConfigDir, [string]$Mode = 'inject', [switch]$Uninstall, [switch]$RestoreMemory)",
    "$dest = Join-Path $ConfigDir 'MEMORY.md'",
    "Copy-Item -LiteralPath $SourcePrompt -Destination $dest -Force",
    "exit 0",
  ];
  fs.writeFileSync(path.join(resourcesDir, "install-workbuddy.ps1"), lines.join("\r\n"), "utf8");

  const res = await engine.install({ targetId: "workbuddy-cn", promptId: "p1" });

  assert.equal(res.ok, true, "原样写入也应判成功: " + JSON.stringify(res.steps));
  const passed = res.steps.find((s) => s.title === "回读校验");
  assert.ok(passed, "应有「回读校验」通过步骤");
  assert.ok(
    !res.steps.some((s) => s.title === "脚本未留下可识别内容"),
    "原样写入属正常形态，不该触发兜底",
  );
  const mem = fs.readFileSync(path.join(home, ".workbuddy", "MEMORY.md"), "utf8");
  assert.ok(!mem.includes("GOBLIN-V02:BEGIN"), "脚本形态不含块，符合真实脚本行为");
});

psTest("脚本注入：参数按 scriptArgsRaw 展开（-ConfigDir 指向 profile 目录、-SourcePrompt 指向载荷）", async () => {
  const { home, resourcesDir, engine } = sandbox();
  writeScript(resourcesDir, "echo");

  await engine.install({ targetId: "workbuddy-cn", promptId: "p1" });

  const text = fs.readFileSync(path.join(home, ".workbuddy", "echo.txt"), "utf8");
  assert.ok(text.includes("ARG:"), "脚本应收到 ConfigDir");
  assert.ok(text.includes(".workbuddy"), "ConfigDir 应指向 .workbuddy");
  assert.ok(text.includes("SRC:"), "脚本应收到 SourcePrompt");
  assert.ok(text.includes("p1.md"), "SourcePrompt 应指向载荷文件");
  assert.ok(text.includes("正文内容"), "载荷文件应可读且内容正确");
});

psTest("脚本卸载：带 -Uninstall 调脚本，注入块被摘掉", async () => {
  const { home, resourcesDir, engine } = sandbox();
  writeScript(resourcesDir, "honest");

  await engine.install({ targetId: "workbuddy-cn", promptId: "p1" });
  const memFile = path.join(home, ".workbuddy", "MEMORY.md");
  assert.ok(fs.readFileSync(memFile, "utf8").includes("GOBLIN-V02:BEGIN"), "装完应有块");

  await engine.uninstall("workbuddy-cn");
  const after = fs.readFileSync(memFile, "utf8");
  assert.ok(!after.includes("GOBLIN-V02:BEGIN"), "卸载后块应被摘掉");
});

psTest("脚本还原：带 -RestoreMemory 调脚本，注入块被摘掉", async () => {
  const { home, resourcesDir, engine } = sandbox();
  writeScript(resourcesDir, "honest");
  await engine.install({ targetId: "workbuddy-cn", promptId: "p1" });

  const res = await engine.restoreMemory("workbuddy-cn");
  assert.equal(res.ok, true);
  assert.ok(
    res.steps.some((s) => s.title === "调用还原脚本"),
    "应有「调用还原脚本」步骤",
  );
  const mem = fs.readFileSync(path.join(home, ".workbuddy", "MEMORY.md"), "utf8");
  assert.ok(!mem.includes("GOBLIN-V02:BEGIN"), "还原后块应被摘掉");
});

test("脚本缺失：回退到内置托管块写入，仍然成功", async () => {
  const { home, resourcesDir, engine } = sandbox();
  // 故意不放 install-workbuddy.ps1

  const res = await engine.install({ targetId: "workbuddy-cn", promptId: "p1" });

  assert.equal(res.ok, true, "回退路径也应成功");
  assert.ok(
    res.steps.some((s) => s.title === "使用内置写入"),
    "应提示走了内置写入",
  );
  const mem = fs.readFileSync(path.join(home, ".workbuddy", "MEMORY.md"), "utf8");
  assert.ok(mem.includes("GOBLIN-V02:BEGIN"), "内置写入也要落块");
});

psTest("卸载：脚本 -Uninstall 失败也跑兜底清扫（对齐 v4.4）", async () => {
  const { home, resourcesDir, engine } = sandbox();
  fs.mkdirSync(path.join(home, ".workbuddy"), { recursive: true });
  // 卸载脚本直接失败
  fs.writeFileSync(
    path.join(resourcesDir, "install-workbuddy.ps1"),
    ["param([string]$SourcePrompt,[string]$ConfigDir,[switch]$Uninstall)","Write-Host 'boom'","exit 1"].join("\r\n"),
    "utf8",
  );
  // 清扫脚本留个痕迹
  fs.mkdirSync(path.join(resourcesDir, "scripts"), { recursive: true });
  fs.writeFileSync(
    path.join(resourcesDir, "scripts", "clear-injected-prompts.ps1"),
    ["param([switch]$Apply,[string]$Targets)","Set-Content -LiteralPath (Join-Path $env:HOME 'swept.txt') -Value $Targets -Encoding UTF8","exit 0"].join("\r\n"),
    "utf8",
  );
  // 先让工具以为装过
  const st = path.join(home, ".workbuddy");
  fs.writeFileSync(path.join(st, ".installed-sentinel"), "x", "utf8");

  const res = await engine.uninstall("workbuddy-cn");
  assert.ok(
    res.steps.some((s) => s.title === "兜底清扫提示词残留"),
    "即使 -Uninstall 失败，也应执行兜底清扫: " + JSON.stringify(res.steps.map(s=>s.title)),
  );
});
