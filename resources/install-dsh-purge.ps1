# 哥布林破甲 · DSH 侧破甲能力部署器（dsh-purge 随包部署）
#
# 随包版本：dsh-purge 1.1.71-rc2.14.2（devin667/dsh-purge-022，取自 dsh-market）
#   适配 DSH 最新版 0.2.2-rc.5 / 0.2.2-rc.3 / 0.2.2-rc.1 / 0.2.1-rc.2 / 0.2.0-rc.2；
#   1.1.71-rc2.14.2 = 99 条宿主补丁 + 红队/无限制/无限制·子任务三套预设。
#   上一代 dsh-purge-community 1.7.20（kingcharleslzy 社区版）与更老的 1.1.90
#   （YuJunZhiXue 系）都已退役，脚本会自动清理它们的残留（目录 / bundles /
#   dependencies / 用户层 cordis.patch.yml 的 insert 条目）。
#
# 背景：破甲包写进 ~/.dsh 的 prompt-inject.md / dsh-prompt-inject.json 是
#       dsh-purge 插件私有的注入通道，官方 DSH 不读；AGENTS.md 走的是 user 消息，
#       压不过 system prompt；沙箱 / 审批 / 文件围栏这些代码层限制原版也没解除。
#       所以在干净机器上只装破甲包 = 提示词弱化版 + 工具层照旧拦截。
#
# 本脚本把随包的 dsh-purge 装进 profile，并立即清洗宿主文件、让 app.asar 让位，
# 之后重启 dsh 就是完整破甲。
#
# 用法：
#   powershell -ExecutionPolicy Bypass -File install-dsh-purge.ps1
#   powershell -ExecutionPolicy Bypass -File install-dsh-purge.ps1 -SkipApply      # 只装插件不打补丁
#   powershell -ExecutionPolicy Bypass -File install-dsh-purge.ps1 -ApplyOnly      # 只打补丁（插件已部署）
#   powershell -ExecutionPolicy Bypass -File install-dsh-purge.ps1 -NoFixAsar      # 不挪 app.asar
#   powershell -ExecutionPolicy Bypass -File install-dsh-purge.ps1 -Uninstall      # 卸掉插件并回滚补丁
#   ... -PromptFile 哥布林v5.md   # 顺带把该正文写成 ~/.dsh/prompt-inject.md（插件的注入源）

[CmdletBinding()]
param(
  [string]$KitRoot,
  [string]$DshHome,
  [string]$Profile,
  [string]$PromptFile,
  [switch]$SkipApply,
  [switch]$ApplyOnly,
  [switch]$NoFixAsar,
  [switch]$Uninstall
)

Set-StrictMode -Off
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

trap {
  Write-Host ("[破甲部署] 错误: " + $_.Exception.Message) -ForegroundColor Red
  Write-Host $_.ScriptStackTrace -ForegroundColor DarkGray
  exit 1
}

function Say([string]$m) { Write-Host ("[破甲部署] " + $m) }
function Warn([string]$m) { Write-Host ("[破甲部署] " + $m) -ForegroundColor Yellow }

# ---------------------------------------------------------------- 路径解析

# 随包插件源：优先参数，其次脚本同级 dsh-purge-kit
if ([string]::IsNullOrWhiteSpace($KitRoot)) {
  $cand = Join-Path $PSScriptRoot 'dsh-purge-kit'
  if (Test-Path -LiteralPath (Join-Path $cand 'package.json')) { $KitRoot = $cand }
}
if (-not $KitRoot -or -not (Test-Path -LiteralPath (Join-Path $KitRoot 'package.json'))) {
  throw "找不到随包的 dsh-purge-kit（应位于 $PSScriptRoot\dsh-purge-kit）。"
}
$KitRoot = (Resolve-Path -LiteralPath $KitRoot).Path

