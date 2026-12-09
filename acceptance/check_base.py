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
for i,exp in {'E03':True,'E10':True}.items():
    if blk[i]!=exp: fails+=1; print('РАСХОЖДЕНИЕ',i,'блокировка ожидалась')
for i in blk:
    if i not in('E03','E10') and blk[i]: fails+=1; print('РАСХОЖДЕНИЕ',i,'неожиданная блокировка',compare.N[i]['blocks'])
print('Итого расхождений:',fails); sys.exit(1 if fails else 0)
