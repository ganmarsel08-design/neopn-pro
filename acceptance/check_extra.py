# Сверка NeoPN с независимым ручным расчётом на доп. эталонах (автодозы, инфузии, пиковая СУГ, периферический доступ, Ca/P).
import subprocess, json, os, sys
d=os.path.dirname(os.path.abspath(__file__))
js=r'''
const {calculate}=require(process.argv[1]+'/../core');const C=require(process.argv[1]+'/cases_extra.json');const out={};
for(const c of C){const o={date:'2026-12-09',name:c.id,card:c.id,ga:c.ga,bw:c.bw,birthWeightG:c.bw,weightG:c.weightG,dol:c.dol,total:c.total,enteralMl:c.ent,milk:c.milk||undefined,ca:c.ca,na:c.na,k:c.k,mg:c.mg,p:c.p,gir:c.gir,fatHours:c.fatH,access:c.access,glu40:c.glu40,infusions:c.infusions};
 if(c.aa!==null&&c.aa!==undefined)o.aa=c.aa; if(c.fat!==null&&c.fat!==undefined)o.fat=c.fat;
 const r=calculate(o);out[c.id]=r.errors?{errors:r.errors}:{error:r.error||null,blocks:r.blocks,aaKg:r.aaKg,fatKg:r.fatKg,aa:r.ml.aa,fat:r.ml.fat,ca:r.ml.ca,na:r.ml.na,k:r.ml.k,mg:r.ml.mg,main:r.mainMl,g10:r.ml.g10,g40:r.ml.g40,water:r.ml.w,conc:r.conc,girMean:r.gir,peakUpper:r.peakUpper,peakActual:r.peakActual,osm:r.osm,notes:r.notes,ready:r.researchPrintReady,noIv:!!r.noIv}}
console.log(JSON.stringify(out))'''
N=json.loads(subprocess.run(['node','-e',js,d],capture_output=True,text=True,check=True).stdout)
C=json.load(open(d+'/cases_extra.json')); M=json.load(open(d+'/expected_manual_extra.json'))
MSG={'periphGlucose':'недопустима при периферическом','periphOsm':'периферический доступ недопустим','osmUnknown':'осмолярность не указана','needCentral':'Нужен центральный катетер','phos':'Фосфат: концентрация','caP':'Ca + P','noCa':'Кальций не назначен'}
fails=0; lines=[]
def cmp(i,k,a,b,tol=1e-6):
    global fails
    ok=(a is None and b is None) or (a is not None and b is not None and abs(a-b)<=tol+1e-6*abs(b))
    if not ok: fails+=1; lines.append('  РАСХОЖДЕНИЕ %s %s: ручной %s, NeoPN %s'%(i,k,b,a))
    return ok
for c in C:
    i=c['id']; n=N[i]; m=M[i]
    if 'errors' in n: fails+=1; lines.append('  ОШИБКА %s: %s'%(i,n['errors'])); continue
    if n.get('error'): fails+=1; lines.append('  ОШИБКА расчёта %s: %s'%(i,n['error'])); continue
    for k in ('aaKg','fatKg','aa','fat','ca','main','g10','g40','water','conc','girMean','peakUpper','osm'): cmp(i,k,n[k],m[k] if k not in('girMean',) else m['girMean'])
    if c['kind']=='infusion': cmp(i,'peakActual',n['peakActual'],m['peakActual'])
    ex=c.get('expect')
    if ex:
        blk=bool(n['blocks'])
        if blk!=ex['blocked']: fails+=1; lines.append('  РАСХОЖДЕНИЕ %s: блокировка ожидалась %s, получена %s %s'%(i,ex['blocked'],blk,n['blocks']))
        for code in ex.get('codes',[]):
            if not any(MSG[code] in b for b in n['blocks']): fails+=1; lines.append('  РАСХОЖДЕНИЕ %s: нет блока «%s»'%(i,code))
    if c['kind']=='auto' and c['id']=='A07' and not m['aaSkipped']: fails+=1
    if n['noIv']!=m['noIv']: fails+=1; lines.append('  РАСХОЖДЕНИЕ %s: правило 75%%, ожидалось %s, получено %s'%(i,m['noIv'],n['noIv']))
    if c['id']=='A05' and not n['noIv']: fails+=1; lines.append('  РАСХОЖДЕНИЕ A05: правило 75% не применено')
    if c['kind']=='auto' and m['aaSkipped'] and n['aa']!=0: fails+=1; lines.append('  РАСХОЖДЕНИЕ %s: Аминовен должен быть 0'%i)
    lines.append('%s ok: %s'%(i,c['note']) if not any(l.startswith('  ') and i in l for l in lines) else '%s ЕСТЬ РАСХОЖДЕНИЯ'%i)
print('\n'.join(lines)); print('Итого расхождений:',fails); json.dump(N,open(d+'/actual_neopn_extra.json','w'),ensure_ascii=False,indent=1); sys.exit(1 if fails else 0)
