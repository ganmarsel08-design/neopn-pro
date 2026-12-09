# Формирует REPORT.md: по каждому из 10 эталонов — Excel, эмуляция логики Excel, ручной расчёт по схеме ОРИТН, NeoPN Pro.
import json, os, emulate
d=os.path.dirname(os.path.abspath(__file__))
C=json.load(open(d+'/cases.json')); X=json.load(open(d+'/expected_excel.json')); M=json.load(open(d+'/expected_manual.json')); N=json.load(open(d+'/actual_neopn.json'))
MK=emulate.MK
f=lambda v:'—' if v is None or v=='' else (('%.3f'%v).rstrip('0').rstrip('.') if isinstance(v,(int,float)) else str(v))
out=[]
for c in C:
    i=c['id']; x=X[i]; m=M[i]; n=N[i]; e=emulate.emu(c); kg=m['kg']
    xv=lambda k: x.get(k) if x.get(k) is not None else 0
    mk=MK.get(c['milk'],(0,)*10) if c['milk'] else (0,)*10; q=c['ent']/100
    totFatNeo=(n['ml']['fat']*0.2+mk[2]*q)/kg; totFatXl=(xv('AP10')*0.2+mk[2]*q)/kg if isinstance(xv('AP10'),(int,float)) else None
    rows=[('Общий суточный объём, мл',xv('I11'),e['perDay'],m['perDay'],n['perDay']),
      ('Энтерально, мл',xv('AP6'),c['ent'],m['ent'],n['cells'].get('AP6')),
      ('Аминовен, мл',xv('AW26'),e['aa'],m['aa'],n['ml']['aa']),('Смофлипид, мл',xv('AP10'),e['fat'],m['fat'],n['ml']['fat']),
      ('Ca глюконат, мл',xv('AW27'),e['ca'],m['ca'],n['ml']['ca']),('NaCl, мл',xv('AW28'),e['na'],m['na'],n['ml']['na']),
      ('KCl, мл',xv('AW29'),e['k'],m['k'],n['ml']['k']),('MgSO₄, мл',xv('AW30'),e['mg'],m['mg'],n['ml']['mg']),
      ('Глюкоза 10%, мл',xv('AW24'),e['g10'],m['g10'],n['ml']['g10']),('Вода, мл',xv('AW25'),e['water'],m['water'],n['ml']['w']),
      ('Основной раствор, мл',xv('BJ25'),e['main'],m['main'],n['mainMl']),('Скорость основного, мл/ч',xv('AZ24'),e['rateMain'],m['rateMain'],n['rateMain']),
      ('Скорость жиров, г/кг/ч',xv('T_AK56'),e['fatGKgH'],m['fatGKgH'],n['rateFat']*0.2/kg),
      ('СУГ средняя, мг/кг/мин',xv('BD33'),e['gir'],m['girActual'],n['gir']),('СУГ пиковая, мг/кг/мин','нет в Excel','—',m['girActual'],n['peakUpper']),
      ('K, Na, Ca, Mg, Cl всего (K, Na, Cl — ммоль; Ca, Mg — мг)',  '%s/%s/%s/%s/%s'%tuple(f(xv(k)) for k in('AZ13','BB13','BD13','BF13','BJ13')),'%s/%s/%s/%s/%s'%tuple(f(e[k]) for k in('Ktot','Natot','Catot','Mgtot','Cltot')),
        '%s/%s/%s/%s/%s'%(f(m['mmolK']),f(m['mmolNa']),f(m['ca']*9.3),f(m['mmolMg']*24.305),f(m['clMmol'])),'%s/%s/%s/%s/%s'%tuple(f(n['cells'].get(k)) for k in('AZ13','BB13','BD13','BF13','BJ13'))),
      ('Калорийность всего, ккал',xv('AR13'),e['kcal'],m['kcalTotal'],n['cells'].get('AR13')),
      ('Осмолярность ОР, мОсм/л',xv('BD35'),e['osm_naive'],m['osm'],n['osm'])]
    blk=n.get('blocks') or []
    out.append('### %s — %s\n\nNeoPN: %s\n\n| Показатель | Excel | Эмуляция Excel | Ручной (схема) | NeoPN |\n|---|---|---|---|---|\n'%(i,c['note'],('БЛОК: '+'; '.join(blk)) if blk else 'расчёт допущен')+'\n'.join('| %s | %s | %s | %s | %s |'%(r[0],f(r[1]),f(r[2]),f(r[3]),f(r[4])) for r in rows)+
      '\n\nЖир суммарно (в/в + молоко), г/кг/сут: схема/NeoPN %.2f; Excel %s.\n'%(totFatNeo, f(totFatXl)))
open(d+'/cases_tables.md','w').write('\n'.join(out))
print(open(d+'/cases_tables.md').read()[:3500])
