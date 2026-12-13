@echo off
setlocal
cd /d "%~dp0"
echo NeoPN Network - Windows 11 x64 - TEST ONLY
echo Installs a local pilot on 127.0.0.1:8787. No firewall changes.
powershell.exe -NoProfile -Command "if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {exit 1}"
if errorlevel 1 (
 echo Ask your IT administrator to run Install.cmd as administrator.
 pause
 exit /b 1
)
set "DEST=%ProgramFiles%\NeoPN Network"
if exist "%DEST%\data\ward.key" (
 echo Existing installation detected. Nothing replaced.
 pause
 exit /b 1
)
if not exist "%DEST%" mkdir "%DEST%" || goto fail
if exist "node.exe" (
 copy /y "node.exe" "%DEST%\node.exe" >nul || goto fail
) else (
 echo Downloading official Node.js 24.24.0 runtime...
 curl.exe --proto "=https" --fail -o "%DEST%\node.exe" "https://nodejs.org/dist/v24.24.0/win-x64/node.exe" || goto fail
)
powershell.exe -NoProfile -Command "$ErrorActionPreference='Stop'; $p=Join-Path $env:DEST 'node.exe'; if((Get-FileHash -Algorithm SHA256 -LiteralPath $p).Hash -ne '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'){throw 'Unexpected runtime hash'}; if((Get-AuthenticodeSignature -LiteralPath $p).Status -ne 'Valid'){throw 'Invalid signature'}"
if errorlevel 1 goto fail
"%DEST%\node.exe" "%~dp0install.cjs"
if errorlevel 1 goto fail
echo Open http://127.0.0.1:8787 on this PC. Change the temporary password now.
pause
exit /b 0
:fail
echo Installation stopped. Do not delete existing data. Contact the center IT team.
pause
exit /b 1
