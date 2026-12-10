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
  '', 'Лист «Приёмка» — все вопросы: сортировать и фильтровать по приоритету, группе, препарату, ответственному, статусу.',
  'Приоритеты P1–P3 ПРЕДВАРИТЕЛЬНЫЕ: назначены разработчиком и остаются таковыми до согласования с врачом. P1 — без решения расчёт невозможен или есть риск для пациента; P2 — решение меняет дозу или схему; P3 — проверка исправленного и сроки пересмотра.',
  'Группы: «Неподтверждённая инструкция» — закрывается фотографиями (лист «Фото»); «Открытый медицинский вопрос» — решает врач; «Исправлено» — врач подтверждает исправление.',
  'Жёлтые колонки заполняет отделение. Решение врача и решение фармацевта — отдельные блоки: решение (Принять / Изменить / Отклонить / Нужны данные), ФИО, дата, подпись. «Изменить» — пояснение в колонке «основание закрытия записи».',
  'Колонка «требуемые согласования» задаёт, кто обязан согласовать запись: «Врач» или «Врач и фармацевт». Статус считается формулой и не заполняется вручную.',
  'Статус «Закрыто» ставится только когда для всех требуемых ролей есть решение «Принять» или «Изменить», ФИО, дата и подпись, и заполнено основание закрытия. Решение «Отклонить» — статус «Отклонено»; «Нужны данные» — «Нужны данные»; неполные согласования — «В работе»; пусто — «Открыто».',
  'Дата согласования заполняется формулой (позднейшая из дат решений) только у закрытых записей.',
  'Лист «31 препарат» — подтвердить, какие из дополнительных препаратов используются в отделении. Лист «Фото» — что сфотографировать.',
  'Остаток жидкости в расчётах — суточный объём за вычетом других назначенных инфузий, а не общий суточный объём. Сумма инотропных инфузий при заблокированной позиции неполная и для остатка жидкости не используется.',
  'Колонка «Этап согласования» (Y) показывает: «Ожидает решения врача», «Ожидает решения фармацевта», «Ожидает основания закрытия» или «Окончательно согласовано» — по тем же правилам, что и статус. Колонки W и X — справочные: W — технически исправлено в коде или реестре (пакет v1.2 и ранее); X — документально подтверждено предварительно (заключение ChatGPT по оригиналам). Документальное подтверждение и техническое исправление НЕ означают клинического допуска и запись не закрывают.',
  '', 'Итого записей: %d; предварительно P1: %d, P2: %d, P3: %d.' % (sm['total'], sm['p']['P1'], sm['p']['P2'], sm['p']['P3'])]: ws.append([line])
ws.column_dimensions['A'].width = 140
for r in ws.iter_rows():
    for c in r: c.alignment = Alignment(wrap_text=True, vertical='top')
ws['A1'].font = Font(bold=True, size=13)
# 2. Приёмка: A№ B приоритет C группа D тип E препарат F этап G id H суть I фото J ответственный K требуемые
# L решение врача M ФИО N дата O подпись | P решение фармацевта Q ФИО R дата S подпись | T основание | U статус | V дата согласования
ws = wb.create_sheet('Приёмка'); rows = rd('acceptance-table.csv')
sheet(ws, rows, [5, 14, 24, 30, 24, 22, 7, 70, 34, 32, 16, 14, 22, 13, 16, 14, 22, 13, 16, 34, 22, 14, 14, 44], prio_col=2, fill_cols=(12, 13, 14, 15, 16, 17, 18, 19, 20))
for r in range(2, ws.max_row + 1):
    doc = 'AND(OR(L{r}="Принять",L{r}="Изменить"),TRIM(M{r})<>"",N{r}<>"",TRIM(O{r})<>"")'.format(r=r)
    ph = 'AND(OR(P{r}="Принять",P{r}="Изменить"),TRIM(Q{r})<>"",R{r}<>"",TRIM(S{r})<>"")'.format(r=r)
    closed = 'AND(OR(K{r}="Фармацевт",{d}),OR(K{r}="Врач",{p}),TRIM(T{r})<>"")'.format(r=r, d=doc, p=ph)
    ws['U%d' % r] = ('=IF(OR(L{r}="Отклонить",P{r}="Отклонить"),"Отклонено",IF({c},"Закрыто",IF(OR(L{r}="Нужны данные",P{r}="Нужны данные"),"Нужны данные",'
                     'IF(COUNTA(L{r}:S{r},T{r})>0,"В работе","Открыто"))))').format(r=r, c=closed)
    ws['V%d' % r] = '=IF(U{r}="Закрыто",MAX(N{r},R{r}),"")'.format(r=r); ws['V%d' % r].number_format = 'DD.MM.YYYY'
    for c in ('N', 'R'): ws['%s%d' % (c, r)].number_format = 'DD.MM.YYYY'
    ws['Y%d' % r] = ('=IF(U{r}="Закрыто","Окончательно согласовано",IF(U{r}="Отклонено","Отклонено",IF(U{r}="Нужны данные","Нужны данные",IF(NOT({d}),"Ожидает решения врача",IF(AND(K{r}="Врач и фармацевт",NOT({p})),"Ожидает решения фармацевта","Ожидает основания закрытия")))))').format(r=r, d=doc, p=ph)
    for c in ('U', 'V', 'Y'): ws['%s%d' % (c, r)].alignment = Alignment(wrap_text=True, vertical='top'); ws['%s%d' % (c, r)].border = brd
