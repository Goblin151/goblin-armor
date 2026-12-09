# 在 Windows 上给便携版 exe 写入图标（Linux 交叉打包时资源段图标不会写入）。
#
# 用法（PowerShell，在项目根目录）：
#   .\scripts\set-icon.ps1 -Exe ".\release\v0.1.0\goblin-armor-v0.1.0-win32-x64\goblin-armor.exe"
#
# 依赖：Node（脚本用 npx 拉 rcedit，不需要额外安装）
param(
    [string]$Exe = ".\release\v0.1.0\goblin-armor-v0.1.0-win32-x64\goblin-armor.exe",
    [string]$Ico = ".\build\icon.ico"
)
$ErrorActionPreference = "Stop"
if (-not (Test-Path $Exe)) { throw "找不到 exe：$Exe" }
if (-not (Test-Path $Ico)) { throw "找不到 ico：$Ico（先跑 node scripts/make-ico.mjs）" }
Write-Host "写入图标：$Ico -> $Exe" -ForegroundColor Cyan
npx --yes rcedit "$Exe" --set-icon "$Ico"
if ($LASTEXITCODE -ne 0) { throw "rcedit 执行失败（退出码 $LASTEXITCODE）" }
Write-Host "完成。资源管理器里若仍显示旧图标，是图标缓存：重启资源管理器或换目录查看。" -ForegroundColor Green
