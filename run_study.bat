@echo off
rem Study for real: the webcam Study Monitor + the island game, connected.
rem The game opens at http://localhost:8773 with its own save (run_game.bat's development save is untouched).
cd /d "%~dp0"
.venv\Scripts\python.exe study_monitor.py --game
pause
