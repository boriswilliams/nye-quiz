@echo off
title Pub Quiz
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js from https://nodejs.org first. & pause & exit /b 1)
if not exist node_modules (call npm install || (pause & exit /b 1))
if not exist dist\admin\index.html (call npm run build || (pause & exit /b 1))
if not exist dist\player\index.html (call npm run build || (pause & exit /b 1))
call npx tsx src/server/index.ts --open
pause
