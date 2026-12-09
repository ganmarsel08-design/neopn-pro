# Генерирует monitor-grid.js — бланк «Мониторинг» один в один из Excel отделения (колонки, границы, диагонали, повороты текста).
# python3 -I tools/make_monitor.py "<путь к шаблону.xlsx>"
import sys, datetime, html
import openpyxl
from openpyxl.utils import get_column_letter as L
wb = openpyxl.load_workbook(sys.argv[1]); ws = wb['Мониторинг']
R, C = 36, 34                                 # строки 1–36, колонки A–AH
dflt = ws.sheet_format.defaultColWidth or 9.14
w = {}
for k, d in ws.column_dimensions.items():
    for i in range(d.min, d.max + 1): w[i] = d.width
px = lambda ch: round(ch * 7 + 5)
merged = {}
for m in ws.merged_cells.ranges:
    merged[(m.min_row, m.min_col)] = (m.max_row - m.min_row + 1, m.max_col - m.min_col + 1)
    for r in range(m.min_row, m.max_row + 1):
        for c in range(m.min_col, m.max_col + 1):
            if (r, c) != (m.min_row, m.min_col): merged[(r, c)] = None
bw = {'thin': 1, 'hair': 1, 'medium': 2, 'thick': 3, 'double': 3, 'dotted': 1, 'dashed': 1}
def side(c, s):
    b = getattr(c.border, s); return f'border-{s}:{bw[b.style]}px solid #000;' if b and b.style in bw else ''
def label(r):
    b = val(ws.cell(r, 2)); tail = [val(ws.cell(r, k)) for k in (3, 6) if val(ws.cell(r, k)) and not (r == 24)]
    return (b + ' ' + ' '.join(tail)).strip()
def val(c):
    v = c.value
    if isinstance(v, datetime.time): return f'{v.hour}:{v.minute:02d}'
    return '' if v is None else str(v)
out = [f'<table class="xm" style="width:{sum(px(w.get(i, dflt)) for i in range(1, C + 1))}px"><colgroup>' + ''.join(f'<col style="width:{px(w.get(i, dflt))}px">' for i in range(1, C + 1)) + '</colgroup>']
for r in range(1, R + 1):
    h = ws.row_dimensions[r].height or 15
    out.append(f'<tr style="height:{round(h*1.333)}px">')
    for c in range(1, C + 1):
        sp = merged.get((r, c), (1, 1))
        if sp is None: continue
        if 3 <= c <= 7: continue   # C–G вошли в подпись из B
        if c == 2: sp = (1, 6)
        cell = ws.cell(r, c); st = ''.join(side(cell, s) for s in ('left', 'right', 'top', 'bottom'))
        f = cell.font; sz = f.sz or 9
        st += f'font-size:{round(sz*1.2,1)}px;'
        if f.b: st += 'font-weight:700;'
        rot = cell.alignment.textRotation
        ha = cell.alignment.horizontal
        if ha == 'center' or rot == 90: st += 'text-align:center;'
        cls = ''
        if cell.border.diagonalUp or cell.border.diagonalDown:
            d = cell.border.diagonal
            if d and d.style: cls = ' class="dg"'
        a = ''
        if c == 2 and r >= 2: st = st.replace('border-right:1px solid #000;','') + 'border-right:1px solid #000;white-space:nowrap;overflow:visible;'
        if sp != (1, 1): a = (f' rowspan="{sp[0]}"' if sp[0] > 1 else '') + (f' colspan="{sp[1]}"' if sp[1] > 1 else '')
        t = html.escape((val(ws.cell(1, 4)) if r == 1 else label(r)) if c == 2 else val(cell))
        if rot == 90 and t: t = f'<span class="rv">{t}</span>'; cls = (cls + ' rot') if not cls else ' class="dg rot"'; cls = ' class="rot"' if cls.strip() == 'rot' else cls
        out.append(f'<td{a}{cls} style="{st}">{t}</td>')
    out.append('</tr>')
out.append('</table>')
open('monitor-grid.js', 'w', encoding='utf-8').write("'use strict';\n// Сгенерировано tools/make_monitor.py из шаблона Excel отделения. Не править вручную.\nconst MON_GRID_HTML = " + __import__('json').dumps(''.join(out), ensure_ascii=False) + ";\nif (typeof module !== 'undefined') module.exports = { MON_GRID_HTML };\n")
print('ok', len(''.join(out)))
