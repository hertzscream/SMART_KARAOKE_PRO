param([switch]$ApproveTaskRegistration)
. "$PSScriptRoot/common.ps1"
if (-not $ApproveTaskRegistration) { throw 'Review the task: starts this app at current user logon, normal privilege, interactive token, no stored password. Rerun with -ApproveTaskRegistration only after approval.' }
$taskName = 'SmartKaraokePro-Local'
if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) { throw 'Task already exists. Inspect it before changing anything.' }
$identity=[Security.Principal.WindowsIdentity]::GetCurrent().Name
$exe=(Get-Command pwsh).Source
$action=New-ScheduledTaskAction -Execute $exe -Argument "-NoProfile -WindowStyle Hidden -File `"$PSScriptRoot/start.ps1`" -WaitForExit" -WorkingDirectory $script:ProjectRoot
$trigger=New-ScheduledTaskTrigger -AtLogOn -User $identity
$principal=New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings=New-ScheduledTaskSettingsSet -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Seconds 0)
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description "SMART KARAOKE PRO owned task: $script:ProjectRoot" | Out-Null
Write-Output 'Registered logon task. Startup after reboot requires this user to sign in. The task waits for this server process and reports its exit status for Scheduler retry on failure.'
