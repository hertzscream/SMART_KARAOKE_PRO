. "$PSScriptRoot/common.ps1"
Push-Location -LiteralPath $script:ProjectRoot
try {
    $version = & node -p 'process.versions.node'
    if ([version]$version -lt [version]'24.18.0' -or ([version]$version).Major -ne 24) { throw 'Install Node.js 24 LTS >=24.18.0. No global packages are installed by this script.' }
    if (-not (Test-Path -LiteralPath '.env')) { Copy-Item -LiteralPath '.env.example' -Destination '.env' }
    Invoke-CheckedNpm @('ci','--no-fund')
    Invoke-CheckedNpm @('run','check')
    $config = Get-AppConfig
    foreach ($dir in @($config.dataDir,$config.backupDir,(Join-Path $script:ProjectRoot 'logs'))) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
        & icacls $dir '/inheritance:r' '/grant:r' "${identity}:(OI)(CI)F" 'SYSTEM:(OI)(CI)F' | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Cannot restrict app directory ACL: $dir" }
    }
    Write-Output 'Setup complete. Run scripts/windows/start.ps1, then create your admin account in the localhost browser. Password input is masked there. No default password.'
} finally { Pop-Location }
