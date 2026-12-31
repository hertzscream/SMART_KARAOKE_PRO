. "$PSScriptRoot/common.ps1"
Push-Location -LiteralPath $script:ProjectRoot
try { & node --env-file-if-exists=.env --import tsx scripts/backup.ts; if ($LASTEXITCODE -ne 0) { throw 'Backup failed.' } } finally { Pop-Location }
