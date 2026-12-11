# Независимый ручной пересчёт назначения по схеме ОРИТН — как врач считает на бумаге. Ядро NeoPN Pro (core.js) НЕ используется.
# Константы растворов — из Excel отделения (см. rules.js, статус excel/department): Аминовен 10%, Смофлипид 20% (2 ккал/мл), Ca глюконат 10% 9,3 мг/мл,
# NaCl 10% 1,711 ммоль/мл, KCl 4% 0,537, MgSO4 25% 1,01; глюкоза 3,4 ккал/г; осмолярность мОсм/л: Аминовен 885, Ca 680, NaCl 3418, KCl 1074, Mg 2030 (расчётная, решение врача; в Excel 4065).
import json, os, math
MILK={'Гр.молоко':(65,1.3,3.5,7),'Гр.молоко+обогатитель':(71,2,3.5,9.2),'Nutrilon Пре 0':(79,2.6,3.9,8.4),'PRE NAN':(80,2.3,4.2,8.6),'FrisoPRE':(80,2.2,4.3,8.2)}
def manual(c):
    kg=c['weightG']/1000; perDay=c['total']*kg; ent=c['ent']; iv=perDay-ent
    kc,pr,ft,cb=MILK[c['milk']] if c['milk'] else (0,0,0,0); q=ent/100
    milk={'kcal':kc*q,'prot':pr*q,'fat':ft*q,'carb':cb*q}
    aa_g=c['aa']*kg-milk['prot']; aa_g=0 if aa_g<0.5*kg else aa_g; aa=aa_g/0.1
    fat_g=max(0,c['fat']*kg-milk['fat']); fat=fat_g/0.2   # D1 (решение врача 2026-12-09): жир молока вычитается из дозы Смофлипида
    ca=c['ca']*kg
    lytes=c['dol']>=4
    na=c['na']*kg/1.711 if lytes else 0; k=c['k']*kg/0.537 if lytes else 0; mg=c['mg']*kg/1.01 if lytes else 0
    main=iv-fat; rest=main-aa-ca-na-k-mg
    G=c['gir']*kg*1440/1000                      # г глюкозы в сутки по цели
    reach=G<=0.1*rest+1e-9
    g10=G/0.1 if reach else rest; water=rest-g10
    gG=g10*0.1
    gir_act=gG*1000/kg/1440
    gir_max=0.1*rest*1000/kg/1440
    osm=(gG/180*1000+(aa*885+ca*680+na*3418+k*1074+mg*2030)/1000)/main*1000
    kcal=gG*3.4+aa_g*4+fat*2
    return {'kg':kg,'perDay':perDay,'ent':ent,'ivMl':iv,'aa':aa,'fat':fat,'ca':ca,'na':na,'k':k,'mg':mg,'main':main,'rest':rest,'g10':g10,'water':water,'reachable':reach,
            'girTarget':c['gir'],'girActual':gir_act,'girMax':gir_max,'rateMain':main/24,'rateFat':fat/c['fatH'],'fatGKgH':fat_g/kg/c['fatH'],'conc':gG/main*100,'osm':osm,
            'kcalParenteral':kcal,'kcalTotal':kcal+milk['kcal'],'mmolNa':na*1.711,'mmolK':k*0.537,'mmolMg':mg*1.01,'clMmol':na*1.711+k*0.537,'aaG':aa_g,'protTotal':aa_g+milk['prot']}
if __name__=='__main__':
    d=os.path.dirname(os.path.abspath(__file__)); cases=json.load(open(d+'/cases.json'))
    out={c['id']:manual(c) for c in cases}
    for c in cases: m=out[c['id']]; print(c['id'],'rest %.1f girMax %.2f target %s reachable %s'%(m['rest'],m['girMax'],c['gir'],m['reachable']))
    json.dump(out,open(d+'/expected_manual.json','w'),ensure_ascii=False,indent=1)
