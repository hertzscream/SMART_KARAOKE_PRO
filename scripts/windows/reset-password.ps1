param([Parameter(Mandatory=$true)][string]$Username)
. "$PSScriptRoot/common.ps1"
$config=Get-AppConfig
if(Get-OwnedRuntime $config){throw 'Stop the app first. This local-only reset revokes all sessions and Players.'}
$secure=Read-Host 'New admin password (12–128 characters)' -AsSecureString
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
Push-Location -LiteralPath $script:ProjectRoot
try {
    $plain=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    $plain | & node --env-file-if-exists=.env --import tsx scripts/reset-password.ts $Username
    if($LASTEXITCODE -ne 0){throw 'Password reset failed.'}
}finally{$plain=$null;[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$secure.Dispose();Pop-Location}
