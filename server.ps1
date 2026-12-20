$ErrorActionPreference = "Stop"

$serverScript = Join-Path $PSScriptRoot "server.ps1"
$serverPy = Join-Path $PSScriptRoot "server.py"
$bundledPy = Join-Path $PSScriptRoot ".python\python.exe"

# Ayni server.ps1 veya server.py eski ornekleri varsa tek ornek icin temizle
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object {
  $_.ProcessId -ne $PID -and $_.CommandLine -like "*$serverScript*"
} | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}

if (Test-Path $bundledPy) {
  & $bundledPy -u $serverPy
} else {
  & python -u $serverPy
}
