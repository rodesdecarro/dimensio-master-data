@echo off
rem MasterData dev server control.
rem   server.bat start    start the dev server (own window) and open the browser
rem   server.bat stop     stop the dev server
rem   server.bat restart  stop, then start
rem   server.bat status   show whether it is running
rem   server.bat          (e.g. double-click) start if stopped, stop if running

setlocal
cd /d "%~dp0"
if not defined PORT set "PORT=5173"
set "URL=http://localhost:%PORT%"

set "CMD=%~1"
if "%CMD%"=="" (
  call :pid
  if defined PID (set "CMD=stop") else (set "CMD=start")
  set "PAUSE_AT_END=1"
)

if /i "%CMD%"=="start"   call :start   & goto end
if /i "%CMD%"=="stop"    call :stop    & goto end
if /i "%CMD%"=="restart" (call :stop & call :start & goto end)
if /i "%CMD%"=="status"  call :status  & goto end
echo Usage: %~nx0 [start^|stop^|restart^|status]
exit /b 1

:start
call :pid
if defined PID (
  echo Already running at %URL% ^(PID %PID%^).
  exit /b 0
)
if not exist node_modules (
  echo Installing dependencies...
  call npm install || exit /b 1
)
echo Starting dev server...
start "MasterData dev server" /min cmd /c "npm run dev -- --port %PORT% --strictPort"
for /l %%i in (1,1,30) do (
  call :pid
  if defined PID goto started
  ping -n 2 127.0.0.1 >nul
)
echo Server did not start within 30 seconds. Check the "MasterData dev server" window.
exit /b 1
:started
echo Running at %URL% ^(PID %PID%^).
if not defined NO_BROWSER start "" "%URL%"
exit /b 0

:stop
call :pid
if not defined PID (
  echo Not running.
  exit /b 0
)
echo Stopping dev server ^(PID %PID%^)...
for %%p in (%PID%) do taskkill /PID %%p /T /F >nul 2>&1
echo Stopped.
exit /b 0

:status
call :pid
if defined PID (echo Running at %URL% ^(PID %PID%^).) else (echo Not running.)
exit /b 0

rem Sets PID to the process(es) listening on PORT, or clears it.
:pid
set "PID="
for /f %%p in ('powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort %PORT% -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique"') do (
  if defined PID (call set "PID=%%PID%% %%p") else (set "PID=%%p")
)
exit /b 0

:end
if defined PAUSE_AT_END ping -n 5 127.0.0.1 >nul
exit /b 0
