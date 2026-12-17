@echo off
title WealthWise - Personal Finance & AI Launcher
cd /d "%~dp0"
echo Launching WealthWise (Frontend + Backend + 3D Robot + AI)...
start "" /b powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:8080' -TimeoutSec 1; if ($r.StatusCode -eq 200) { Start-Process 'http://localhost:8080'; break } } catch {}; Start-Sleep -Seconds 1 }"
node start.mjs
pause
