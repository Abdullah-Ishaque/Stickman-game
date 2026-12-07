@echo off
rem Double-click this file to start the game server, then open http://localhost:8000
cd /d "%~dp0"
start "" http://localhost:8000
node server.js
pause
