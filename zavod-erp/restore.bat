@echo off
rem  Vosstanovlenie bazy iz kopii. File is saved in code page 866 - do not convert it to UTF-8.
chcp 866 >nul
title STROY GOOD ERP - восстановление из копии
set "COPY=%~f1"
cd /d "%~dp0"
if "%~1"=="" goto how
if not exist runtime\node.exe goto first
echo.
echo   Копия: %COPY%
echo   Вся база станет такой, какой была в этой копии. Нынешняя база сохранится рядом,
echo   в файле data\zavod.db.do-vosstanovleniya
echo.
echo   Сначала закройте окно работающей программы.
echo.
echo   Чтобы восстановить, нажмите любую клавишу. Чтобы отказаться, закройте это окно.
pause >nul
runtime\node.exe server.js --restore "%COPY%"
goto stop

:how
echo.
echo   Перетащите мышью файл копии (zavod-ГГГГ-ММ-ДД.db) на значок restore.bat.
echo   Копии лежат в папке data\backups и на вашей флешке.
goto stop

:first
echo.
echo   Сначала один раз запустите start.bat.

:stop
echo.
pause
