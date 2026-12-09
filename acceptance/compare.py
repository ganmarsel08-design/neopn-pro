import json, os
d=os.path.dirname(os.path.abspath(__file__))
X=json.load(open(d+'/expected_excel.json')); M=json.load(open(d+'/expected_manual.json')); N=json.load(open(d+'/actual_neopn.json')); C={c['id']:c for c in json.load(open(d+'/cases.json'))}
def num(v):
    try: return float(str(v).replace(',','.'))
    except: return None
def metrics(i):
    x,m,n=X[i],M[i],N[i]; cl=n.get('cells',{}); c=C[i]
    g=lambda k:num(cl.get(k)) if cl.get(k) is not None else 0.0
    xv=lambda k:(x.get(k) if isinstance(x.get(k),(int,float)) else (0.0 if x.get(k) is None else x.get(k)))
    kg=m['kg']
    rows=[
     ('Общий суточный объём, мл',          xv('I11'), m['perDay'], n['perDay']),
     ('Энтерально, мл',                    xv('AP6'), m['ent'], g('AP6')),
     ('Аминовен, мл',                      xv('AW26'), m['aa'], n['ml']['aa']),
     ('Смофлипид, мл',                     xv('AP10'), m['fat'], n['ml']['fat']),
     ('Ca глюконат, мл',                   xv('AW27'), m['ca'], n['ml']['ca']),
     ('NaCl, мл',                          xv('AW28'), m['na'], n['ml']['na']),
     ('KCl, мл',                           xv('AW29'), m['k'], n['ml']['k']),
     ('MgSO₄, мл',                         xv('AW30'), m['mg'], n['ml']['mg']),
     ('Глюкоза 10%, мл',                   xv('AW24'), m['g10'], n['ml']['g10']),
     ('Вода, мл',                          xv('AW25'), m['water'], n['ml']['w']),
     ('Основной раствор, мл',              xv('BJ25'), m['main'], n['mainMl']),
     ('Скорость основного, мл/ч',          xv('AZ24'), m['rateMain'], n['rateMain']),
     ('Скорость жиров, г/кг/ч',            xv('T_AK56'), m['fatGKgH'], n['rateFat']*0.2/kg),
     ('СУГ средняя, мг/кг/мин',            xv('BD33'), m['girActual'], n['gir']),
     ('СУГ пиковая, мг/кг/мин',            xv('BD33'), m['girActual'], n['peakUpper']),
     ('K всего, ммоль',                    xv('AZ13'), m['mmolK'], g('AZ13')),
     ('Na всего, ммоль',                   xv('BB13'), m['mmolNa'], g('BB13')),
     ('Ca всего, мг',                      xv('BD13'), m['ca']*9.3, g('BD13')),
     ('Mg всего, мг',                      xv('BF13'), m['mmolMg']*24.305, g('BF13')),
     ('Cl всего, ммоль',                   xv('BJ13'), m['clMmol'], g('BJ13')),
     ('Калорийность всего, ккал',          xv('AR13'), m['kcalTotal'], g('AR13')),
     ('Белок всего, г',                    xv('AT13'), m['protTotal'], g('AT13')),
     ('Осмолярность ОР, мОсм/л',           xv('BD35'), m['osm'], n['osm']),
     ('Лист: «Получено» мл (AP13)',        xv('AP13'), m['perDay'], g('AP13')),
     ('Лист: Скорость ОР AZ24',            xv('AZ24'), m['rateMain'], g('AZ24')),
     ('Лист: Объём ОР BJ25',               xv('BJ25'), m['main'], g('BJ25')),
     ('Лист: СУГ BD33',                    xv('BD33'), m['girActual'], g('BD33')),
     ('Лист: осмолярность BD35',           xv('BD35'), m['osm'], g('BD35')),
    ]
    return rows
ok=lambda a,b,t=0.005: isinstance(a,(int,float)) and isinstance(b,(int,float)) and abs(a-b)<=0.02+t*max(abs(a),abs(b))
if __name__=='__main__':
    for i in X:
        print('==',i,C[i]['note'], '| NeoPN:', N[i].get('error') or 'ok', N[i].get('blocks'))
        for lab,x,m,n in metrics(i):
            f=lambda v:('%.3f'%v) if isinstance(v,(int,float)) else str(v)
            t=0.05 if lab.startswith('Лист') or 'всего' in lab else 0.005   # печатные значения округлены с допуском rules.print.relTol=5%
            flag=('' if ok(x,m,t) else 'X≠M ')+('' if ok(m,n,t) else 'M≠N ')+('' if ok(x,n,t) else 'X≠N')
            if flag: print('  %-30s Excel %-9s Ручной %-9s NeoPN %-9s %s'%(lab,f(x),f(m),f(n),flag))
