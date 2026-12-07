param(
  [string]$Url = 'http://127.0.0.1:5274',
  [string]$OutputDir = (Join-Path $PSScriptRoot '../artifacts/ui-review')
)

$ErrorActionPreference = 'Stop'
$session = 'goblin-ui-regression'
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

function Browser {
  $result = & agent-browser --session $session @args
  if ($LASTEXITCODE -ne 0) { throw "Browser command failed: $args $result" }
  return $result
}

function Eval-Js([string]$Script) {
  $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Script))
  Browser eval -b $encoded
}

try {
  # Windows 下新守护进程可能继承输出句柄，首次启动不捕获输出。
  & agent-browser --session $session open $Url
  if ($LASTEXITCODE -ne 0) { throw 'Could not open browser preview' }
  Browser wait '.overview-heading'
  Eval-Js 'if (window.hs) throw new Error("Browser preview required"); true'
  Browser set viewport 1440 1000
  Browser find role button click --name '深色'
  Browser screenshot (Join-Path $OutputDir 'overview-dark.png')
  Browser find role button click --name '收起侧栏'
  Browser find role button click --name '展开侧栏'
  Browser find role button click --name '浅色'
  Browser screenshot (Join-Path $OutputDir 'overview-light.png')
  Browser find role button click --name '指令库'
  Browser find role button click --name '另存副本'
  Browser fill '.modal input' ''
  Browser type '.modal input' '连续输入 abc123'
  Eval-Js 'if (document.querySelector(".modal input").value !== "连续输入 abc123") throw new Error("Modal input regression"); "PASS: modal typing"'
  Browser press Escape
  Eval-Js 'if (document.querySelector(".modal")) throw new Error("Modal did not close"); "PASS: Escape"'
  Browser find role button click --name '送达探针'
  Eval-Js 'if (document.querySelector(".crumb-current").textContent !== "送达探针") throw new Error("Wrong title"); "PASS: probe title"'
  Browser find role button click --name '概览'
  Browser set viewport 1020 660
  Browser screenshot (Join-Path $OutputDir 'overview-compact.png')
  Eval-Js 'const main = document.querySelector("main"); if (main.scrollWidth > main.clientWidth) throw new Error("Horizontal overflow"); "PASS: compact layout"'
  $script = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'ui-state-regression.js') -Encoding UTF8 -Raw
  $result = Eval-Js $script
  $result | Set-Content -LiteralPath (Join-Path $OutputDir 'state-results.json') -Encoding UTF8
  if (($result | Out-String | ConvertFrom-Json).passed -ne 11) { throw 'State regression did not finish' }
  $result
} finally {
  Browser close
}
