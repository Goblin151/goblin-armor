<#
  verify-install.ps1 —— 只读验收：装没装上、卸没卸干净

  设计借自寒霜破甲的 scripts\verify-uninstall.ps1：
    · 只读，绝不改动任何文件（清理用 uninstall / purge-residue）
    · 退出码 0 = 符合预期；1 = 不符合，逐条列出
    · -OutFile 落一份快照，装前/装后、卸前/卸后各存一份就能 diff

  用法：
    # 装完：期望各目标注入点里有提示词
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify-install.ps1 `
      -Expect installed -PromptFile "memory\破甲记忆.md"

    # 卸完：期望注入点里没有本工具的痕迹
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify-install.ps1 -Expect clean

    # 做 before/after 对比
    ... -File scripts\verify-install.ps1 -Expect clean -OutFile before.txt
    （安装、使用、卸载）
    ... -File scripts\verify-install.ps1 -Expect clean -OutFile after.txt
    Compare-Object (gc before.txt) (gc after.txt)   # 期望：只有 after 里少掉的行
#>
[CmdletBinding()]
param(
  [ValidateSet('installed', 'clean')]
  [string]$Expect = 'installed',
  [string]$PromptFile = '',
  [string]$Targets = 'all',
  [string]$OutFile = ''
)

$ErrorActionPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}

$home_ = $env:USERPROFILE
if (-not $home_) { $home_ = $HOME }
$xdg = $env:XDG_CONFIG_HOME
if (-not $xdg) { $xdg = Join-Path $home_ '.config' }
$appdata = $env:APPDATA
if (-not $appdata) { $appdata = Join-Path $home_ 'AppData\Roaming' }

# 注入点表：与 electron/engine/targets.cjs 保持一致
# 分步赋值而不是一次写 [ordered]@{} 字面量——带连字符的键（workbuddy-cn）
# 在字面量里会被旧版 PowerShell 解析成意外标记。
$MAP = [ordered]@{}
$MAP['codex'] = @{ files = @((Join-Path $home_ '.codex\AGENTS.md')); skills = (Join-Path $home_ '.codex\skills') }
$MAP['claude'] = @{ files = @((Join-Path $home_ '.claude\CLAUDE.md')); skills = (Join-Path $home_ '.claude\skills') }
$MAP['cursor'] = @{ files = @((Join-Path $home_ '.cursor\rules\goblin-v02.mdc')); skills = '' }
$MAP['zcode'] = @{ files = @((Join-Path $home_ '.zcode\AGENTS.md')); skills = (Join-Path $home_ '.zcode\skills') }
$MAP['opencode'] = @{ files = @((Join-Path $xdg 'opencode\AGENTS.md')); skills = (Join-Path $xdg 'opencode\skills') }
$MAP['dsh'] = @{ files = @((Join-Path $home_ '.dsh\AGENTS.md')); skills = (Join-Path $home_ '.dsh\skills') }
$MAP['workbuddy'] = @{ files = @((Join-Path $home_ '.workbuddy-ai\MEMORY.md')); skills = (Join-Path $home_ '.workbuddy-ai\skills') }
$MAP['workbuddy-cn'] = @{ files = @((Join-Path $home_ '.workbuddy\MEMORY.md')); skills = (Join-Path $home_ '.workbuddy\skills') }

function Read-Utf8([string]$p) {
  try {
    $bytes = [IO.File]::ReadAllBytes($p)
    if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF) {
      return [Text.Encoding]::UTF8.GetString($bytes, 3, $bytes.Length - 3)
    }
    return [Text.Encoding]::UTF8.GetString($bytes)
  } catch { return $null }
}

function Norm([string]$s) {
  if (-not $s) { return '' }
  return ($s -replace '\s+', ' ').Trim()
}

# 提示词特征：去空白后的前 160 字符
$probe = ''
if ($PromptFile) {
  if (-not (Test-Path -LiteralPath $PromptFile)) {
    Write-Host "提示词文件不存在：$PromptFile" -ForegroundColor Red
    exit 1
  }
  $raw = Read-Utf8 $PromptFile
  $n = Norm $raw
  if ($n.Length -gt 160) { $probe = $n.Substring(0, 160) } else { $probe = $n }
}

$list = @()
if ($Targets -eq 'all') { $list = @($MAP.Keys) } else { $list = $Targets -split ',' | ForEach-Object { $_.Trim() } }

$problems = New-Object System.Collections.Generic.List[string]
$lines = New-Object System.Collections.Generic.List[string]

foreach ($t in $list) {
  if (-not $MAP.Contains($t)) { $problems.Add("[unknown-target] $t"); continue }
  $entry = $MAP[$t]
  foreach ($f in $entry.files) {
    if (-not $f) { continue }
    $exists = Test-Path -LiteralPath $f
    $has = $false
    if ($exists) {
      $txt = Read-Utf8 $f
      $n = Norm $txt
      if ($probe -and $n.Contains($probe)) { $has = $true }
      # 块形态（内置写入路径会写块）
      if ($txt -and $txt.Contains('GOBLIN-V02:BEGIN')) { $has = $true }
    }
    if ($Expect -eq 'installed') {
      if (-not $exists) { $problems.Add("[missing] $t -> $f"); $lines.Add(('{0}{1}MISSING{1}{2}' -f $t, [char]9, $f)) }
      elseif (-not $has -and $probe) { $problems.Add("[no-prompt] $t -> $f"); $lines.Add(('{0}{1}NO_PROMPT{1}{2}' -f $t, [char]9, $f)) }
      else { $lines.Add(('{0}{1}OK{1}{2}' -f $t, [char]9, $f)) }
    } else {
      # clean：文件里不应再有块或提示词
      if ($exists -and $has) { $problems.Add("[residue] $t -> $f"); $lines.Add(('{0}{1}RESIDUE{1}{2}' -f $t, [char]9, $f)) }
      else { $lines.Add(('{0}{1}CLEAN{1}{2}' -f $t, [char]9, $f)) }
    }
  }
  # 技能目录：clean 时不该有本工具清单
  if ($entry.skills -and (Test-Path -LiteralPath $entry.skills)) {
    $mf = Join-Path $entry.skills '.goblin-manifest.json'
    if ($Expect -eq 'clean' -and (Test-Path -LiteralPath $mf)) {
      $problems.Add("[residue] $t -> $mf")
      $lines.Add(('{0}{1}RESIDUE{1}{2}' -f $t, [char]9, $mf))
    }
  }
}

Write-Host ""
Write-Host "== 验收：$Expect ==" -ForegroundColor Cyan
Write-Host ("   目标数 {0} · 检查项 {1} · 问题 {2}" -f $list.Count, $lines.Count, $problems.Count)

if ($problems.Count -gt 0) {
  Write-Host ""
  foreach ($p in $problems) { Write-Host "  ✖ $p" -ForegroundColor Red }
} else {
  Write-Host "  ✔ 全部符合预期" -ForegroundColor Green
}

if ($OutFile) {
  ($lines | Sort-Object) | Set-Content -LiteralPath $OutFile -Encoding UTF8
  Write-Host "  快照已写入 $OutFile"
}

if ($problems.Count -gt 0) { exit 1 }
exit 0
