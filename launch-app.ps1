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
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    try {
      $t2 = New-Object System.Net.Sockets.TcpClient
      $ar2 = $t2.BeginConnect("127.0.0.1", 4173, $null, $null)
      if ($ar2.AsyncWaitHandle.WaitOne(200, $false) -and $t2.Connected) { $t2.Close(); break }
      $t2.Close()
    } catch {}
  }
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