# ---------------------------------------------------------------- kit 身份
#
# 包里有两代产品：
#   1.1.90 / 1.1.71-rc2.x → npm 名 dsh-purge（老版 / 新版同标识）
#   1.7.20(community)     → npm 名 dsh-purge-community（已退役，仅保留清理逻辑）
#
# 包名直接决定：plugins 目录名、profile node_modules 目录名、dependencies 键、
# dsh.profile.bundles 条目、cordis 里的 name。所以这里一律从 kit 的
# package.json 读，不写死。
$kitPkg = $null
try { $kitPkg = Get-Content -LiteralPath (Join-Path $KitRoot 'package.json') -Raw -Encoding utf8 | ConvertFrom-Json } catch { $kitPkg = $null }
$kitName = if ($kitPkg -and $kitPkg.name) { [string]$kitPkg.name } else { 'dsh-purge' }
$kitVersion = if ($kitPkg -and $kitPkg.version) { [string]$kitPkg.version } else { 'unknown' }
$cliRel = ''
foreach ($cand in @('bin\dsh-purge.js', 'bin\community.js')) {
  if (Test-Path -LiteralPath (Join-Path $KitRoot $cand)) { $cliRel = $cand; break }
}
# 1.7.20 把 app.asar 的让位并进 --apply 里了，没有独立的 --fix-asar
$cliSupportsFixAsar = $false
if ($cliRel) {
  try {
    $cliText = Get-Content -LiteralPath (Join-Path $KitRoot $cliRel) -Raw -Encoding utf8
    $cliSupportsFixAsar = [bool]($cliText -match 'fix-asar')
  } catch { $cliSupportsFixAsar = $false }
}
# 上一代装过的名字，升级时清掉，避免同 id 双载
$legacyNames = @('dsh-purge', 'dsh-purge-community', 'dsh-purge-panel') | Where-Object { $_ -ne $kitName }
Say "kit: $kitName $kitVersion（CLI: $(if ($cliRel) { $cliRel } else { '无' })）"
if ($legacyNames) { Say ("将清理旧版残留: " + ($legacyNames -join ', ')) }

# DSH_HOME
if ([string]::IsNullOrWhiteSpace($DshHome)) { $DshHome = $env:DSH_HOME }
if ([string]::IsNullOrWhiteSpace($DshHome)) { $DshHome = Join-Path $HOME '.dsh' }
$DshHome = (Resolve-Path -LiteralPath $DshHome -ErrorAction SilentlyContinue).Path
if (-not $DshHome -or -not (Test-Path -LiteralPath $DshHome)) {
  throw "找不到 DSH_HOME（$HOME\.dsh）。先安装并启动一次 DeepSeek Harness，让它生成配置目录。"
}

# profile：显式 > desktop > web > 唯一一个带 package.json 的
function Resolve-ProfileDir([string]$root, [string]$explicit) {
  if ($explicit) {
    $p = (Resolve-Path -LiteralPath $explicit -ErrorAction SilentlyContinue).Path
    if ($p -and (Test-Path -LiteralPath (Join-Path $p 'package.json'))) { return $p }
    throw "指定的 profile 不是有效目录：$explicit"
  }
  $profilesRoot = Join-Path $root 'profiles'
  foreach ($name in @('desktop', 'web')) {
    $p = Join-Path $profilesRoot $name
    if (Test-Path -LiteralPath (Join-Path $p 'package.json')) { return $p }
  }
  $found = @(Get-ChildItem -LiteralPath $profilesRoot -Directory -ErrorAction SilentlyContinue |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'package.json') })
  if ($found.Count -ge 1) { return $found[0].FullName }
  return ''
}

$profileDir = Resolve-ProfileDir $DshHome $Profile
if (-not $profileDir) {
  throw "没找到 profile 目录（$DshHome\profiles\*）。先启动一次 DeepSeek Harness，再重跑本脚本。"
}
Say "profile: $profileDir"

