@echo off
echo Ensure all users have saved and logged out.
choice /M "Stop NeoPN Network"
if errorlevel 2 exit /b 0
schtasks.exe /End /TN NeoPN-Network
pause
