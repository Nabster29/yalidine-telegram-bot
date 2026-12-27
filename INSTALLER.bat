@echo off
title Nabster Delivery - installation
cd /d "%~dp0"
if not exist "%~dp0app.py" (
  echo Faites d'abord un clic droit sur le fichier zip, puis "Extraire tout".
  pause
  exit /b 1
)
where py >nul 2>nul
if errorlevel 1 (
  echo Python est introuvable. Installez-le depuis python.org puis recommencez.
  pause
  exit /b 1
)

:ouverte
tasklist /fi "imagename eq Nabster Delivery.exe" 2>nul | find /i "Nabster" >nul
if not errorlevel 1 (
  echo Fermez d'abord l'application Nabster Delivery, puis appuyez sur une touche.
  pause >nul
  goto ouverte
)
set "DEST=%~dp0"
for /f "delims=" %%D in ('powershell -NoProfile -Command "[Environment]::GetFolderPath('Desktop')"') do set "BUREAU=%%D"
if exist "%BUREAU%\yalidine-bot\.env" set "DEST=%BUREAU%\yalidine-bot\"
if /i not "%DEST%"=="%~dp0" copy /y "%~dp0app.py" "%DEST%" >nul
if /i not "%DEST%"=="%~dp0" copy /y "%~dp0bot.py" "%DEST%" >nul
if /i not "%DEST%"=="%~dp0" copy /y "%~dp0icone.ico" "%DEST%" >nul
if /i not "%DEST%"=="%~dp0" copy /y "%~dp0ui.html" "%DEST%" >nul
cd /d "%DEST%"

echo [1/3] Telechargement des outils...
py -m pip install --upgrade --quiet pyinstaller requests
if errorlevel 1 goto erreur

echo [2/3] Creation de l'application, 1 a 3 minutes...
py -m PyInstaller --noconfirm --clean --onefile --windowed --name "Nabster Delivery" --icon "%CD%\icone.ico" --add-data "%CD%\ui.html;." --workpath "%TEMP%\nabster-build" --specpath "%TEMP%\nabster-build" --distpath . --log-level ERROR app.py
if errorlevel 1 goto erreur

echo [3/3] Raccourci sur le Bureau...
powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $env:BUREAU 'Nabster Delivery.lnk'));$s.TargetPath=(Join-Path (Get-Location).Path 'Nabster Delivery.exe');$s.WorkingDirectory=(Get-Location).Path;$s.Save()"
echo.
echo TERMINE. Ouvrez "Nabster Delivery" sur le Bureau.
pause
exit /b 0

:erreur
echo.
echo Une erreur est survenue. Envoyez une capture de cette fenetre.
pause
exit /b 1
