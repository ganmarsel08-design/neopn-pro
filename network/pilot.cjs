// Disposable loopback demo, no access to the installed database.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn,execFileSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'NeoPN-Demo-'));
const server=path.join(__dirname,'server.cjs');
const cred=execFileSync(process.execPath,[server,'init'],{cwd:dir,encoding:'utf8'}).trim();
const child=spawn(process.execPath,[server],{cwd:dir,stdio:['ignore','pipe','inherit'],env:{...process.env,NEOPN_PORT:'18789',NEOPN_DEMO:'1'}});
child.stdout.once('data',buf=>{
 const url=buf.toString().trim();
 if(url!=='http://127.0.0.1:18789'){child.kill();return}
 console.log('\nDEMO ONLY - SYNTHETIC DATA\n'+url+'\nLogin and temporary password:\n'+cred+'\nAfter login, change password. Keep this window open. Press Enter to stop and erase demo.\n');
 if(process.platform==='win32')spawn('explorer.exe',[url],{stdio:'ignore',detached:true}).unref();
 process.stdin.once('data',()=>child.kill())
});
process.on('SIGINT',()=>child.kill());
child.on('exit',code=>{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});process.exit(code||0)});
