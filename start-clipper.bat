@echo off
setlocal
title CLIPPER
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-clipper.ps1" %*
if errorlevel 1 (
  echo.
  echo CLIPPER exited with an error. See the messages above.
  pause
)
endlocal