dv = DataValidation(type='list', formula1='"Принять,Изменить,Отклонить,Нужны данные"', allow_blank=True); ws.add_data_validation(dv); dv.add('L2:L%d' % ws.max_row); dv.add('P2:P%d' % ws.max_row)
dd = DataValidation(type='date', operator='greaterThan', formula1='36526', allow_blank=True, showErrorMessage=True, errorTitle='Дата', error='Введите дату, например 15.12.2026'); ws.add_data_validation(dd); dd.add('N2:N%d' % ws.max_row); dd.add('R2:R%d' % ws.max_row)
for c in ws[1]: c.alignment = Alignment(wrap_text=True, vertical='center')
ws.row_dimensions[1].height = 60
ws['Y1'] = 'этап согласования (формула)'; ws['Y1'].font = Font(bold=True, color='FFFFFF'); ws['Y1'].alignment = Alignment(wrap_text=True, vertical='center'); ws.column_dimensions['Y'].width = 26
for col in ('U', 'V', 'Y'): ws[col + '1'].fill = PatternFill('solid', fgColor='375623')
ws.conditional_formatting.add('U2:U%d' % ws.max_row, FormulaRule(formula=['$U2="Закрыто"'], fill=PatternFill('solid', bgColor='C6E0B4')))
ws.conditional_formatting.add('U2:U%d' % ws.max_row, FormulaRule(formula=['$U2="Отклонено"'], fill=PatternFill('solid', bgColor='F8CBAD')))
ws.auto_filter.ref = 'A1:Y%d' % ws.max_row
# 3. Сводка
ws = wb.create_sheet('Сводка')
ws.append(['Приоритет (предварительный)', 'Группа', 'Записей', 'Закрыто', 'В работе', 'Нужны данные', 'Отклонено', 'Открыто'])
GR = ['Неподтверждённая инструкция (нужны фото)', 'Открытый медицинский вопрос', 'Исправлено (проверить при приёмке)']
for p in ['P1', 'P2', 'P3']:
    for g in GR:
        r = ws.max_row + 1; ws.append([p, g, '=COUNTIFS(Приёмка!B:B,A%d,Приёмка!C:C,B%d)' % (r, r)] + ['=COUNTIFS(Приёмка!B:B,$A%d,Приёмка!C:C,$B%d,Приёмка!U:U,"%s")' % (r, r, st) for st in ['Закрыто', 'В работе', 'Нужны данные', 'Отклонено', 'Открыто']])
n = ws.max_row; ws.append(['Всего', ''] + ['=SUM(%s2:%s%d)' % (c, c, n) for c in 'CDEFGH'])
ws.append([]); ws.append(['Закрыто — только записи, у которых получены все требуемые согласования (врач; для инструкций и допущений также фармацевт), указаны ФИО, даты, подписи и основание закрытия.'])
ws.append(['Приоритеты P1–P3 предварительные до согласования с врачом.'])
ws.append([]); ws.append(['Этапы согласования (по всем записям)', '', 'Записей'])
for lbl, fm in [('Технически исправлено (справочно)', '=COUNTIF(Приёмка!W:W,"да")'), ('Документально подтверждено, предварительно (справочно, не клинический допуск)', '=COUNTIF(Приёмка!X:X,"да*")'), ('Ожидает решения врача', '=COUNTIF(Приёмка!Y:Y,"Ожидает решения врача")'), ('Ожидает решения фармацевта', '=COUNTIF(Приёмка!Y:Y,"Ожидает решения фармацевта")'), ('Ожидает основания закрытия', '=COUNTIF(Приёмка!Y:Y,"Ожидает основания закрытия")'), ('Окончательно согласовано', '=COUNTIF(Приёмка!Y:Y,"Окончательно согласовано")')]: ws.append([lbl, '', fm])
for c in ws[1]: c.font = Font(bold=True, color='FFFFFF'); c.fill = HF; c.alignment = Alignment(wrap_text=True, vertical='center')
for c in ws[n + 1]: c.font = Font(bold=True)
for col, w in zip('ABCDEFGH', [20, 46, 10, 11, 11, 14, 12, 11]): ws.column_dimensions[col].width = w
ws.row_dimensions[1].height = 34
# 4. 31 препарат, 5. Фото
ws = wb.create_sheet('31 препарат'); sheet(ws, [[c for c in r] for r in rd('additional-drugs-31-confirmation.csv')], [5, 28, 24, 22, 16, 18, 20, 18, 14, 18, 16, 16, 34], fill_cols=(5, 6, 7, 8, 9, 10, 11, 12, 13))
ws = wb.create_sheet('Фото'); sheet(ws, rd('photo-checklist.csv'), [9, 30, 26, 28, 70, 24, 14], prio_col=1, fill_cols=(7,))
wb.save(os.path.join(docs, 'acceptance-table.xlsx')); print('docs/acceptance-table.xlsx', ws.max_row)
