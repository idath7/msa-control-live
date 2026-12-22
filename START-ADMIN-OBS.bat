@echo off
title OBS Live Admin & Overlay Server (Multi-PC LAN)
cd /d "%~dp0"
echo ================================================================
echo   Menjalankan OBS Live Broadcast Admin Server (Multi-PC LAN)...
echo   Lihat alamat IP LAN di bawah untuk PC OBS & PC/HP Admin lain.
echo   Tombol "Restart Server" di Admin otomatis me-restart di sini.
echo   JANGAN tutup jendela ini selama siaran live OBS berlangsung.
echo ================================================================

start "" http://localhost:3456
node src\supervisor.js
pause
