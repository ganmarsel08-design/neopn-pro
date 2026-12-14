'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {nextWardBundle}=require('./rollover.cjs');
const {DatabaseSync}=require('node:sqlite');
const {promisify}=require('node:util');
process.umask(0o077);
const root=process.cwd(), file=n=>path.join(root,n);
const mode=process.argv[2]||'run',dbfile=file('ward.db'),keyfile=file('ward.key');
const token=()=>crypto.randomBytes(32).toString('base64url');
const derive=(password,salt)=>promisify(crypto.scrypt)(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024});
if(mode==='init'){
 if(fs.existsSync(dbfile)||fs.existsSync(keyfile))throw Error('Existing data. Initialization cancelled.');
 fs.writeFileSync(keyfile,crypto.randomBytes(32),{flag:'wx'});
}
const key=fs.readFileSync(keyfile);
function seal(context,data){
 const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);
 c.setAAD(Buffer.from(context));
 const out=Buffer.concat([c.update(data),c.final()]);
 return Buffer.concat([iv,c.getAuthTag(),out]);
}
function open(context,data){
 const b=Buffer.from(data),d=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12));
 d.setAAD(Buffer.from(context));d.setAuthTag(b.subarray(12,28));
 return Buffer.concat([d.update(b.subarray(28)),d.final()]);
}
if(mode==='restore'){
 const dest=path.resolve(process.argv[4]);
 fs.mkdirSync(dest,{recursive:true});
 if(fs.readdirSync(dest).length)throw Error('Restore directory must be empty');
 const target=path.join(dest,'ward.db');
 fs.writeFileSync(target,open('ward-backup-v1',fs.readFileSync(process.argv[3])),{flag:'wx'});
 const verify=new DatabaseSync(target,{readOnly:true});
 if(verify.prepare('pragma integrity_check').get().integrity_check!=='ok')throw Error('Integrity check failed');
 for(const b of verify.prepare('select * from beds').all())JSON.parse(open('bed:'+b.id+':'+b.rev,b.data));
 verify.close();fs.copyFileSync(keyfile,path.join(dest,'ward.key'),fs.constants.COPYFILE_EXCL);
 console.log('Verified restore in separate directory');process.exit(0);
}
if(!fs.existsSync(dbfile)&&mode!=='init')throw Error('No ward database');
const db=new DatabaseSync(dbfile);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=4000;
CREATE TABLE IF NOT EXISTS users(login TEXT PRIMARY KEY, role TEXT, salt TEXT, hash BLOB, active INTEGER DEFAULT 1, reset INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS beds(id INTEGER PRIMARY KEY, rev INTEGER, data BLOB, signed TEXT, stamp INTEGER);
CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY, stamp INTEGER, actor TEXT, action TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS done(id TEXT PRIMARY KEY, stamp INTEGER, actor TEXT, detail BLOB);`);
const query=s=>db.prepare(s);
const audit=(actor,action,detail='')=>query('INSERT INTO events(stamp,actor,action,detail) VALUES(?,?,?,?)').run(Date.now(),actor,action,String(detail));
function atomic(fn){
 db.exec('BEGIN IMMEDIATE');
 try{const data=fn();db.exec('COMMIT');return data}
 catch(e){db.exec('ROLLBACK');throw e}
}
const getUser=id=>query('SELECT * FROM users WHERE login=?').get(id);
const getBed=id=>query('SELECT * FROM beds WHERE id=?').get(id);
function read(b){return b?JSON.parse(open('bed:'+b.id+':'+b.rev,b.data)):[null,null,null]}
function save(id,rev,parts){
 query('INSERT OR REPLACE INTO beds VALUES(?,?,?,NULL,NULL)').run(id,rev,seal('bed:'+id+':'+rev,JSON.stringify(parts)));
}
function check(ok,message='Проверьте данные.',status=400){
 if(!ok)throw Object.assign(Error(message),{status});
}
function same(b,rev){check((b?.rev||0)===rev,'Карта уже изменена другим пользователем.',409)}
const bedOK=id=>Number.isInteger(id)&&id>=1&&id<=22;
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
function parse(s){
 try{return JSON.parse(s,(k,v)=>{if(['__proto__','prototype','constructor'].includes(k))throw Error();return v})}
 catch{check(false,'Неверный формат данных.')}
}
const dateOK=s=>/^\d{4}-\d\d-\d\d$/.test(s);
function validate(parts){
 check(Array.isArray(parts)&&parts.length===3);
 for(const [i,str] of parts.entries()){
  if(str===null)continue;
  check(typeof str==='string'&&str.length<=8e6);
  const x=parse(str);check(object(x));
  if(i){check(object(x.days)&&Object.keys(x.days).every(dateOK));if(i===2)continue}
  for(const v of i?Object.values(x.days):[x]){
   check(object(v)&&object(v.f)&&dateOK(v.day));
   for(const k of ['records','inf','advanced','manual'])check(!v[k]||Array.isArray(v[k])&&v[k].every(object));
   for(const k of Object.keys(v.naz||{}))check(/^[a-z0-9_-]+$/i.test(k));
  }
 }
}
function day(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Qyzylorda'}).format(new Date(Date.now()-9*3600000))}
// Перенос выполняет сервер даже при закрытых клиентах. Каждая новая смена
// получает свою версию без подписи и без отметок об исполнении.
function advanceBeds(td, ids){
 const rows=ids?[...ids].map(getBed):query('SELECT * FROM beds').all();
 for(const b of rows){
  const parts=read(b);
  let next;
  try{
   next=nextWardBundle(parts,td,Date.now());
   if(!next)continue;
   validate(next);
  }catch(e){
   if(ids)throw e;
   audit('system','shift-review',b.id+' / '+td);
   continue
  }
  save(b.id,b.rev+1,next);
  audit('system','shift-draft',b.id+' / '+td);
 }
}
let advancedDay='';
function ensureShift(){
 const td=day();
 if(advancedDay!==td){atomic(()=>advanceBeds(td));advancedDay=td}
 return td;
}
const snapDir=file('backups');
function backup(){
 fs.mkdirSync(snapDir,{recursive:true});
 const name=new Date().toISOString().replace(/[:.]/g,'-')+'.npdb';
 const p=path.join(snapDir,name);
 const tmp=file('vacuum-'+token()+'.db');
 try{
  db.exec("VACUUM INTO '"+tmp.replaceAll("'","''")+"'");
  const bytes=fs.readFileSync(tmp),packed=seal('ward-backup-v1',bytes);
  fs.writeFileSync(p+'.tmp',packed,{flag:'wx'});
  if(!open('ward-backup-v1',fs.readFileSync(p+'.tmp')).equals(bytes))throw Error('Bad backup');
  fs.renameSync(p+'.tmp',p);
 }finally{fs.rmSync(tmp,{force:true})}
 for(const f of fs.readdirSync(snapDir))if(/^\d{4}-\d\d-\d\dT[0-9Z-]+\.npdb$/.test(f)&&fs.statSync(path.join(snapDir,f)).mtimeMs<Date.now()-30*86400000)fs.unlinkSync(path.join(snapDir,f));
 audit('system','backup',name);
 return name;
}
const sessions=new Map(),attempts=new Map();
const revoke=id=>{for(const [t,s] of sessions)if(s.id===id)sessions.delete(t)};
async function credential(password){
 check(typeof password==='string'&&password.trim().length>=12&&password.length<=160,'Пароль от 12 до 160 символов.');
 const salt=token();return [salt,await derive(password,salt)];
}
async function init(){
 const pw=token().slice(0,20);
 query("INSERT INTO users(login,role,salt,hash) VALUES('admin','admin',?,?)").run(...await credential(pw));
 console.log('admin '+pw);db.close()
}
function nurseView(b){
 if(!b?.signed)return null;
 const x=JSON.parse(read(b)[0]);
 if(!x||x.day!==day())return null;
 const rows=x.records.map(q=>{
  const times=q.schedule?.length?q.schedule:[''];
  const slots=times.map((time,i)=>{
   const hash=crypto.createHmac('sha256',key).update(JSON.stringify([x.day,x.f.card,q.key,time])).digest('hex');
   const done=query('SELECT stamp,actor,detail FROM done WHERE id=?').get(hash);
   return {time,hash,done:done&&{stamp:done.stamp,actor:done.actor,previous:JSON.parse(open('done:'+hash,done.detail)).dose}};
  });
  return {name:q.name,dose:q.dose,prep:q.prep,route:q.route,periodCount:q.periodCount,times:q.times,slots};
 });
 return {id:b.id,rev:b.rev,name:x.f.name,card:x.f.card,day:x.day,admitTime:x.admitTime,stamp:b.stamp,signed:b.signed,rows};
}
function signed(){return query('SELECT * FROM beds WHERE signed IS NOT NULL').all().map(nurseView).filter(Boolean)}
let hashCount=0;
async function api(route,v,req){
 check(object(v));
 const ip=req.socket.remoteAddress;
 if(route==='login'){
  const {login,password}=v;
  check(typeof login==='string'&&login.length<=48&&typeof password==='string'&&password.length<=160);
  const times=(attempts.get(ip)||[]).filter(t=>Date.now()-t<60000);
  check(times.length<12&&hashCount<3,'Повторите вход через минуту.',429);
  times.push(Date.now());attempts.set(ip,times);
  const u=getUser(login);
  let h;hashCount++;
  try{h=await derive(password,u?.salt||'missing')}finally{hashCount--}
  if(!u?.active||!crypto.timingSafeEqual(h,u.hash)||getUser(login)?.salt!==u.salt||!getUser(login).active){
   audit('system','denied',ip);check(false,'Проверьте логин и пароль.',401)
  }
  const t=token();sessions.set(t,{id:login,start:Date.now(),last:Date.now()});
  audit(login,'login',ip);return {token:t,login,role:u.role,reset:u.reset,demo:!!process.env.NEOPN_DEMO};
 }
 const tokenId=req.headers.authorization?.slice(7),s=sessions.get(tokenId);
 const verify=()=>check(s&&sessions.get(tokenId)===s&&Date.now()-s.last<900000&&Date.now()-s.start<28800000,'Войдите заново.',401);
 verify();
 const id=s.id,u=getUser(id),admin=u.role==='admin',writer=admin||u.role==='doctor';
 if(v.active===true)s.last=Date.now();
 if(route==='logout'){sessions.delete(tokenId);audit(id,'logout');return {}}
 if(route==='password'){
  const c=await credential(v.password);verify();
  query('UPDATE users SET salt=?,hash=?,reset=0 WHERE login=?').run(...c,id);
  revoke(id);audit(id,'password');return {}
 }
 check(!u.reset,'Сначала смените пароль.',403);
 if(route==='nurse')return signed();
 if(route==='done'){
  check(u.role==='nurse','Только для медсестры.',403);
  check(bedOK(v.id));
  return atomic(()=>{
   const b=getBed(v.id);same(b,v.rev);const x=nurseView(b);
   const r=x?.rows.find(row=>row.slots.some(k=>k.hash===v.hash&&k.time&&!k.done));
   check(r,'Нет актуального назначения или уже выполнено.',409);
   query('INSERT INTO done VALUES(?,?,?,?)').run(v.hash,Date.now(),id,seal('done:'+v.hash,JSON.stringify({card:x.card,day:x.day,name:r.name,dose:r.dose,route:r.route,slot:r.slots.find(k=>k.hash===v.hash).time})));
   audit(id,'done',v.id+' / '+v.hash.slice(0,10));return {}
  })
 }
 check(writer,'Доступ ограничен.',403);
 if(route==='history'){
  return query('SELECT * FROM done ORDER BY stamp DESC LIMIT 100').all().map(r=>({...JSON.parse(open('done:'+r.id,r.detail)),actor:r.actor,stamp:r.stamp}));
 }
 if(route==='sync'){
  check(object(v.known)&&Array.isArray(v.changes)&&v.changes.length<=22);
  if(v.importing){check(!process.env.NEOPN_DEMO,'Перенос недоступен в демо.',403);check(admin,'Только администратор.',403);backup()}
  const shift=ensureShift();
  return atomic(()=>{
   const ids=new Set();
   for(const {id:b,rev,parts} of v.changes){
    check(bedOK(b)&&!ids.has(b));ids.add(b);validate(parts);
    const old=getBed(b);same(old,rev);
    if(v.importing)check(!read(old).some(Boolean),'Койка занята.',409);
    save(b,rev+1,parts);audit(id,v.importing?'import':old?.signed?'edit-unpublish':'edit',b+' / v'+(rev+1));
   }
   if(v.importing)advanceBeds(shift,ids);
   const rows=[];
   for(const b of query('SELECT id,rev,signed FROM beds').all()){
    if(v.known[b.id]!==b.rev)rows.push({...b,parts:read(getBed(b.id))});
   }
   if(v.first)audit(id,'view');
   return {rows,shift}
  })
 }
 if(route==='sign'||route==='withdraw'){
  check(bedOK(v.id));
  return atomic(()=>{
   const b=getBed(v.id);same(b,v.rev);check(b);
   const x=JSON.parse(read(b)[0]);
   if(route==='sign'){
    check(!x?.carryFrom&&!x?.autoDraft&&x?.day===day()&&x.f.name?.trim()&&x.f.card?.trim()&&x.records?.length&&x.canSign===true,'Нужна актуальная проверенная карта с ФИО и номером.');
    check(x.records.every(r=>r.key&&r.name&&r.dose&&r.route&&['ok','info'].includes(r.state)),'Проверьте назначения.');
   }
   save(b.id,b.rev+1,read(b));
   if(route==='sign')query('UPDATE beds SET signed=?,stamp=? WHERE id=?').run(id,Date.now(),b.id);
   audit(id,route,b.id+' / v'+(b.rev+1));return {rev:b.rev+1}
  })
 }
 check(admin,'Только для администратора.',403);
 if(route==='admin')return {users:query('SELECT login,role,active,reset FROM users').all(),events:query('SELECT * FROM events ORDER BY seq DESC LIMIT 150').all()};
 if(route==='backup')return {name:backup()};
 const login=v.login;
 check(typeof login==='string'&&/^[a-z0-9._-]{3,32}$/.test(login)&&login!==id,'Проверьте логин.');
 if(route==='create'){
  check(['admin','doctor','nurse'].includes(v.role));
  const c=await credential(v.password);verify();
  check(!getUser(login),'Пользователь уже есть.');
  query('INSERT INTO users(login,role,salt,hash) VALUES(?,?,?,?)').run(login,v.role,...c);
 }else if(route==='disable'){
  check(getUser(login));
  query('UPDATE users SET active=0 WHERE login=?').run(login);revoke(login);
 }else if(route==='reset'){
  const c=await credential(v.password);verify();check(getUser(login));
  query('UPDATE users SET active=1,reset=1,salt=?,hash=? WHERE login=?').run(...c,login);revoke(login);
 }else check(false);
 audit(id,route,login);return {};
}
function run(){
 const config=fs.existsSync(file('lan.json'))?JSON.parse(fs.readFileSync(file('lan.json'),'utf8')):null;
 const port=config?8443:Number(process.env.NEOPN_PORT||8787);
 const host=config?config.address:'127.0.0.1';
 if(config&&(!require('node:net').isIPv4(host)||!/^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(host)||!/^([a-z\d-]+\.)+[a-z\d-]+$/i.test(config.dns)))throw Error('Check lan.json');
 if(config){
  const cert=new crypto.X509Certificate(fs.readFileSync('server.crt'));
  if(!cert.checkHost(config.dns)||Date.parse(cert.validTo)<=Date.now()||Date.parse(cert.validFrom)>Date.now())throw Error('Check server certificate');
 }
 const origin=config?'https://'+config.dns+':8443':'http://127.0.0.1:'+port;
 const resources={'/':'index.html','/shell.js':'shell.js','/ward':'ward.html','/ward.js':'ward.js'};
 async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
  try{
   check(req.headers.host===origin.split('//')[1],'Адрес сервера не совпадает.',403);
   if(req.method==='GET'&&Object.hasOwn(resources,req.url)){
    res.setHeader('Content-Type',req.url.endsWith('js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8');
    return res.end(fs.readFileSync(path.join(__dirname,resources[req.url])));
   }
   check(req.method==='POST'&&req.headers.origin===origin&&req.headers['content-type']==='application/json'&&/^\/api\/[a-z]+$/.test(req.url),'Запрос отклонён.',403);
   let n=0,chunks=[];
   for await(const chunk of req){n+=chunk.length;check(n<=32*1024*1024,'Превышен размер запроса.',413);chunks.push(chunk)}
   const out=await api(req.url.slice(5),parse(Buffer.concat(chunks).toString()),req);
   res.setHeader('Content-Type','application/json');res.end(JSON.stringify(out));
  }catch(e){
   res.statusCode=e.status||500;res.end(JSON.stringify({error:e.status?e.message:'Ошибка сервера. Проверьте сохранение.'}));
  }
 }
 const server=config?require('node:https').createServer({key:fs.readFileSync('server.key'),cert:fs.readFileSync('server.crt'),minVersion:'TLSv1.2'},handler):require('node:http').createServer(handler);
 server.requestTimeout=30000;
 ensureShift();
 setInterval(()=>{try{ensureShift()}catch{audit('system','shift-failed')}},1000).unref();
 server.listen(port,host,()=>console.log(origin));
 let last='';
 setInterval(()=>{
  for(const [t,s] of sessions)if(Date.now()-s.last>=900000||Date.now()-s.start>=28800000)sessions.delete(t);
  for(const [ip,entries] of attempts)if(Date.now()-entries.at(-1)>60000)attempts.delete(ip);
  if(last!==day())try{backup();last=day()}catch{audit('system','backup-failed')}
 },60000).unref();
}
if(mode==='init')init();else if(mode==='backup'){console.log(backup());db.close()}else if(mode==='run')run();else throw Error('Unknown mode');
