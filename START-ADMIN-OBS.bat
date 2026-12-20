@echo off
title OBS Live Admin & Overlay Server
cd /d "%~dp0"
echo ================================================================
echo   Menjalankan OBS Live Broadcast Admin Server...
echo   Dashboard akan terbuka otomatis di browser.
echo   JANGAN tutup jendela ini selama siaran live OBS berlangsung.
echo ================================================================
start "" http://localhost:3456
node server.js
pause
