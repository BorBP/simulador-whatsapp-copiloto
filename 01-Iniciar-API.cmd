@echo off
title API de demostracion - Copiloto Digital
if defined COPILOTO_ROOT (
  set "COPILOTO_DIR=%COPILOTO_ROOT%"
) else if exist "%~dp0..\copiloto-digital\scripts\demo-start.mjs" (
  set "COPILOTO_DIR=%~dp0..\copiloto-digital"
) else if exist "%~dp0..\Copiloto_digital\scripts\demo-start.mjs" (
  set "COPILOTO_DIR=%~dp0..\Copiloto_digital"
) else (
  echo No se encontro copiloto-digital ni Copiloto_digital junto a esta carpeta. Define COPILOTO_ROOT si usas otra ruta.
  pause
  exit /b 1
)
cd /d "%COPILOTO_DIR%"
call "%~dp0scripts\run-node.cmd" scripts/demo-start.mjs
pause
