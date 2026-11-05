@echo off
title School Portal - public host
setlocal

set "TUNNEL_DIR=%LOCALAPPDATA%\school-portal"
set "CLOUDFLARED=%TUNNEL_DIR%\cloudflared.exe"

if not exist "%CLOUDFLARED%" (
  echo One-time setup: downloading the tunnel tool...
  powershell -NoProfile -Command "New-Item -ItemType Directory -Force $env:LOCALAPPDATA'\school-portal' | Out-Null; Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile $env:LOCALAPPDATA'\school-portal\cloudflared.exe'"
  if errorlevel 1 (
    echo Download failed. Check your internet connection and run again.
    pause
    exit /b 1
  )
)

echo Starting the school portal server in a second window...
start "school portal server" /min cmd /c "npm install --loglevel=error && npm start"

echo Asking Cloudflare for a public HTTPS address...
echo Your public address appears below, after "https://". Give it to anyone.
echo PC must stay on and this window open for the site to stay up.
echo.

"%CLOUDFLARED%" tunnel --url http://localhost:3000 --no-autoupdate

pause
