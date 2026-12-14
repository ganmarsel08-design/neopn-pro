const fs=require('node:fs');
const read=f=>fs.readFileSync(f,'utf8');
const source=read('../NeoPN_Pro.html');
const start=source.indexOf('<script>'),end=source.indexOf(read('../devices.js'));
if(start<0||end<start)throw Error('Rebuild the standalone app');
const html=source.slice(0,start).replace(/<button id="open-link".*?<\/button>/,'')
 .replace('в этом браузере','на сервере отделения').replace('Все койки этого браузера','Все койки отделения')
 .replace('</style>','@media print{html:not(.verified-print) body{display:none!important}html:not(.verified-print)::before{content:"Используйте кнопку печати в карте."}}</style>')+
 '<script src="/ward.js"></script></body></html>';
const js=source.slice(start+8,end).replace('const serverRounds=false','const serverRounds=true').replaceAll('localStorage','wardStore')
 .replace('на этом устройстве','на сервере отделения').replaceAll('на этом устройстве','на сервере отделения')
 .replace("window.addEventListener('pagehide',()=>{if(bedCur){clearTimeout(bedT);bedSave()}});",'')
 .replace("window.print();show('calc')","window.print().finally(()=>show('calc'))")
 .replace("const bedQ=()=>{if(bedBusy||!bedCur)return;clearTimeout(bedT);bedT=setTimeout(bedSave,300)}",
 "const bedQ=()=>{if(bedBusy||!bedCur)return;clearTimeout(bedT);bedT=setTimeout(()=>{bedT=0;bedSave()},300)}")
 .replace('return {v:4,glu40:',"return {v:4,canSign:!!printOk&&$('date').value===($('admit').value&&$('admit').value<'09:00'?addDate(today(),1):today()),glu40:")
 .replace('function bedValues({at,records,nutrition,','function bedValues({at,records,nutrition,canSign,');
const script="(()=>{\nif(parent===window||!parent.bridge||!parent.seed)return;\n"+read('mirror.js')+'\n'+js+'\n'+read('sync.js')+'\n})();';
if(script.includes('supabase.co')||script.includes('localStorage')||!script.includes('canSign:'))throw Error('Review network integration');
fs.writeFileSync('ward.js',script);fs.writeFileSync('ward.html',html);
