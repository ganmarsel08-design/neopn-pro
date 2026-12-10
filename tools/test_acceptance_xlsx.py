#!/usr/bin/env python3
"""Проверка формул статуса в docs/acceptance-table.xlsx: заполняет копию сценариями, пересчитывает LibreOffice, сверяет статус. Запуск: python3 -I tools/test_acceptance_xlsx.py"""
import os, subprocess, shutil, datetime, tempfile
import openpyxl
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
tmp = tempfile.mkdtemp(); src = os.path.join(root, 'docs', 'acceptance-table.xlsx')
if not os.path.exists(src): src = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'acceptance-table.xlsx')   # внутри пакета ревью
wb = openpyxl.load_workbook(src); ws = wb['Приёмка']
both = [r for r in range(2, ws.max_row + 1) if ws['K%d' % r].value == 'Врач и фармацевт']
doc = [r for r in range(2, ws.max_row + 1) if ws['K%d' % r].value == 'Врач']
assert len(both) >= 6 and len(doc) >= 3
D1, D2 = datetime.date(2026, 12, 15), datetime.date(2026, 12, 18)
def put(r, **k):
    for key, v in k.items(): ws['%s%d' % (key, r)] = v
docfull = dict(L='Принять', M='Иванов И.И.', N=D1, O='подп.')
phfull = dict(P='Изменить', Q='Петров П.П.', R=D2, S='подп.')
cases = {  # строка: (поля, ожидаемый статус, ожидаемая дата)
  both[0]: (dict(**docfull), 'В работе', None),
  both[1]: (dict(**docfull, **phfull), 'В работе', None),                                  # нет основания
  both[2]: (dict(**docfull, **phfull, T='Инструкция сверена, фото приложены'), 'Закрыто', D2),
  both[3]: (dict(L='Отклонить', **{k: v for k, v in phfull.items()}, T='x'), 'Отклонено', None),
  both[4]: (dict(L='Принять', M='Иванов И.И.', N=D1, **phfull, T='x'), 'В работе', None),    # нет подписи врача
  both[5]: (dict(L='Нужны данные'), 'Нужны данные', None),
  doc[0]: (dict(**docfull, T='Принято врачом'), 'Закрыто', D1),                                 # фармацевт не требуется
  doc[1]: (dict(L='Принять', M=' ', N=D1, O='подп.', T='x'), 'В работе', None),                 # пустое ФИО
  doc[2]: (dict(**phfull, T='x'), 'В работе', None),                                            # решение только фармацевта при «Врач»
  doc[3]: ({}, 'Открыто', None),
}
for r, (k, _, _) in cases.items(): put(r, **k)
f = os.path.join(tmp, 'in.xlsx'); wb.save(f)
subprocess.run(['libreoffice', '--headless', '--convert-to', 'xlsx', '--outdir', os.path.join(tmp, 'out'), f], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
res = openpyxl.load_workbook(os.path.join(tmp, 'out', 'in.xlsx'), data_only=True)
w = res['Приёмка']; bad = 0
for r, (_, st, dt) in cases.items():
    got = w['U%d' % r].value; gd = w['V%d' % r].value
    gd = gd.date() if hasattr(gd, 'date') else gd
    ok = got == st and ((dt is None and gd in (None, '')) or gd == dt)
    print('ok  ' if ok else 'FAIL', r, w['K%d' % r].value, '->', got, gd); bad += (not ok)
sm = res['Сводка']; tot = [c.value for c in sm[sm.max_row - 3]][2:8] if False else None
rows = {sm.cell(i, 1).value: [sm.cell(i, c).value for c in range(3, 9)] for i in range(2, sm.max_row + 1) if sm.cell(i, 1).value == 'Всего'}
print('Сводка Всего:', rows)
t = rows['Всего']; closed = sum(1 for _, (_, s, _) in cases.items() if s == 'Закрыто')
assert t[0] == ws.max_row - 1 and t[1] == closed and sum(t[1:]) == t[0], t
shutil.rmtree(tmp); print('FAILED:', bad); raise SystemExit(1 if bad else 0)
