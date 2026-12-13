@echo off
setlocal
cd /d "%~dp0"
if exist "runtime\node.exe" (
  "runtime\node.exe" "play.mjs"
) else (
  node "play.mjs"
)
if errorlevel 1 pause
