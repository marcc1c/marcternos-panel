@echo off
:: Compact Docker WSL VHDX - run as Administrator
:: Stops Docker/WSL, compacts docker_data.vhdx, reports sizes.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0compact-docker-vhdx.ps1"
pause
