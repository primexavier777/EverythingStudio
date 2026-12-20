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
  $pyCmd = Get-Command python -ErrorAction SilentlyContinue | Where-Object { $_.Source -notlike "*WindowsApps*" } | Select-Object -First 1
  if (-not $pyCmd) {
    $pyDir = Join-Path $PSScriptRoot ".python"
    New-Item -ItemType Directory -Path $pyDir -Force | Out-Null
    $zipPath = Join-Path $env:TEMP "es_python_embed.zip"
    Invoke-WebRequest -Uri "https://www.python.org/ftp/python/3.12.8/python-3.12.8-embed-amd64.zip" -OutFile $zipPath -UseBasicParsing
    Expand-Archive -Path $zipPath -DestinationPath $pyDir -Force
    Remove-Item $zipPath -Force -ErrorAction SilentlyContinue
    $pth = Join-Path $pyDir "python312._pth"
    if (Test-Path $pth) { Add-Content -Path $pth -Value "`n.`n$PSScriptRoot" }
    & $bundledPy -u $serverPy
  } else {
    & $pyCmd.Source -u $serverPy
  }
}
