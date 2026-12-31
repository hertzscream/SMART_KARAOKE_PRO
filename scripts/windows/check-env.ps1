. "$PSScriptRoot/common.ps1"
Write-Output 'SMART KARAOKE PRO — read-only environment check'
& node --version
& npm --version
& git --version
Write-Output "PowerShell $($PSVersionTable.PSVersion)"
try { Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,TotalVisibleMemorySize } catch { Write-Warning 'OS edition/RAM query unavailable.' }
try { Get-NetIPAddress -AddressFamily IPv4 | Select-Object InterfaceAlias,IPAddress; Get-NetConnectionProfile | Select-Object InterfaceAlias,NetworkCategory; Get-NetTCPConnection -State Listen | Select-Object LocalAddress,LocalPort } catch { Write-Warning 'Network/profile/service inventory unavailable.' }
Get-PSDrive -PSProvider FileSystem | Select-Object Name,Free,Used
$config = Get-AppConfig
Write-Output "Configured URL: $($config.url)"
foreach ($target in @('registry.npmjs.org','www.googleapis.com','www.youtube.com')) {
    try { $result = Test-NetConnection -ComputerName $target -Port 443 -InformationLevel Quiet -WarningAction SilentlyContinue; Write-Output "$target TCP443: $result" } catch { Write-Warning "$target connectivity unavailable" }
}
