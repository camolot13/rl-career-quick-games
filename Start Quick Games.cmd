@echo off
title RL Career Quick Games
setlocal
set "HUB=%LOCALAPPDATA%\Programs\RL Career Hub\RL Career Hub.exe"
if not exist "%HUB%" (
  echo.
  echo   RL Career Hub was not found in its normal place:
  echo   %HUB%
  echo.
  pause
  exit /b 1
)
echo.
echo   Starting RL Career Hub with Quick Games...
set "ELECTRON_RUN_AS_NODE=1"
"%HUB%" "%~dp0launch.js"
if errorlevel 1 pause
