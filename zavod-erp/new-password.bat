@echo off
rem  Novyj parol, esli zabyli. File is saved in code page 866 - do not convert it to UTF-8.
chcp 866 >nul
title STROY GOOD ERP - новый пароль
cd /d "%~dp0"
if not exist runtime\node.exe goto first
echo.
echo   Сначала закройте окно работающей программы.
echo.
set "LOGIN="
set /p "LOGIN=  Логин, которому нужен новый пароль (обычно admin): "
if not defined LOGIN set "LOGIN=admin"
set "LOGIN=%LOGIN:"=%"
runtime\node.exe server.js --reset-password "%LOGIN%"
goto stop

:first
echo.
echo   Сначала один раз запустите start.bat.

:stop
echo.
pause
