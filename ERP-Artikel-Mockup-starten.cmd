@echo off
setlocal
cd /d "%~dp0"

set "APP_PORT=3010"

where.exe node.exe >nul 2>&1 && where.exe pnpm.cmd >nul 2>&1 && (
  set "PNPM_COMMAND=pnpm.cmd"
  goto :runtime_ready
)

set "CODEX_RUNTIME=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies"
if exist "%CODEX_RUNTIME%\node\bin\node.exe" if exist "%CODEX_RUNTIME%\bin\fallback\pnpm.cmd" goto :codex_runtime_ready

for /f "delims=" %%R in ('powershell -NoProfile -Command "$root=Join-Path $env:ProgramFiles 'WindowsApps'; Get-ChildItem -LiteralPath $root -Directory -Filter 'OpenAI.CodexPrimaryRuntime.*' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | ForEach-Object { $r=Join-Path $_.FullName 'dependencies'; if ((Test-Path -LiteralPath (Join-Path $r 'node\bin\node.exe')) -and (Test-Path -LiteralPath (Join-Path $r 'bin\fallback\pnpm.cmd'))) { $r } } | Select-Object -First 1"') do (
  set "CODEX_RUNTIME=%%R"
  goto :codex_runtime_ready
)

echo.
echo Die lokale JavaScript-Laufzeit wurde nicht gefunden.
echo Bitte Node.js ab 22.13 und pnpm installieren und erneut starten.
echo.
pause
exit /b 1

:codex_runtime_ready
set "PATH=%CODEX_RUNTIME%\node\bin;%PATH%"
set "PNPM_COMMAND=%CODEX_RUNTIME%\bin\fallback\pnpm.cmd"

:runtime_ready
set "TEMP=%~dp0work\tmp"
set "TMP=%TEMP%"
if not exist "%TEMP%\." mkdir "%TEMP%"

if exist "node_modules\.bin\vinext.cmd" if exist "node_modules\sql.js\dist\sql-wasm-browser.wasm" goto :start_app

echo Die Projektabhaengigkeiten fehlen und werden jetzt installiert.
call "%PNPM_COMMAND%" install --frozen-lockfile --store-dir "work\pnpm-store"
if errorlevel 1 (
  echo Die Installation ist fehlgeschlagen.
  pause
  exit /b 1
)

:start_app
set "ERP_MOCKUP_LOCAL=1"
powershell -NoProfile -Command "$c=Get-NetTCPConnection -LocalPort %APP_PORT% -State Listen -ErrorAction SilentlyContinue; if($c){exit 1}else{exit 0}"
if errorlevel 1 (
  echo Port %APP_PORT% ist bereits belegt.
  echo Bitte das bereits laufende ERP-Mockup schliessen und erneut starten.
  pause
  exit /b 1
)

start "ERP Artikel Mockup - Server" cmd /d /k node_modules\.bin\vinext.cmd dev --host localhost --port %APP_PORT% --strictPort

echo ERP Artikel Mockup wird gestartet ...
for /l %%I in (1,1,90) do (
  powershell -NoProfile -Command "try{$r=Invoke-WebRequest -UseBasicParsing 'http://localhost:%APP_PORT%/' -TimeoutSec 1; if($r.StatusCode -eq 200){exit 0}}catch{}; exit 1"
  if not errorlevel 1 goto :open_browser
  timeout /t 1 /nobreak >nul
)

echo Der lokale Server konnte nicht rechtzeitig gestartet werden.
echo Bitte die Meldung im Fenster "ERP Artikel Mockup - Server" pruefen.
pause
exit /b 1

:open_browser
start "" "http://localhost:%APP_PORT%/"
endlocal
