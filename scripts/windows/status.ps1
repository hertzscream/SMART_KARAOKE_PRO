. "$PSScriptRoot/common.ps1"
$config = Get-AppConfig
Write-Output "Admin: $($config.url)/admin"
Write-Output "Player: $($config.url)/player/main"
Write-Output "Database: $(Join-Path $config.dataDir 'karaoke.sqlite')"
$runtime = Get-OwnedRuntime $config
if ($runtime) { Write-Output "Running: PID $($runtime.pid), started $($runtime.startedAt), ownership verified" } else { Write-Output 'Not running (or no runtime record).' }
try { $h=Invoke-RestMethod -Uri "http://127.0.0.1:$($config.port)/healthz" -TimeoutSec 2; Write-Output "Health: $($h.ok)" } catch { Write-Output 'Health: unavailable' }
if (Test-Path -LiteralPath $config.backupDir) { Get-ChildItem -LiteralPath $config.backupDir -Filter '*.sqlite.json' -File | Sort-Object LastWriteTime -Descending | Select-Object -First 1 Name,LastWriteTime }
