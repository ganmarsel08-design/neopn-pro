#!/usr/bin/env python3
"""Собирает docs/acceptance-table.xlsx из CSV, созданных tools/make_final_docs.js. Запуск: python3 -I tools/make_acceptance_xlsx.py"""
import csv, os, json
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
docs = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'docs')
rd = lambda n: list(csv.reader(open(os.path.join(docs, n), encoding='utf-8-sig'), delimiter=';'))
wb = Workbook()
thin = Side(style='thin', color='BBBBBB'); brd = Border(left=thin, right=thin, top=thin, bottom=thin)
HF = PatternFill('solid', fgColor='1F4E79'); fill = {'P1': 'F8CBAD', 'P2': 'FFE699', 'P3': 'E2EFDA'}
def sheet(ws, rows, widths, num_cols=(), prio_col=None, fill_cols=()):
    for r in rows: ws.append(r)
    for c in ws[1]: c.font = Font(bold=True, color='FFFFFF'); c.fill = HF; c.alignment = Alignment(wrap_text=True, vertical='center'); c.border = brd
    for i, w in enumerate(widths, 1): ws.column_dimensions[chr(64 + i) if i < 27 else 'A'].width = w
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.alignment = Alignment(wrap_text=True, vertical='top'); c.border = brd
    if prio_col:
        for row in ws.iter_rows(min_row=2, min_col=prio_col, max_col=prio_col):
            for c in row:
                if c.value in fill: c.fill = PatternFill('solid', fgColor=fill[c.value]); c.font = Font(bold=True)
    for col in fill_cols:
        for row in ws.iter_rows(min_row=2, min_col=col, max_col=col):
            for c in row: c.fill = PatternFill('solid', fgColor='FFFFE0')
    ws.freeze_panes = 'A2'; ws.auto_filter.ref = ws.dimensions
sm = json.load(open(os.path.join(docs, 'acceptance-summary.json'), encoding='utf-8'))
# 1. Инструкция
ws = wb.active; ws.title = 'Как заполнять'
for line in ['Таблица медицинской и фармацевтической приёмки лекарственного модуля NeoPN Pro (исследовательская версия, clinicalReady: false)',
  '', 'Лист «Приёмка» — все вопросы: сортировать и фильтровать по приоритету, группе, препарату, ответственному.',
  'Приоритеты: P1 — без решения расчёт невозможен или есть риск для пациента; P2 — решение меняет дозу или схему; P3 — проверка исправленного и сроки пересмотра.',
  'Группы: «Неподтверждённая инструкция» — закрывается фотографиями (лист «Фото»); «Открытый медицинский вопрос» — решает врач; «Исправлено» — только подтвердить.',
  'Жёлтые колонки заполняет отделение: решение врача, решение фармацевта, дата и подпись. В колонках решений допустимо: Принять / Изменить (с пояснением) / Отклонить.',
  'Лист «31 препарат» — подтвердить, какие из дополнительных препаратов используются в отделении. Лист «Фото» — что сфотографировать.',
  'Бюджет жидкости в расчётах — доступный остаток суточного объёма после учёта других назначенных инфузий (ПП, инотропы, антибиотики и др.), а не общий суточный объём.',
  '', 'Итого записей: %d; P1: %d, P2: %d, P3: %d.' % (sm['total'], sm['p']['P1'], sm['p']['P2'], sm['p']['P3'])]: ws.append([line])
ws.column_dimensions['A'].width = 140
for r in ws.iter_rows():
    for c in r: c.alignment = Alignment(wrap_text=True, vertical='top')
ws['A1'].font = Font(bold=True, size=13)
# 2. Приёмка
ws = wb.create_sheet('Приёмка'); rows = rd('acceptance-table.csv')
sheet(ws, rows, [5, 9, 24, 30, 24, 22, 7, 70, 34, 32, 26, 26, 16], prio_col=2, fill_cols=(11, 12, 13))
dv = DataValidation(type='list', formula1='"Принять,Изменить,Отклонить,Нужны данные"', allow_blank=True); ws.add_data_validation(dv); dv.add('K2:L%d' % ws.max_row)
# 3. Сводка
ws = wb.create_sheet('Сводка')
ws.append(['Приоритет', 'Группа', 'Записей', 'Решено врачом (Принять/Изменить)', 'Осталось'])
for p in ['P1', 'P2', 'P3']:
    for g in ['Неподтверждённая инструкция (нужны фото)', 'Открытый медицинский вопрос', 'Исправлено (проверить при приёмке)']:
        r = ws.max_row + 1
        ws.append([p, g, '=COUNTIFS(Приёмка!B:B,A%d,Приёмка!C:C,B%d)' % (r, r), '=COUNTIFS(Приёмка!B:B,A%d,Приёмка!C:C,B%d,Приёмка!K:K,"Принять")+COUNTIFS(Приёмка!B:B,A%d,Приёмка!C:C,B%d,Приёмка!K:K,"Изменить")' % (r, r, r, r), '=C%d-D%d' % (r, r)])
ws.append(['Всего', '', '=SUM(C2:C10)', '=SUM(D2:D10)', '=SUM(E2:E10)'])
for c in ws[1]: c.font = Font(bold=True, color='FFFFFF'); c.fill = HF
for c in ws[ws.max_row]: c.font = Font(bold=True)
for col, w in zip('ABCDE', [11, 46, 10, 34, 12]): ws.column_dimensions[col].width = w
# 4. 31 препарат, 5. Фото
ws = wb.create_sheet('31 препарат'); sheet(ws, [[c for c in r] for r in rd('additional-drugs-31-confirmation.csv')], [5, 28, 24, 22, 16, 18, 20, 18, 14, 18, 16, 16, 34], fill_cols=(5, 6, 7, 8, 9, 10, 11, 12, 13))
ws = wb.create_sheet('Фото'); sheet(ws, rd('photo-checklist.csv'), [9, 30, 26, 28, 70, 24, 14], prio_col=1, fill_cols=(7,))
wb.save(os.path.join(docs, 'acceptance-table.xlsx')); print('docs/acceptance-table.xlsx', ws.max_row)
