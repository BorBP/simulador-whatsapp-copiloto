@echo off
setlocal
set "SIM_NODE=node"
node -e "if (Number(process.versions.node.split('.')[0]) !== 24) process.exit(1)" >nul 2>&1
if not errorlevel 1 goto run
set "SIM_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if exist "%SIM_NODE%" goto run
echo Instala Node.js 24 o abre una terminal donde node --version indique v24.
exit /b 1
:run
"%SIM_NODE%" %*
exit /b %ERRORLEVEL%
