param([switch]$WaitForExit)
. "$PSScriptRoot/common.ps1"
$config = Get-AppConfig
if (Get-OwnedRuntime $config) { Write-Output 'SMART KARAOKE PRO is already running.'; exit 0 }
$lockPath = Join-Path $config.dataDir 'server.lock'
if (Test-Path -LiteralPath $lockPath) {
    $lockInfo = Get-Content -LiteralPath $lockPath -Raw | ConvertFrom-Json
    if (Get-Process -Id $lockInfo.pid -ErrorAction SilentlyContinue) { throw 'Lock owner still exists. Inspect status before starting; no process was killed.' }
    Remove-Item -LiteralPath $lockPath
}
$runtimePath = Join-Path $config.dataDir 'runtime.json'
if (Test-Path -LiteralPath $runtimePath) { Remove-Item -LiteralPath $runtimePath }
$entry = [IO.Path]::GetFullPath((Join-Path $script:ProjectRoot 'dist/server/apps/server/src/index.js'))
if (-not (Test-Path -LiteralPath $entry)) { throw 'Run setup.ps1 or npm run build first.' }
$logDir = Join-Path $script:ProjectRoot 'logs'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
# Rotation across launches; retain at most fourteen local log pairs.
Get-ChildItem -LiteralPath $logDir -File | Where-Object { $_.Name -match '^server-.*\.(out|err)\.log$' } | Sort-Object LastWriteTime -Descending | Select-Object -Skip 28 | Remove-Item
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$proc = Start-Process -FilePath (Get-Command node).Source -ArgumentList @('--env-file-if-exists=.env', "`"$entry`"") -WorkingDirectory $script:ProjectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logDir "server-$stamp.out.log") -RedirectStandardError (Join-Path $logDir "server-$stamp.err.log")
for ($attempt=0; $attempt -lt 30; $attempt++) {
    Start-Sleep -Milliseconds 300
    if ($proc.HasExited) { throw 'Server exited. Inspect logs/server-*.err.log (do not share secrets).' }
    if (Test-Path -LiteralPath $runtimePath) {
        try { $response = Invoke-RestMethod -Uri "http://127.0.0.1:$($config.port)/healthz" -TimeoutSec 2; if ($response.ok) { Write-Output "Ready: $($config.url)/admin (PID $($proc.Id))"; if($WaitForExit){$proc.WaitForExit();exit $proc.ExitCode}; exit 0 } } catch { }
    }
}
throw 'Startup health check timed out. Inspect status; process was left for diagnosis.'
