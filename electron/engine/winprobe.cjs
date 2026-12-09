"use strict";
/*
  Windows 侧的一次性查询器：注册表卸载项 / 开始菜单快捷方式 / 正在运行的进程。

  为什么要合并成一次
  ------------------
  一次 PowerShell 启动在虚拟机上就要 0.8~1.5s，三个查询分三次跑就是三四秒，
  UI 一按「检查候选路径」就卡住。这里用**一次** -NoProfile 调用把三份数据
  一起吐成 JSON，Node 侧缓存 60 秒；后续所有目标的定位都吃这份缓存。

  失败即空：虚拟机里没有某个键、WScript 被策略拦、Get-Process 拿不到 Path，
  都只是少了证据，定位器会照常用其它手段（环境变量 / 默认目录 / 盘符扫描）。
*/

const { execFileSync } = require("node:child_process");

const CACHE_MS = 60 * 1000;
let cache = null;

const PS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$out = [ordered]@{ registry = @(); shortcuts = @(); processes = [ordered]@{} }
$keys = @(
  'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
foreach ($k in $keys) {
  Get-ItemProperty $k | ForEach-Object {
    if ($_.DisplayName) {
      $out.registry += [ordered]@{
        name = [string]$_.DisplayName
        location = [string]$_.InstallLocation
        icon = [string]$_.DisplayIcon
      }
    }
  }
}
$sh = New-Object -ComObject WScript.Shell
$dirs = @(
  (Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs'),
  (Join-Path $env:ProgramData 'Microsoft\\Windows\\Start Menu\\Programs')
)
foreach ($d in $dirs) {
  if (-not (Test-Path -LiteralPath $d)) { continue }
  Get-ChildItem -LiteralPath $d -Recurse -Filter *.lnk -ErrorAction SilentlyContinue | Select-Object -First 400 | ForEach-Object {
    try {
      $t = $sh.CreateShortcut($_.FullName).TargetPath
      if ($t -and $t.ToLower().EndsWith('.exe')) { $out.shortcuts += $t }
    } catch { }
  }
}
Get-Process | Where-Object { $_.Path } | ForEach-Object {
  $n = ($_.ProcessName + '.exe').ToLower()
  if (-not $out.processes.Contains($n)) { $out.processes[$n] = [string]$_.Path }
}
$out | ConvertTo-Json -Depth 4 -Compress
`;

/**
 * 读一次 Windows 侧数据（带缓存）。非 Windows 直接返回空。
 * @returns {{registry: Array, shortcuts: string[], processes: Object, ok: boolean, error?: string}}
 */
function queryWindows({ platform = process.platform, force = false, timeout = 12000 } = {}) {
  const empty = { registry: [], shortcuts: [], processes: {}, ok: false };
  if (platform !== "win32") return { ...empty, error: "非 Windows，跳过注册表/快捷方式/进程查询" };
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.data;
  try {
    const out = execFileSync(
      "powershell",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", PS_SCRIPT],
      { encoding: "utf8", timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
    );
    const trimmed = String(out || "").trim();
    const json = trimmed ? JSON.parse(trimmed) : {};
    const data = {
      registry: Array.isArray(json.registry) ? json.registry : json.registry ? [json.registry] : [],
      shortcuts: Array.isArray(json.shortcuts) ? json.shortcuts : json.shortcuts ? [json.shortcuts] : [],
      processes: json.processes || {},
      ok: true,
    };
    cache = { at: Date.now(), data };
    return data;
  } catch (e) {
    const data = { ...empty, error: String((e && e.message) || e) };
    // 失败也缓存（短一点），避免每次点按钮都等一次超时
    cache = { at: Date.now() - CACHE_MS + 10 * 1000, data };
    return data;
  }
}

function resetCache() {
  cache = null;
}

module.exports = { queryWindows, resetCache };
