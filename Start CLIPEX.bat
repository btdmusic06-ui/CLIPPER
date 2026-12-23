@echo off
setlocal EnableExtensions
chcp 65001 >nul
title CLIPEX
pushd "%~dp0"

if not exist "%~dp0scripts\start-clipex.ps1" (
  echo.
  echo Could not find scripts\start-clipex.ps1 next to this file.
  echo Keep the whole CLIPEX folder together, not just this .bat file.
  echo.
  pause
  exit /b 1
)

where powershell.exe >nul 2>nul
if errorlevel 1 (
  echo.
  echo Windows PowerShell was not found on this PC.
  echo CLIPEX needs Windows PowerShell to start.
  echo.
  pause
  exit /b 1
)

powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-clipex.ps1" %*
exit /b %ERRORLEVEL%
