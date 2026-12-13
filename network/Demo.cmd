@echo off
setlocal
cd /d "%~dp0"
echo NeoPN Network - demo only. Use fictional data.
set "DEST=%~dp0."
if not exist "node.exe" (
 echo Downloading official Node.js 24.24.0 runtime...
 curl.exe --proto "=https" --fail -o "node.exe" "https://nodejs.org/dist/v24.24.0/win-x64/node.exe" || goto fail
)
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $p=Join-Path $env:DEST 'node.exe'; if((Get-FileHash -Algorithm SHA256 -LiteralPath $p).Hash -ne '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'){throw 'Unexpected runtime hash'}; if((Get-AuthenticodeSignature -LiteralPath $p).Status -ne 'Valid'){throw 'Invalid signature'}"
if errorlevel 1 goto fail
"%~dp0node.exe" "%~dp0pilot.cjs"
if errorlevel 1 goto fail
exit /b 0
:fail
echo Demo failed. Contact the center IT team.
pause
exit /b 1
