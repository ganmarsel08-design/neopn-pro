# Автопроверка для CI: ручной расчёт по схеме (manual.py) против NeoPN на 10 эталонах E01–E10. Excel здесь не участвует (сравнение с ним — в REPORT.md).
import json, os, sys
import compare
fails=0
for i in compare.X:
    for lab,x,m,n in compare.metrics(i):
        if lab.startswith('Лист') or 'пиковая' in lab: continue
        t=0.05 if 'всего' in lab else 0.005
        if not compare.ok(m,n,t): fails+=1; print('РАСХОЖДЕНИЕ',i,lab,'ручной',m,'NeoPN',n)
blk={i:bool(compare.N[i].get('blocks')) for i in compare.N}
# Ожидаемая блокировка — из ручного расчёта: цель СУГ недостижима на глюкозе 10% или скорость жиров > 0,15 г/кг/ч.
# После D1 (жир молока вычитается) E10 больше не превышает 0,15 г/кг/ч, поэтому список не задаётся вручную.
exp={i:(not compare.M[i]['reachable']) or compare.M[i]['fatGKgH']>0.15+1e-9 for i in compare.N}
for i in blk:
    if exp[i] and not blk[i]: fails+=1; print('РАСХОЖДЕНИЕ',i,'блокировка ожидалась')
    if blk[i] and not exp[i]: fails+=1; print('РАСХОЖДЕНИЕ',i,'неожиданная блокировка',compare.N[i]['blocks'])
print('Ожидаемые блокировки:',', '.join(i for i in exp if exp[i]) or 'нет')
print('Итого расхождений:',fails); sys.exit(1 if fails else 0)
