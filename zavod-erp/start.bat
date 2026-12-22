@echo off
rem  Zapusk programmy. File is saved in code page 866 (Russian console) - do not convert it to UTF-8.
chcp 866 >nul
title ЗаводПульт ERP
cd /d "%~dp0"
if not exist server.js goto unzip
if exist runtime\node.exe goto run
if /i "%PROCESSOR_ARCHITECTURE%%PROCESSOR_ARCHITEW6432%"=="x86" goto oldwin
where curl.exe >nul 2>nul || goto oldwin

echo.
echo   Первый запуск: скачиваю Node.js с официального сайта nodejs.org, около 90 МБ.
echo   Это бесплатная программа, на которой работает ЗаводПульт. Нужно один раз.
echo.
if not exist runtime mkdir runtime
if not exist runtime goto noaccess
curl.exe --fail --location --retry 3 --output runtime\node.part https://nodejs.org/dist/v24.24.0/win-x64/node.exe
if errorlevel 1 goto nonet
certutil -hashfile runtime\node.part SHA256 | findstr /i 48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e >nul
if errorlevel 1 goto broken
move /y runtime\node.part runtime\node.exe >nul

:run
runtime\node.exe server.js --open %*
if errorlevel 1 pause
exit /b

:unzip
echo.
echo   Сначала распакуйте архив: правая кнопка мыши - "Извлечь все",
echo   затем откройте распакованную папку и запустите start.bat оттуда.
goto stop

:oldwin
echo.
echo   Нужна 64-разрядная Windows 10 или 11. На этом компьютере программа не запустится,
echo   но открывать ее в браузере с другого компьютера он сможет.
goto stop

:noaccess
echo.
echo   В эту папку нельзя записывать файлы. Перенесите программу, например, в C:\ZavodPult
goto stop

:nonet
del runtime\node.part 2>nul
echo.
echo   Не получилось скачать. Проверьте интернет и запустите start.bat еще раз.
echo   Если интернета на этом компьютере нет: скачайте на другом файл
echo   https://nodejs.org/dist/v24.24.0/win-x64/node.exe
echo   и положите его в папку runtime рядом с start.bat.
goto stop

:broken
del runtime\node.part 2>nul
echo.
echo   Файл скачался с ошибкой, я его удалил. Запустите start.bat еще раз.

:stop
echo.
pause
exit /b 1
