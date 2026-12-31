param([Parameter(Mandatory=$true)][string]$ReleaseDirectory,[Parameter(Mandatory=$true)][string]$ExpectedCommit,[switch]$Apply)
. "$PSScriptRoot/common.ps1"
$oldRoot = $script:ProjectRoot
$release = (Resolve-Path -LiteralPath $ReleaseDirectory).Path
if ($release -eq $oldRoot) { throw 'Stage the release in a separate local checkout. Do not overwrite the running source.' }
foreach ($root in @($oldRoot,$release)) {
    $dirty = & git -C $root status --porcelain
    if ($LASTEXITCODE -ne 0 -or $dirty) { throw "Checkout must be clean: $root" }
}
$commit = & git -C $release rev-parse HEAD
if ($commit -ne $ExpectedCommit -or $ExpectedCommit -notmatch '^[0-9a-f]{40}$') { throw 'ExpectedCommit must match the complete reviewed release commit.' }
$oldConfig=Get-AppConfig
Push-Location -LiteralPath $release
try {
    if (-not (Test-Path -LiteralPath '.env')) { throw 'Configure candidate .env with the same absolute DATA_DIR and BACKUP_DIR as the current instance.' }
    $candidate = & node --env-file-if-exists=.env scripts/runtime-info.mjs | ConvertFrom-Json
    if ($candidate.dataDir -ne $oldConfig.dataDir -or $candidate.port -ne $oldConfig.port) { throw 'Candidate must explicitly point to the existing data directory and port.' }
    Invoke-CheckedNpm @('ci','--no-fund'); Invoke-CheckedNpm @('run','check')
} finally { Pop-Location }
if (-not $Apply) { Write-Output 'Candidate verified. Review this result, then rerun with -Apply. No running app changed.'; exit 0 }
& "$PSScriptRoot/backup.ps1"
if ($LASTEXITCODE -ne 0) { throw 'Pre-update backup failed.' }
& "$PSScriptRoot/stop.ps1"
try { & (Join-Path $release 'scripts/windows/start.ps1'); if ($LASTEXITCODE -ne 0) { throw 'Candidate startup failed.' } } catch {
    # Version 0.1 supports only schema 1. Cross-schema updates require a reviewed migration/rollback plan.
    & (Join-Path $release 'scripts/windows/stop.ps1')
    & (Join-Path $oldRoot 'scripts/windows/start.ps1')
    throw 'Update failed; attempted to restart the prior checkout. Inspect status and backups.'
}
Write-Output "Updated to $ExpectedCommit. Task Scheduler path must be reviewed separately if enabled. No fetch or remote push was performed."
