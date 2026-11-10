@echo off
title API de demostracion - Copiloto Digital
cd /d "%~dp0..\Copiloto_digital"
call "%~dp0scripts\run-node.cmd" scripts/demo-start.mjs
pause
