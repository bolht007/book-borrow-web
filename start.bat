@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install version 22.13 or newer from https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules\pg call npm install --omit=dev
start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:3000"
node --disable-warning=ExperimentalWarning server.js
pause
