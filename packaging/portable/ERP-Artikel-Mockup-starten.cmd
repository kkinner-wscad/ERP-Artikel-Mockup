@echo off
setlocal
cd /d "%~dp0"
set "PORT=3011"
set "HOST=localhost"
set "NODE_ENV=production"

if not exist "runtime\node.exe" goto :incomplete
if not exist "server.js" goto :incomplete
if not exist "work\." mkdir "work"

powershell.exe -NoProfile -Command ^
  "$ErrorActionPreference = 'Stop'; $record = 'work\server.json'; $port = [int]$env:PORT;" ^
  "function IsReady($process) {" ^
  "  if (!$process -or $process.HasExited -or !(Get-NetTCPConnection -LocalPort $port -State Listen -OwningProcess $process.Id -ErrorAction SilentlyContinue)) { return $false };" ^
  "  try { $response = Invoke-WebRequest -UseBasicParsing ('http://localhost:' + $port + '/') -TimeoutSec 3; return $response.StatusCode -eq 200 -and $response.Content -like '*<title>ERP Control Center*' } catch { return $false }" ^
  "};" ^
  "if (Test-Path -LiteralPath $record) {" ^
  "  $saved = Get-Content -LiteralPath $record -Raw | ConvertFrom-Json; $previous = Get-Process -Id $saved.id -ErrorAction SilentlyContinue;" ^
  "  if ($previous -and $previous.Path -eq (Join-Path (Get-Location).Path 'runtime\node.exe') -and $previous.StartTime.ToUniversalTime().ToFileTimeUtc() -eq $saved.started -and (IsReady $previous)) { exit 0 }" ^
  "};" ^
  "if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { Write-Host ('Port ' + $port + ' ist belegt. / Port ' + $port + ' is in use.'); exit 1 };" ^
  "$runtime = Join-Path (Get-Location).Path 'runtime\node.exe';" ^
  "$server = Start-Process -FilePath $runtime -ArgumentList 'server.js' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -RedirectStandardOutput 'work\server.log' -RedirectStandardError 'work\server-error.log' -PassThru;" ^
  "$ready = $false; $deadline = (Get-Date).AddSeconds(30);" ^
  "try { while (!$server.HasExited -and (Get-Date) -lt $deadline) {" ^
  "  if (IsReady $server) { @{ id = $server.Id; started = $server.StartTime.ToUniversalTime().ToFileTimeUtc() } | ConvertTo-Json -Compress | Set-Content -LiteralPath $record -Encoding ASCII; $ready = $true; exit 0 };" ^
  "  Start-Sleep -Milliseconds 400" ^
  "}; exit 1 } finally { if (!$ready -and !$server.HasExited) { $server.Kill() } }"
if errorlevel 1 goto :failed
if /i not "%~1"=="--no-browser" start "" "http://localhost:%PORT%/"
exit /b 0

:incomplete
echo Bitte das vollstaendige ZIP entpacken. / Extract the entire ZIP archive.
if /i not "%~1"=="--no-browser" pause
exit /b 1

:failed
echo Start fehlgeschlagen. / Startup failed. See work\server-error.log.
if /i not "%~1"=="--no-browser" pause
exit /b 1
