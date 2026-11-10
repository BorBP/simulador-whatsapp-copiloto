@echo off
title Copiloto Digital - Demostracion
cd /d "%~dp0..\Copiloto_digital"
call "%~dp0scripts\run-node.cmd" scripts/demo-desktop.mjs
pause
