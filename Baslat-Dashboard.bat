@echo off
if exist "%~dp0App\publish\EverythingStudio.exe" (
  start "" "%~dp0App\publish\EverythingStudio.exe"
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0launch-app.ps1"
)
