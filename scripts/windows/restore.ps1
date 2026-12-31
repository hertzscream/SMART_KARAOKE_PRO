param([Parameter(Mandatory=$true)][string]$BackupFile,[switch]$ConfirmOverwrite)
. "$PSScriptRoot/common.ps1"
$file = (Resolve-Path -LiteralPath $BackupFile).Path
if (-not $ConfirmOverwrite) { throw 'Review the backup, then rerun with -ConfirmOverwrite. This stops this app and replaces its database.' }
& "$PSScriptRoot/stop.ps1"
if ($LASTEXITCODE -ne 0) { throw 'Stop failed.' }
Push-Location -LiteralPath $script:ProjectRoot
try { & node --env-file-if-exists=.env --import tsx scripts/restore.ts $file --confirm-overwrite; if ($LASTEXITCODE -ne 0) { throw 'Restore failed. Inspect backup manifest and rollback path.' } } finally { Pop-Location }
& "$PSScriptRoot/start.ps1"
if ($LASTEXITCODE -ne 0) { throw 'Restored database but server health failed. Use previous backup for rollback.' }
