@echo off
rem The FOCUS website (React) with the island game, at http://localhost:8780
cd /d "%~dp0app"

rem Already running (another window)? Then just open it.
netstat -ano | findstr ":8780 " | findstr "LISTENING" >nul
if %errorlevel%==0 (
  echo FOCUS is already running in another window. Opening http://localhost:8780 ...
  start "" http://localhost:8780
  timeout /t 3 >nul
  exit /b
)

if not exist node_modules (
  echo Installing packages, first time only...
  call npm install --no-fund --no-audit
)
call npm run dev
pause
