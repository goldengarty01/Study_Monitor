@echo off
rem Packs FOCUS Desktop into one program file and puts it on the website for download:
rem   app\public\download\FOCUS-Desktop.exe  (served at /download/FOCUS-Desktop.exe)
cd /d "%~dp0"
.venv\Scripts\python.exe -m PyInstaller --noconfirm --clean --onefile --noconsole --name "FOCUS Desktop" --distpath desktop\dist --workpath desktopuild --specpath desktopuild desktopocus_desktop.py
if errorlevel 1 (echo Build failed & pause & exit /b 1)
if not exist app\public\download mkdir app\public\download
copy /y "desktop\dist\FOCUS Desktop.exe" app\public\download\FOCUS-Desktop.exe >nul
echo Built: app\public\download\FOCUS-Desktop.exe
pause
