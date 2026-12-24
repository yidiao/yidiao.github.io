@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\.bin\vite.cmd" (
  call npm ci
  if errorlevel 1 goto failed
)
if not exist "dist\index.html" (
  call npm run build
  if errorlevel 1 goto failed
)
call npm run preview -- --open
if errorlevel 1 goto failed
exit /b
:failed
echo Please check Node.js and the messages above.
pause
exit /b 1
