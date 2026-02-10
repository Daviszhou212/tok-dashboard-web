@echo off
setlocal EnableExtensions

cd /d "%~dp0"

set "NODE_EXE=node"
set "TOKSCALE_EXE=tokscale"
set "NODE_FALLBACK=%ProgramFiles%\nodejs\node.exe"
set "BUN_BIN=%USERPROFILE%\.bun\bin"

where node >nul 2>nul
if errorlevel 1 goto :NEED_NODE_FALLBACK
goto :CHECK_TOKSCALE

:NEED_NODE_FALLBACK
if not exist "%NODE_FALLBACK%" goto :ERR_NODE
set "NODE_EXE=%NODE_FALLBACK%"

:CHECK_TOKSCALE
where tokscale >nul 2>nul
if errorlevel 1 goto :NEED_TOKSCALE_FALLBACK
goto :START_SERVER

:NEED_TOKSCALE_FALLBACK
if not exist "%BUN_BIN%\tokscale.exe" goto :ERR_TOKSCALE
set "TOKSCALE_EXE=%BUN_BIN%\tokscale.exe"
set "PATH=%PATH%;%BUN_BIN%"

:START_SERVER
echo [INFO] Starting tokscale HTML dashboard...

"%NODE_EXE%" server.js --open
if errorlevel 1 goto :ERR_RUN
endlocal
exit /b 0

:ERR_NODE
echo [ERROR] node not found. Install Node.js and add it to PATH.
pause
endlocal
exit /b 1

:ERR_TOKSCALE
echo [ERROR] tokscale not found. Install tokscale and add it to PATH.
pause
endlocal
exit /b 1

:ERR_RUN
echo [ERROR] Failed to start server. Check node and tokscale.
pause
endlocal
exit /b 1
