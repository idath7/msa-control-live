@echo off
title OBS Live Admin & Overlay Server (Multi-PC LAN)
cd /d "%~dp0"
echo ================================================================
echo   Menjalankan OBS Live Broadcast Admin Server (Multi-PC LAN)...
echo   Lihat alamat IP LAN di bawah untuk PC OBS & PC/HP Admin lain.
echo   Tombol "Restart Server" di Admin otomatis me-restart di sini.
echo   JANGAN tutup jendela ini selama siaran live OBS berlangsung.
echo ================================================================

set MSA_SUPERVISED=1
start "" http://localhost:3456

:run_loop
node server.js
if %errorlevel%==42 (
  echo.
  echo [RESTART] Memuat ulang OBS Live Admin Server...
  timeout /t 1 /nobreak >nul
  goto run_loop
)

pause
