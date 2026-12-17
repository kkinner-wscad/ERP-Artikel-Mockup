@echo off
setlocal
cd /d "%~dp0"

set "APP_PORT=3010"
set "PNPM_COMMAND="

call :find_node
if not errorlevel 1 goto :runtime_ready

echo.
echo Node.js ab Version 22.13 wurde nicht gefunden.
echo Bitte Node.js mit npm installieren und erneut starten.
echo.
pause
exit /b 1

:runtime_ready
set "TEMP=%~dp0work\tmp"
set "TMP=%TEMP%"
if not exist "%TEMP%\." mkdir "%TEMP%"

if exist "node_modules\.bin\vinext.cmd" if exist "node_modules\vinext\dist\cli.js" if exist "node_modules\sql.js\dist\sql-wasm-browser.wasm" goto :start_app

echo Die Projektabhaengigkeiten fehlen und werden jetzt installiert.
call :install_dependencies
if errorlevel 1 (
  echo Die Installation ist fehlgeschlagen.
  pause
  exit /b 1
)

:start_app
set "ERP_MOCKUP_LOCAL=1"
powershell -NoProfile -Command "if (!(Get-NetTCPConnection -LocalPort %APP_PORT% -State Listen -ErrorAction SilentlyContinue)) { exit 1 }; try { $r=Invoke-WebRequest -UseBasicParsing 'http://localhost:%APP_PORT%/' -TimeoutSec 5; if ($r.Content -like '*<title>ERP Control Center*') { exit 0 } } catch {}; exit 2"
if not errorlevel 1 goto :open_browser
if errorlevel 2 goto :port_in_use

echo Das ERP-Mockup wird vorbereitet ...
call node_modules\.bin\vinext.cmd build
if errorlevel 1 (
  echo Das ERP-Mockup konnte nicht vorbereitet werden.
  pause
  exit /b 1
)

echo ERP Artikel Mockup wird gestartet ...
powershell.exe -NoProfile -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$server = Start-Process -FilePath $env:ERP_NODE -ArgumentList 'node_modules/vinext/dist/cli.js','start','--hostname','localhost','--port',$env:APP_PORT -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -RedirectStandardOutput 'work\server.log' -RedirectStandardError 'work\server-error.log' -PassThru;" ^
  "$ready = $false; $deadline = (Get-Date).AddSeconds(30);" ^
  "try { while (!$server.HasExited -and (Get-Date) -lt $deadline) {" ^
  "  if (Get-NetTCPConnection -LocalPort $env:APP_PORT -State Listen -OwningProcess $server.Id -ErrorAction SilentlyContinue) {" ^
  "    $response = $null; try { $response = Invoke-WebRequest -UseBasicParsing ('http://localhost:' + $env:APP_PORT + '/') -TimeoutSec 3 } catch {};" ^
  "    if ($response.Content -like '*<title>ERP Control Center*') {" ^
  "      @{ id = $server.Id; started = $server.StartTime.ToUniversalTime().ToFileTimeUtc() } | ConvertTo-Json -Compress | Set-Content -LiteralPath 'work\server.json' -Encoding ASCII;" ^
  "      $ready = $true; exit 0" ^
  "    }" ^
  "  }; Start-Sleep -Milliseconds 500" ^
  "}; exit 1 } finally { if (!$ready -and !$server.HasExited) { $server.Kill() } }"
if not errorlevel 1 goto :open_browser

echo Der lokale Server konnte nicht gestartet werden.
echo Details stehen in work\server-error.log und work\server.log.
pause
exit /b 1

:open_browser
start "" "http://localhost:%APP_PORT%/"
exit /b 0

:port_in_use
echo Port %APP_PORT% wird bereits verwendet. Bitte das Programm pruefen, das den Port belegt.
pause
exit /b 1

:find_node
for /f "delims=" %%N in ('where.exe node.exe 2^>nul') do (
  call :use_node "%%~dpN."
  if not errorlevel 1 exit /b 0
)
for %%D in ("%ProgramFiles%\nodejs" "%LOCALAPPDATA%\Programs\NodeJS") do (
  call :use_node "%%~D"
  if not errorlevel 1 exit /b 0
)
for /d %%D in ("%LOCALAPPDATA%\Programs\NodeJS\node-v*-win-*") do (
  call :use_node "%%~D"
  if not errorlevel 1 exit /b 0
)

call :use_codex_runtime "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies"
if not errorlevel 1 exit /b 0
for /f "delims=" %%R in ('powershell -NoProfile -Command "Get-ChildItem -LiteralPath (Join-Path $env:ProgramFiles 'WindowsApps') -Directory -Filter 'OpenAI.CodexPrimaryRuntime.*' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | ForEach-Object { Join-Path $_.FullName 'dependencies' }"') do (
  call :use_codex_runtime "%%R"
  if not errorlevel 1 exit /b 0
)
exit /b 1

:use_node
if not exist "%~1\node.exe" exit /b 1
"%~1\node.exe" -e "const [major, minor] = process.versions.node.split('.').map(Number); process.exit(major > 22 || major === 22 && minor >= 13 ? 0 : 1)" >nul 2>&1
if errorlevel 1 exit /b 1
set "ERP_NODE=%~f1\node.exe"
set "PATH=%~f1;%PATH%"
exit /b 0

:use_codex_runtime
call :use_node "%~1\node\bin"
if errorlevel 1 exit /b 1
if exist "%~1\bin\fallback\pnpm.cmd" set "PNPM_COMMAND=%~1\bin\fallback\pnpm.cmd"
exit /b 0

:install_dependencies
if not defined PNPM_COMMAND (
  where.exe pnpm.cmd >nul 2>&1 && set "PNPM_COMMAND=pnpm.cmd"
)
if defined PNPM_COMMAND (
  call "%PNPM_COMMAND%" install --frozen-lockfile --store-dir "work\pnpm-store"
  exit /b
)
where.exe npm.cmd >nul 2>&1
if errorlevel 1 (
  echo Fuer die Installation der Projektpakete wird npm oder pnpm benoetigt.
  exit /b 1
)
call npm.cmd exec --yes --package pnpm@11.25.0 -- pnpm install --frozen-lockfile --store-dir "work\pnpm-store"
exit /b
