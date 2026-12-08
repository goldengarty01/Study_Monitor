@echo off
rem The Deep (premium underwater world), for development: test controls, its own test save, no login.
cd /d "%~dp0"
.venv\Scripts\python.exe serve_game.py deep
