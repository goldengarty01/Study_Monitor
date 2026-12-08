@echo off
rem FOCUS Desktop for development (the tray app the website talks to). Normal users install FOCUS-Desktop.exe.
cd /d "%~dp0"
start "" .venv\Scripts\pythonw.exe desktopocus_desktop.py
