$ErrorActionPreference = "SilentlyContinue"
$portUp = $false
try {
  $tcp = New-Object System.Net.Sockets.TcpClient
  $ar = $tcp.BeginConnect("127.0.0.1", 4173, $null, $null)
  if ($ar.AsyncWaitHandle.WaitOne(200, $false) -and $tcp.Connected) { $portUp = $true }
  $tcp.Close()
} catch {}

if (-not $portUp) {
  $serverPs1 = Join-Path $PSScriptRoot "server.ps1"
  Start-Process "powershell.exe" -ArgumentList "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$serverPs1`"" -WindowStyle Hidden
  Start-Sleep -Milliseconds 900
}

$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
if (!(Test-Path $edge)) { $edge = "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe" }
$chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"

if (Test-Path $edge) {
  Start-Process $edge -ArgumentList '--app=http://127.0.0.1:4173/'
} elseif (Test-Path $chrome) {
  Start-Process $chrome -ArgumentList '--app=http://127.0.0.1:4173/'
} else {
  Start-Process "http://127.0.0.1:4173/"
}
