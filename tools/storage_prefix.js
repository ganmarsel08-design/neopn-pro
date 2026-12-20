// Отдельное хранилище для варианта NeoPN на том же сайте (тот же origin github.io):
// все ключи localStorage получают префикс, поэтому вариант не читает и не меняет записи рабочей NeoPN,
// а рабочая NeoPN не видит записей варианта. Код самой NeoPN не меняется.
// События хранения: чужие (рабочая NeoPN, другие варианты) не доходят до страницы; свои доходят
// с ключом без префикса — защита от правки одной койки в двух вкладках работает как в рабочей NeoPN.
'use strict';
module.exports = function storagePrefix(prefix, opts) {
  opts = opts || {};
  if (!/^[a-z-]+:$/.test(prefix)) throw Error('Префикс вида «neopn-xx:»');
  return `<script>
/* Отдельное хранилище «${prefix}»: ключи рабочей NeoPN (neopn.*) отсюда недоступны. */
(function(){
 var P='${prefix}',S=Storage.prototype,g=S.getItem,s=S.setItem,r=S.removeItem,ls=null,mine=new WeakSet();
 try{ls=window.localStorage}catch(e){}
 function k(t,x){return t===ls?P+String(x):x}
 S.getItem=function(x){return g.call(this,k(this,x))};
 S.setItem=function(x,v){return s.call(this,k(this,x),v)};
 S.removeItem=function(x){return r.call(this,k(this,x))};
 S.clear=function(){if(this!==ls)return;for(var i=this.length-1;i>=0;i--){var x=S.key.call(this,i);if(x&&x.indexOf(P)===0)r.call(this,x)}};
 window.addEventListener('storage',function(e){
  if(mine.has(e))return;
  e.stopImmediatePropagation();
  if(e.storageArea!==ls||!e.key||e.key.indexOf(P)!==0)return;
  var x=new StorageEvent('storage',{key:e.key.slice(P.length),oldValue:e.oldValue,newValue:e.newValue,url:e.url,storageArea:e.storageArea});
  mine.add(x);window.dispatchEvent(x);
 },true);${opts.noNetwork ? `
 var off=function(){throw new Error('Подключение устройств здесь отключено')};
 window.RTCPeerConnection=off;window.WebSocket=off;` : ''}
 window.NEOPN_STORE=P;${opts.rawRead ? `
 /* Только чтение записей рабочей NeoPN (для копирования карт по просьбе врача); записи туда нет. */
 window.NEOPN_RAW=Object.freeze({get:function(x){return ls?g.call(ls,String(x)):null}});` : ''}
})();
</script>`;
};
