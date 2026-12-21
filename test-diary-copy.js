'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const src = fs.readFileSync(process.argv[2] || 'diary-ui.js','utf8');
const code = src.slice(src.indexOf('function dyPasteHtml('),src.indexOf('function dyFlash('));
const note='Строка <img src=x onerror=x> & «слово»\n\n'+'Длинный текст '.repeat(50);
const esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function rig(mode){
 const copy=[],out={},t={id:'dy-text',value:note,selectionStart:1,selectionEnd:4,selectionDirection:'forward',focus(){},select(){},setSelectionRange(...a){out.restored=a}};
 const active={focus(){out.focus=true}};
 const document={activeElement:active,addEventListener(type,cb,cap){assert.equal(type,'copy');copy.push([cb,!!cap])},removeEventListener(type,cb,cap){const i=copy.findIndex(([f,c])=>f===cb&&c===!!cap);if(i>=0)copy.splice(i,1)}};
 function fire(e){for(const [f,c] of [...copy].sort((a,b)=>b[1]-a[1]))f(e);return e}
 function evt(target=t){const data={};return {target,data,clipboardData:{setData:(k,v)=>data[k]=v},preventDefault(){this.defaultPrevented=true}}}
 if(['legacy','rich-reject'].includes(mode))document.execCommand=()=>{
  const e=fire(evt());assert.equal(e.defaultPrevented,true);out.event=e.data;return true;
 };
 const navigator={clipboard:mode==='failure'?null:{writeText:async text=>{out.plain=text}}};
 if(['rich','rich-reject'].includes(mode))navigator.clipboard.write=async items=>{if(mode==='rich-reject')throw Error('NotAllowedError');out.rich=items[0].items};
 class ClipboardItem{constructor(items){this.items=items}}
 const api=new Function('document','navigator','ClipboardItem','Blob','$','esc',code+'\nreturn {dyCopy,dyPasteHtml};')(document,navigator,ClipboardItem,Blob,()=>t,esc);
 return {api,out,copy,t,fire,evt};
}
async function run(){
 const a=rig('rich'),format=a.api.dyPasteHtml(note);
 assert.match(format,/<p style="margin:0;white-space:normal;overflow-wrap:anywhere">Строка &lt;img/);
 assert.match(format,/<br><\/p>/); assert.doesNotMatch(format,/<img|<pre|<code|monospace/);
 assert.equal(await a.api.dyCopy(note),true);
 assert.equal(await a.out.rich['text/plain'].text(),note);
 assert.equal(await a.out.rich['text/html'].text(),format);
 for(const mode of ['legacy','rich-reject']){
  const u=rig(mode);assert.equal(await u.api.dyCopy(note),true);
  assert.equal(u.out.event['text/html'],format);assert.equal(u.out.event['text/plain'],note);
  assert.deepEqual(u.out.restored,[1,4,'forward']);assert.equal(u.out.focus,true);assert.equal(u.copy.length,1);
  const e=u.fire(u.evt());assert.equal(e.data['text/plain'],note.slice(1,4));
  assert.ok(e.data['text/html'].includes(note.slice(1,4)));
  assert.equal(u.fire(u.evt({id:'other'})).defaultPrevented,undefined);
  u.t.selectionEnd=u.t.selectionStart;assert.equal(u.fire(u.evt()).defaultPrevented,undefined);
 }
 const plain=rig('plain');assert.equal(await plain.api.dyCopy(note),true);assert.equal(plain.out.plain,note);
 assert.equal(await rig('failure').api.dyCopy(note),false);
 console.log('Diary copy: rich output, exact text, local copy event, rejection, selection and failure pass');
}
run().catch(error=>{console.error(error);process.exitCode=1});
