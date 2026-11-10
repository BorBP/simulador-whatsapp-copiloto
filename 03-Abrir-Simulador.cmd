@echo off
cd /d "%~dp0"
call "%~dp0scripts\run-node.cmd" scripts/start.mjs
pause
