@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -Command ^
  "$ErrorActionPreference = 'Stop'; $record = 'work\server.json';" ^
  "if (!(Test-Path -LiteralPath $record)) { exit 0 };" ^
  "$saved = Get-Content -LiteralPath $record -Raw | ConvertFrom-Json;" ^
  "$runtime = Join-Path (Get-Location).Path 'runtime\node.exe';" ^
  "$server = Get-Process -Id $saved.id -ErrorAction SilentlyContinue;" ^
  "if ($server -and $server.Path -eq $runtime -and $server.StartTime.ToUniversalTime().ToFileTimeUtc() -eq $saved.started) { $server.Kill(); $server.WaitForExit() };" ^
  "Remove-Item -LiteralPath $record"
exit /b %errorlevel%