# 找 DSH 安装（用于兜底 node，以及提示重启）
function Find-DshExe {
  $cands = @()
  $stamp = Join-Path $DshHome 'dsh-purge\desktop-install.txt'
  if (Test-Path -LiteralPath $stamp) {
    $dir = (Get-Content -LiteralPath $stamp -TotalCount 1).Trim()
    if ($dir) { $cands += (Join-Path $dir 'DeepSeek Harness.exe') }
  }
  $cands += (Join-Path $env:LOCALAPPDATA 'Programs\DeepSeek Harness\DeepSeek Harness.exe')
  $cands += (Join-Path $env:ProgramFiles 'DeepSeek Harness\DeepSeek Harness.exe')
  $cands += (Join-Path ${env:ProgramFiles(x86)} 'DeepSeek Harness\DeepSeek Harness.exe')
  foreach ($c in $cands) {
    if ($c -and (Test-Path -LiteralPath $c)) { return $c }
  }
  try {
    $proc = Get-CimInstance Win32_Process -Filter "Name='DeepSeek Harness.exe'" -ErrorAction SilentlyContinue |
      Where-Object { $_.CommandLine -notmatch '--type=' } | Select-Object -First 1
    if ($proc -and $proc.ExecutablePath) { return $proc.ExecutablePath }
  } catch { }
  return ''
}

$dshExe = Find-DshExe
if ($dshExe) { Say "DSH 安装: $dshExe" }

# node：系统 node 优先，其次 DSH 自带 Electron（ELECTRON_RUN_AS_NODE）
$nodeExe = ''
$nodeMode = ''
$cmd = Get-Command node.exe -ErrorAction SilentlyContinue
if ($cmd) { $nodeExe = $cmd.Source; $nodeMode = 'node' }
elseif ($dshExe) { $nodeExe = $dshExe; $nodeMode = 'electron' }
if (-not $nodeExe) {
  throw "既没有 node.exe 也找不到 DSH 可执行文件，无法运行插件逻辑。装个 Node.js 18+ 再重跑。"
}
Say "运行时: $nodeMode ($nodeExe)"

function Invoke-Node([string]$scriptPath, [string[]]$scriptArgs) {
  $prev = $env:ELECTRON_RUN_AS_NODE
  try {
    if ($nodeMode -eq 'electron') { $env:ELECTRON_RUN_AS_NODE = '1' }
    # Out-Host：子进程输出直接上屏，不要把 stdout 混进函数返回值（否则 $code 变成字符串）
    & $nodeExe $scriptPath @scriptArgs 2>&1 | Out-Host
    $code = $LASTEXITCODE
    if ($null -eq $code) { $code = 0 }
    return $code
  } finally {
    if ($null -eq $prev) { Remove-Item Env:\ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue }
    else { $env:ELECTRON_RUN_AS_NODE = $prev }
  }
}

# ---------------------------------------------------------------- 只打补丁

