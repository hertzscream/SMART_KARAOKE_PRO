$ErrorActionPreference = 'Stop'
$script:ProjectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
function Get-AppConfig {
    Push-Location -LiteralPath $script:ProjectRoot
    try {
        $raw = & node --env-file-if-exists=.env scripts/runtime-info.mjs
        if ($LASTEXITCODE -ne 0) { throw 'Cannot read application configuration.' }
        return ($raw | ConvertFrom-Json)
    } finally { Pop-Location }
}
function Invoke-CheckedNpm([string[]]$Arguments) {
    & npm @Arguments
    if ($LASTEXITCODE -ne 0) { throw "npm command failed: $($Arguments -join ' ')" }
}
function Get-OwnedRuntime($Config) {
    $runtimeFile = Join-Path $Config.dataDir 'runtime.json'
    if (-not (Test-Path -LiteralPath $runtimeFile)) { return $null }
    $runtime = Get-Content -LiteralPath $runtimeFile -Raw | ConvertFrom-Json
    $proc = Get-Process -Id $runtime.pid -ErrorAction SilentlyContinue
    if (-not $proc) { return $null }
    $details = Get-CimInstance Win32_Process -Filter "ProcessId = $($runtime.pid)"
    $expected = [IO.Path]::GetFullPath((Join-Path $script:ProjectRoot 'dist/server/apps/server/src/index.js'))
    if ($proc.ProcessName -ne 'node' -or $runtime.entry -ne $expected -or -not $details.CommandLine.Contains($expected)) {
        throw 'PID ownership cannot be verified. No process was stopped.'
    }
    return $runtime
}
