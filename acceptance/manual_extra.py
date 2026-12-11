# Независимый ручной пересчёт для автодоз, инфузий, пикового СУГ, периферического доступа и Ca/P. Ядро NeoPN Pro НЕ используется.
# Правило 75%: масса при рождении от 1000 г и энтерально от 75% потребности — инфузия ПП не назначается (решение врача 11.12.2026).
# Автодозы по суткам — схема отделения: Аминовен 1,5 г/кг +0,5/сут до 4; Смофлипид 1,5 г/кг +0,5/сут до 3,5, за вычетом жира молока (D1, решение врача 2026-12-09).
import json, os
from manual import MILK
d=os.path.dirname(os.path.abspath(__file__))
def calc(c):
    kg=c['weightG']/1000; per=c['total']*kg; ent=c['ent']; iv=per-ent
    aaKg=c['aa'] if c.get('aa') is not None else min(4,1.5+0.5*(c['dol']-1))
    fatKg=c['fat'] if c.get('fat') is not None else min(3.5,1.5+0.5*(c['dol']-1))
    kc,pr,ft,cb=MILK[c['milk']] if c['milk'] else (0,0,0,0); q=ent/100
    # Правило отделения (решение врача 11.12.2026): масса при рождении от 1000 г и энтерально от 75% потребности — растворы ПП не назначаются.
    noiv=c.get('bw') is not None and c['bw']>=1000 and ent>=0.75*per-1e-9
    if noiv:
        inf=c.get('infusions',[]); medG=sum(i['rate']*i['hours']*i['glucose']/100 for i in inf); g=medG*1000/kg/1440
        return {'kg':kg,'aaKg':0,'fatKg':0,'aa':0,'fat':0,'ca':0,'na':0,'k':0,'mg':0,'main':0,'g10':0,'g40':0,'water':0,'conc':0,
                'girMean':g,'peakUpper':g+sum(i['rate']*i['glucose']*10/(kg*60) for i in inf),'peakActual':None,'osm':0,'aaSkipped':True,'noIv':True}
    aa_g=aaKg*kg-pr*q; skipped=aa_g<0.5*kg; aa_g=0 if skipped else aa_g; aa=aa_g/0.1
    fat_g=max(0,fatKg*kg-ft*q); fatKg=fat_g/kg; fat=fat_g/0.2; ca=c['ca']*kg; lytes=c['dol']>=4
    na=c['na']*kg/1.711 if lytes else 0; k=c['k']*kg/0.537 if lytes else 0; mg=c['mg']*kg/1.01 if lytes else 0
    inf=c.get('infusions',[]); vol=sum(i['rate']*i['hours'] for i in inf); medG=sum(i['rate']*i['hours']*i['glucose']/100 for i in inf)
    main=iv-vol-fat; rest=main-aa-ca-na-k-mg
    G=max(0,c['gir']*kg*1.44-medG); g40=0
    if not c['gir']: g10=rest                       # цель СУГ не задана: глюкоза 10% добирает остаток
    elif G<=0.1*rest+1e-9: g10=G/0.1
    elif c.get('glu40'): g40=(G-0.1*rest)/0.3; g10=rest-g40
    else: g10=rest
    water=rest-g10-g40; gG=g10*0.1+g40*0.4
    girMain=gG*1000/kg/1440; girMean=girMain+medG*1000/kg/1440
    act=lambda i,h: i['start']<=h<i['start']+i['hours']
    hourly=[girMain+sum(i['rate']*i['glucose']*10/(kg*60) for i in inf if act(i,h)) for h in range(24)]
    upper=girMain+sum(i['rate']*i['glucose']*10/(kg*60) for i in inf)
    osm=(gG/180*1000+(aa*885+ca*680+na*3418+k*1074+mg*2030)/1000)/main*1000
    return {'kg':kg,'aaKg':aaKg,'fatKg':fatKg,'aa':aa,'fat':fat,'ca':ca,'na':na,'k':k,'mg':mg,'main':main,'g10':g10,'g40':g40,'water':water,'conc':gG/main*100,
            'girMean':girMean,'peakUpper':upper,'peakActual':max(hourly),'osm':osm,'aaSkipped':skipped,'noIv':False}
if __name__=='__main__':
    C=json.load(open(d+'/cases_extra.json')); out={c['id']:calc(c) for c in C}
    json.dump(out,open(d+'/expected_manual_extra.json','w'),ensure_ascii=False,indent=1)
    for k,v in out.items(): print(k,{x:round(y,3) if isinstance(y,float) else y for x,y in v.items() if x in('aaKg','fatKg','aa','fat','main','g10','g40','water','conc','girMean','peakUpper','peakActual')})
