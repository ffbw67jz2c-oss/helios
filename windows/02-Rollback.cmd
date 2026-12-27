@echo off
setlocal EnableExtensions DisableDelayedExpansion
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -File "%~dp0Helios.ps1" -Action Rollback
if errorlevel 1 (
    if exist "%~dp0..\docs\windows.md" start "" "%SystemRoot%\System32\notepad.exe" "%~dp0..\docs\windows.md"
    pause
    exit /b 1
)
pause
exit /b 0
