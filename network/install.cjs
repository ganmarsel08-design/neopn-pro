'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const dest=path.dirname(process.execPath),data=path.join(dest,'data');
if(process.platform!=='win32'||path.basename(dest)!=='NeoPN Network')throw Error('Run Install.cmd as administrator on Windows x64');
if(fs.existsSync(data))throw Error('Existing data directory. No changes made.');
const powershell=script=>execFileSync(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',"$ErrorActionPreference='Stop';"+script],{env:{...process.env,DEST:dest},stdio:'inherit'});
powershell("if(Get-ScheduledTask -TaskName NeoPN-Network -ErrorAction SilentlyContinue){throw 'Task already exists'}");
for(const f of ['server.cjs','rollover.cjs','index.html','shell.js','ward.html','ward.js','README.md','Open.url','Start.cmd','Stop.cmd']){
 fs.copyFileSync(path.join(__dirname,f),path.join(dest,f))
}
fs.mkdirSync(data);
execFileSync(path.join(process.env.SystemRoot,'System32','icacls.exe'),[data,'/inheritance:r','/grant:r','*S-1-5-18:(OI)(CI)F','*S-1-5-32-544:(OI)(CI)F','*S-1-5-19:(OI)(CI)M'],{stdio:'inherit'});
execFileSync(process.execPath,[path.join(dest,'server.cjs'),'init'],{cwd:data,stdio:'inherit'});
powershell(`
$dir=$env:DEST
$action=New-ScheduledTaskAction -Execute (Join-Path $dir 'node.exe') -Argument ('"'+(Join-Path $dir 'server.cjs')+'" run') -WorkingDirectory (Join-Path $dir 'data')
$trigger=New-ScheduledTaskTrigger -AtStartup
$who=([System.Security.Principal.SecurityIdentifier]'S-1-5-19').Translate([System.Security.Principal.NTAccount]).Value
$principal=New-ScheduledTaskPrincipal -UserId $who -LogonType ServiceAccount
$options=New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -StartWhenAvailable -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName NeoPN-Network -Action $action -Trigger $trigger -Settings $options -Principal $principal | Out-Null
Start-ScheduledTask -TaskName NeoPN-Network
Start-Sleep -Seconds 4
if((Get-ScheduledTask -TaskName NeoPN-Network).State -ne 'Running'){throw 'Check NeoPN-Network in Task Scheduler'}
if((Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8787/' -TimeoutSec 6).StatusCode -ne 200){throw 'Local health check failed'}
`);
