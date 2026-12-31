. "$PSScriptRoot/common.ps1"
$config = Get-AppConfig
$runtime = Get-OwnedRuntime $config
if (-not $runtime) { Write-Output 'Application is not running. No process stopped.'; exit 0 }
$pipe = [IO.Pipes.NamedPipeClientStream]::new('.', $runtime.pipeName, [IO.Pipes.PipeDirection]::InOut)
try {
    $pipe.Connect(3000)
    $writer = [IO.StreamWriter]::new($pipe); $writer.AutoFlush = $true
    $writer.WriteLine($runtime.stopToken)
    $reader = [IO.StreamReader]::new($pipe)
    if ($reader.ReadLine() -ne 'stopping') { throw 'Shutdown was not acknowledged.' }
    Wait-Process -Id $runtime.pid -Timeout 15 -ErrorAction SilentlyContinue
    if (Get-Process -Id $runtime.pid -ErrorAction SilentlyContinue) { throw 'Graceful shutdown did not complete; no force kill performed.' }
    Write-Output 'SMART KARAOKE PRO stopped gracefully.'
} finally { $pipe.Dispose() }
