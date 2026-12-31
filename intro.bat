@echo off
title Pub Quiz intro
cd /d "%~dp0"
node scripts\intro.mjs %*
pause
