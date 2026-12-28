@echo off
title AI Office
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Kailangan muna ng Node.js. I-download ang LTS sa https://nodejs.org
  echo   Pagkatapos i-install, i-double click ulit ang start.bat.
  echo.
  pause
  exit /b 1
)
node office.js %*
if errorlevel 1 pause
