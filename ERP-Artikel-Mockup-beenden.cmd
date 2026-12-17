@echo off
setlocal
cd /d "%~dp0"

powershell.exe -NoProfile -Command ^
  "$ErrorActionPreference = 'Stop'; $record = 'work\server.json';" ^
  "if (!(Test-Path -LiteralPath $record)) { exit 0 };" ^
  "$saved = Get-Content -LiteralPath $record -Raw | ConvertFrom-Json;" ^
  "$server = Get-Process -Id $saved.id -ErrorAction SilentlyContinue;" ^
  "if ($server -and $server.ProcessName -eq 'node' -and $server.StartTime.ToUniversalTime().ToFileTimeUtc() -eq $saved.started) { $server.Kill(); $server.WaitForExit() };" ^
  "Remove-Item -LiteralPath $record"
if not errorlevel 1 exit /b 0

echo Der Hintergrundserver konnte nicht beendet werden.
pause
exit /b 1
