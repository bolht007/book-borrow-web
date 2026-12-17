@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install version 22.13 or newer from https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules\pg call npm install --omit=dev
if not exist .env (
  copy .env.example .env >nul
  echo Paste the Supabase connection string after DATABASE_URL= then save and close Notepad.
  start /wait notepad .env
)
start "" /b cmd /c "ping -n 6 127.0.0.1 >nul & start http://localhost:3001"
node --disable-warning=ExperimentalWarning --env-file=.env server.js
pause
