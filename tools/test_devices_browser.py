"""Independent storage, mock signalling relay. REAL_RTC=1 needs a LAN interface."""
import os
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

url = (Path(__file__).resolve().parents[1] / 'NeoPN_Pro.html').as_uri()
with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
    browser = pw.chromium.launch(args=['--disable-features=WebRtcHideLocalIpsWithMdns','--allow-loopback-in-peer-connection'],executable_path=os.getenv('CHROMIUM_PATH'))
    errors, signals = [], []
    ctx=browser.new_context()
    a,b=ctx.new_page(),ctx.new_page()
    a.set_viewport_size({'width':1440,'height':950})
    b.set_viewport_size({'width':390,'height':840})
    for p in [a,b]:
        p.set_default_timeout(6500)
        p.on('pageerror',lambda e: errors.append(e.stack))
        p.add_init_script("""
        Object.defineProperty(window,'localStorage',{value:sessionStorage});
        const signaling=new BroadcastChannel('signaling');
        window.signals=[];
        signaling.onmessage=e=>ws.onmessage({data:e.data});
        window.WebSocket=class {
          constructor(){window.ws=this;setTimeout(()=>this.onopen(),10)}
          send(s){const m=JSON.parse(s);if(m.event==='phx_join'){
             this.onmessage({data:JSON.stringify({...m,event:'phx_reply',payload:{status:'ok'}})});
          }else if(m.event==='broadcast'){signals.push(s);signaling.postMessage(s)}}
          close(){this.onclose()}
        }""")
        if not os.getenv('REAL_RTC'):
            # The isolated test runner has no LAN interface. Exercise the same messages on a local test channel.
            p.add_init_script("""
              window.RTCPeerConnection=class {
                constructor(){
                  this.iceGatheringState='complete';
                  const bus=this.bus=new BroadcastChannel('test-data');
                  const ch=this.ch={send:data=>bus.postMessage(data),bufferedAmount:0,readyState:'open'};
                  bus.onmessage=e=>{
                    if(e.data==='close')ch.onclose();
                    else if(e.data==='open')ch.onopen();
                    else ch.onmessage({data:e.data instanceof Uint8Array?e.data.buffer:e.data});
                  }
                }
                createDataChannel(){return this.ch}
                async createOffer(){return {sdp:'candidate: offer'}}
                async createAnswer(){return {sdp:'candidate: answer'}}
                async setLocalDescription(v){this.localDescription=v}
                async setRemoteDescription(v){
                  if(v.sdp==='candidate: offer')this.ondatachannel({channel:this.ch});
                  else if(v.sdp==='candidate: answer'){this.bus.postMessage('open');this.ch.onopen()}
                  else throw Error();
                }
                close(){this.bus.postMessage('close');this.bus.close()}
              }""")
        p.goto(url)
        p.wait_for_timeout(100)
        p.on('dialog',lambda d:d.accept())
    a.evaluate("""()=>{
      for(const b of bedIds){
        const x={v:3,f:{name:'Карта-А'+b,card:'Т'+b,weight:1000,dol:1,total:120},day:today(),
                 records:[{name:'Тестовый',dose:'1 мл',route:'внутрь',schedule:['10:00','14:00'],state:'info'}]};
        localStorage.setItem(bedKey(b),JSON.stringify(x));daysRec(b,x,x.day,false);
      }
    }""")
    for p in [a,b]:
        p.evaluate("show('shift')")
        p.click('#open-link')
    a.click('#link-host')
    a.wait_for_function("$('link-code').value.length===32")
    code=a.input_value('#link-code')
    b.fill('#link-code',code)
    b.click('#link-join')
    try:
        b.wait_for_function("$('link-remote').children.length===22",timeout=13000)
        assert b.evaluate("!bedGet('1')")
        signals=a.evaluate('signals')+b.evaluate('signals')
        assert len(signals)==2
        assert all('Карта-А' not in m and code not in m and 'candidate:' not in m for m in signals)
        a.evaluate("""()=>{const x=bedGet('1');x.f.name='Правка';localStorage.setItem(bedKey('1'),JSON.stringify(x))}""")
        b.wait_for_function("$('link-remote').textContent.includes('Правка')")
        assert '10:00, 14:00' in b.text_content('#link-remote')
        a.click('#link-stop')
        b.wait_for_function("!$('link-remote').children.length")
    except Exception:
        print(errors,a.text_content('#link-status'),b.text_content('#link-status'),a.evaluate('signals.length'),b.evaluate('signals.length'))
        raise
    for p in [a,b]:
        # Где есть карты, а копии ещё нет, раздел копии открыт сразу; без карт — как раньше.
        assert p.evaluate("document.getElementById('link-backup').open")==(p is a)
        if p is b:p.click('#link-backup summary')
        p.fill('#link-pass','test-password-file')
    with a.expect_download() as down:
        a.click('#link-export')
    dest=Path(tmp)/'test.neopn'
    down.value.save_as(dest)
    assert 'Карта-А'.encode() not in dest.read_bytes()
    b.set_input_files('#link-file',dest)
    b.evaluate("localStorage.setItem(bedKey(1),JSON.stringify({day:today(),f:{name:'Оставить'}}))")
    b.fill('#link-pass','incorrect-password')
    b.click('#link-import')
    b.wait_for_function("$('link-result').textContent.includes('Не удалось')")
    assert b.evaluate("!bedGet('22')")
    b.fill('#link-pass','test-password-file')
    b.click('#link-import')
    b.wait_for_function("$('link-result').textContent.includes('Восстановлено')")
    assert b.evaluate("bedGet(1).f.name==='Оставить' && bedIds.every(i=>!!bedGet(i)) && !!daysGet(22).days[today()]")
    assert not errors,errors
    print('22 beds, peer stream, updates, disconnect, encrypted file, password and collision tests passed')
    browser.close()