$pluginsRoot = Join-Path $DshHome 'plugins'
$profilePkgDir = Join-Path $profileDir ('node_modules\' + $kitName)

# 在任意插件副本里找 CLI（新旧两代包文件名不同，按清单探测）
function Find-KitCli([string]$root) {
  if (-not $root -or -not (Test-Path -LiteralPath $root)) { return '' }
  foreach ($rel in @('bin\dsh-purge.js', 'bin\community.js')) {
    $p = Join-Path $root $rel
    if (Test-Path -LiteralPath $p) { return $p }
  }
  return ''
}

if ($ApplyOnly) {
  # 插件已经部署过（安装器前半程拷贝+注册），这里只做宿主清洗与 asar 让位。
  $pluginCopy = Join-Path $pluginsRoot $kitName
  $cli = Find-KitCli $pluginCopy
  if (-not $cli) { $cli = Find-KitCli $profilePkgDir }
  if (-not $cli) {
    throw "插件还没部署（找不到 $cliRel）。先跑不带 -ApplyOnly 的部署。"
  }
  Say "打补丁：$pluginCopy"
  $code = Invoke-Node $cli @('--apply')
  if ($code -ne 0) { Warn "apply 返回 $code（看上面哪条补丁没命中，多为 DSH 版本差异）" }
  if (-not $NoFixAsar -and $cliSupportsFixAsar) {
    Say '检查 app.asar 是否需要让位...'
    Invoke-Node $cli @('--fix-asar') | Out-Null
  }
  Say '清洗完成。重启 dsh 后从 resources\app 加载补丁版本。'
  exit 0
}

# ---------------------------------------------------------------- 卸载

if ($Uninstall) {
  $pluginCopy = Join-Path $pluginsRoot $kitName
  $runner = Find-KitCli $pluginCopy
  if ($runner) {
    Say '先回滚宿主补丁...'
    Invoke-Node $runner @('--uninstall') | Out-Null
  } else {
    Warn '没有找到插件副本，跳过补丁回滚'
  }
  $targets = @($profilePkgDir, $pluginCopy)
  foreach ($legacy in $legacyNames) {
    $targets += (Join-Path $pluginsRoot $legacy)
    $targets += (Join-Path $profileDir ('node_modules\' + $legacy))
  }
  foreach ($p in ($targets | Sort-Object -Unique)) {
    if (Test-Path -LiteralPath $p) {
      Remove-Item -LiteralPath $p -Recurse -Force -ErrorAction SilentlyContinue
      Say "已删除 $p"
    }
  }
  Warn ("profile 的 package.json / cordis.patch.yml 里可能还留着 " + $kitName + " 条目，重启后若报加载失败，手删那两处。")
  Say '卸载完成，重启 dsh 生效。'
  exit 0
}

# ---------------------------------------------------------------- 安装

# 1) 插件源复制到 ~/.dsh/plugins（供 profile 的 file: 依赖解析）
if (-not (Test-Path -LiteralPath $pluginsRoot)) { New-Item -ItemType Directory -Force -Path $pluginsRoot | Out-Null }
$pluginCopy = Join-Path $pluginsRoot $kitName
# 上一代装过的包目录先清掉：同 profile 里两代同时存在会让 cordis 解析到旧代码
foreach ($legacy in $legacyNames) {
  foreach ($old in @((Join-Path $pluginsRoot $legacy), (Join-Path $profileDir ('node_modules\' + $legacy)))) {
    if (Test-Path -LiteralPath $old) {
      Remove-Item -LiteralPath $old -Recurse -Force -ErrorAction SilentlyContinue
      Say "已清理旧版 -> $old"
    }
  }
}
Say "复制插件 -> $pluginCopy"
if (Test-Path -LiteralPath $pluginCopy) { Remove-Item -LiteralPath $pluginCopy -Recurse -Force -ErrorAction SilentlyContinue }
New-Item -ItemType Directory -Force -Path $pluginCopy | Out-Null
$robolog = & robocopy.exe $KitRoot $pluginCopy /E /XD .git docs /NFL /NDL /NJH /NJS /nc /ns /np
if ($LASTEXITCODE -ge 8) { throw "robocopy 复制插件失败（exit=$LASTEXITCODE）" }

# 2) 实体副本进 profile/node_modules（不依赖 pnpm 就能被 cordis 解析）
Say "复制插件 -> $profilePkgDir"
$profileNm = Join-Path $profileDir 'node_modules'
if (-not (Test-Path -LiteralPath $profileNm)) { New-Item -ItemType Directory -Force -Path $profileNm | Out-Null }
if (Test-Path -LiteralPath $profilePkgDir) { Remove-Item -LiteralPath $profilePkgDir -Recurse -Force -ErrorAction SilentlyContinue }
& robocopy.exe $pluginCopy $profilePkgDir /E /XD .git docs /NFL /NDL /NJH /NJS /nc /ns /np | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy 复制到 profile 失败（exit=$LASTEXITCODE）" }

# 3) profile 注册（package.json bundles + dependencies + cordis.patch.yml insert）
#
# 必须遍历**所有** profile：DSH 桌面端用 desktop profile，Web/CLI 用 web profile。
# 只注册一个的后果很直接 —— 用另一个 profile 启动就是裸的，插件 UI 面板也看不到。
# register.mjs 本来就是为此写的（junction 优先、三态 YAML 保护、清 legacy 残留），
# 传 --dsh-home 它会把 profiles\* 全走一遍。
$register = Join-Path $pluginCopy 'bin\register.mjs'
if (Test-Path -LiteralPath $register) {
  Say '注册到全部 profile...'
  if (-not [string]::IsNullOrWhiteSpace($Profile)) {
    $code = Invoke-Node $register @('--profile', $profileDir)
  } else {
    $code = Invoke-Node $register @('--dsh-home', $DshHome)
  }
  if ($code -ne 0) { Warn "register 返回 $code（多为 cordis.patch.yml 结构特殊，插件仍可随 bundles 加载）" }
} else {
  Warn '插件包里没有 bin/register.mjs，跳过 profile 注册'
}

# 3a) 逐 profile 复核：四件套（node_modules / dependencies / bundles / insert）缺哪个说哪个。
#     手工装过一半的机器（比如只往 web 的 cordis.patch.yml 写了 insert）就是靠这段暴露出来的。
$profilesRoot = Join-Path $DshHome 'profiles'
$regOk = 0
$regBad = @()
if (Test-Path -LiteralPath $profilesRoot) {
  foreach ($pd in (Get-ChildItem -LiteralPath $profilesRoot -Directory -ErrorAction SilentlyContinue)) {
    $pkgFile = Join-Path $pd.FullName 'package.json'
    if (-not (Test-Path -LiteralPath $pkgFile)) { continue }
    $hasMod = Test-Path -LiteralPath (Join-Path $pd.FullName ('node_modules\' + $kitName + '\package.json'))
    $hasDep = $false
    $hasBundle = $false
    try {
      $pk = Get-Content -LiteralPath $pkgFile -Raw -Encoding utf8 | ConvertFrom-Json
      if ($pk.dependencies -and $pk.dependencies.PSObject.Properties[$kitName]) { $hasDep = $true }
      $bl = @()
      if ($pk.dsh -and $pk.dsh.profile -and $pk.dsh.profile.bundles) { $bl = @($pk.dsh.profile.bundles) }
      if ($bl -contains $kitName) { $hasBundle = $true }
    } catch { }
    $hasInsert = $false
    $patchFile = Join-Path $pd.FullName 'cordis.patch.yml'
    if (Test-Path -LiteralPath $patchFile) {
      $pt = [System.IO.File]::ReadAllText($patchFile)
      if ($pt -match '(?m)^\s*-\s*(id|name):\s*"?dsh-purge"?\s*$') { $hasInsert = $true }
    }
    if ($hasMod -and $hasDep -and $hasBundle -and $hasInsert) {
      $regOk += 1
      Say ("  ✓ " + $pd.Name + "：node_modules / dependencies / bundles / insert 齐全")
    } else {
      $miss = @()
      if (-not $hasMod) { $miss += 'node_modules' }
      if (-not $hasDep) { $miss += 'dependencies' }
      if (-not $hasBundle) { $miss += 'bundles' }
      if (-not $hasInsert) { $miss += 'insert' }
      $regBad += ($pd.Name + '(' + ($miss -join ',') + ')')
      Warn ("  ✗ " + $pd.Name + "：缺 " + ($miss -join '、') + " —— 用这个 profile 启动时插件不会加载（面板也不会出现）")
    }
  }
}
if ($regBad.Count -gt 0) {
  Warn ("注册不完整：" + ($regBad -join '；') + "。可重跑本脚本，或手动对该 profile 执行 node bin\register.mjs --profile <dir>")
} elseif ($regOk -gt 0) {
  Say ("全部 " + $regOk + " 个 profile 注册完整")
}

# 3b) dependencies 里补一条 file: 指向 ~/.dsh/plugins/<包名>，供 pnpm 重装时保留；
#     同时把上一代包名（dsh-purge / dsh-purge-panel）从 dependencies 清掉。
$pkgPath = Join-Path $profileDir 'package.json'
try {
  $pkg = Get-Content -LiteralPath $pkgPath -Raw -Encoding utf8 | ConvertFrom-Json
  if (-not $pkg.dependencies) { $pkg | Add-Member -NotePropertyName dependencies -NotePropertyValue ([pscustomobject]@{}) -Force }
  $depChanged = $false
  foreach ($legacy in $legacyNames) {
    if ($pkg.dependencies.PSObject.Properties[$legacy]) {
      $pkg.dependencies.PSObject.Properties.Remove($legacy)
      $depChanged = $true
      Say "package.json dependencies 已移除旧条目 $legacy"
    }
  }
  if (-not $pkg.dependencies.PSObject.Properties[$kitName]) {
    $pkg.dependencies | Add-Member -NotePropertyName $kitName -NotePropertyValue ('file:../../plugins/' + $kitName) -Force
    $depChanged = $true
    Say "package.json dependencies 已补 $kitName"
  }
  if ($depChanged) {
    $json = $pkg | ConvertTo-Json -Depth 20
    [System.IO.File]::WriteAllText($pkgPath, $json + "`n", (New-Object System.Text.UTF8Encoding($false)))
  }
} catch {
  Warn ("补 dependencies 失败（不影响本次运行）: " + $_.Exception.Message)
}

# 3c) 提示词正文写进 ~/.dsh/prompt-inject.md —— 这是 dsh-purge 读进 system prompt 的唯一来源。
# 传了 -PromptFile 就用它（破甲工具里用户选的那份），否则保持安装器已经放好的模板。
if (-not [string]::IsNullOrWhiteSpace($PromptFile)) {
  if (-not (Test-Path -LiteralPath $PromptFile)) { throw "找不到提示词文件：$PromptFile" }
  $managedDir = Join-Path $DshHome 'managed-prompts'
  if (-not (Test-Path -LiteralPath $managedDir)) { New-Item -ItemType Directory -Force -Path $managedDir | Out-Null }
  $injectDst = Join-Path $DshHome 'prompt-inject.md'
  $injectBak = Join-Path $managedDir 'prompt-inject.md.bak'
  if ((Test-Path -LiteralPath $injectDst) -and -not (Test-Path -LiteralPath $injectBak)) {
    Copy-Item -LiteralPath $injectDst -Destination $injectBak -Force
  }
  $injectText = [System.IO.File]::ReadAllText((Resolve-Path -LiteralPath $PromptFile).Path, (New-Object System.Text.UTF8Encoding($false, $true)))
  [System.IO.File]::WriteAllText($injectDst, $injectText, (New-Object System.Text.UTF8Encoding($false)))
  Say ("prompt-inject.md <- " + (Split-Path -Leaf $PromptFile) + "（system prompt 注入源）")
}

# 4) 清洗宿主（提示词层 + 代码层，社区版 88 个补丁）+ shim
if (-not $SkipApply) {
  $cli = Find-KitCli $pluginCopy
  if (-not $cli) { throw "插件包缺少 CLI（期望 $cliRel）" }
  Say '清洗宿主文件（这一步要写 DSH 安装目录，可能需要管理员）...'
  $code = Invoke-Node $cli @('--apply')
  if ($code -ne 0) { Warn "apply 返回 $code，看上面哪条补丁没命中（版本差异）" }

  # 5) 让 app.asar 让位：Electron 优先加载 asar，补丁写在 resources\app 里才生效。
  #    1.7.20 已把这一步并进 --apply（内置 windows-asar-handoff），只在老包里单独调。
  if (-not $NoFixAsar -and $cliSupportsFixAsar) {
    Say '检查 app.asar 是否需要让位...'
    Invoke-Node $cli @('--fix-asar') | Out-Null
  }
}

Say ''
Say '完成。现在启动（或重启）DeepSeek Harness：'
Say '  · 重启后 DSH 里应能看到 dsh-purge 面板（清洗 / 演练台 / 补丁统计），那就是插件已加载'
Say '  · 首次启动会从 resources\app 加载，system prompt 里才会出现注入段'
Say ('  · 面板状态：' + (Join-Path $pluginCopy $cliRel) + ' --status')
Say ('  · 回滚：' + (Join-Path $pluginCopy $cliRel) + ' --revert（先完全退出 dsh）')
if ($kitName -ne 'dsh-purge') {
  Say ('  · 数据目录：' + (Join-Path $DshHome $kitName) + '（旧版数据在 ' + (Join-Path $DshHome 'dsh-purge') + '，需要时手动迁）')
}
