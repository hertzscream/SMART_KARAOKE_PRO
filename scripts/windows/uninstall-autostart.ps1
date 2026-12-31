param([switch]$ApproveTaskRemoval)
. "$PSScriptRoot/common.ps1"
if (-not $ApproveTaskRemoval) { throw 'Rerun with -ApproveTaskRemoval after reviewing the owned task.' }
$task=Get-ScheduledTask -TaskName 'SmartKaraokePro-Local' -ErrorAction SilentlyContinue
if (-not $task) { Write-Output 'No app task found.'; exit 0 }
if ($task.Description -ne "SMART KARAOKE PRO owned task: $script:ProjectRoot") { throw 'Task ownership does not match this checkout.' }
Unregister-ScheduledTask -TaskName 'SmartKaraokePro-Local' -Confirm:$false
Write-Output 'Removed app-owned logon task. Running server and data retained.'
