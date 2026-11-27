# Full-resolution headless screenshot of a deterministic scene: tools/shot.ps1 -demo hero
param([string]$demo = 'hero', [string]$out = '', [int]$w = 1600, [int]$h = 900, [int]$port = 5211)
if (-not $out) { $out = "shots/$demo.png" }
$e = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
New-Item -ItemType Directory -Force (Split-Path (Join-Path (Get-Location) $out)) | Out-Null
$o = Join-Path (Get-Location) $out
if (Test-Path $o) { Remove-Item $o }
$p = Start-Process $e -ArgumentList "--headless", "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--hide-scrollbars", "--window-size=$w,$h", "--virtual-time-budget=15000", "--user-data-dir=$env:TEMP\edge-bloch", "--screenshot=$o", "http://localhost:$port/?demo=$demo" -Wait -PassThru
Write-Output "exit $($p.ExitCode) $(Test-Path $o) $out"
