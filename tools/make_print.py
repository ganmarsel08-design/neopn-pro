# Генерирует print-grid.js — лист назначений один в один из листа PRINT Excel отделения (ширины, слияния, границы, шрифты, заливки).
# Формульные ячейки шаблона остаются пустыми с data-c="<координата>": значения подставляет print-fill.js.
# python3 -I tools/make_print.py "<путь к шаблону.xlsx>"
import sys, datetime, html, json
import openpyxl
from openpyxl.utils import get_column_letter as L
wb = openpyxl.load_workbook(sys.argv[1]); ws = wb['PRINT']
R, C = 38, 64                                  # A1:BL38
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
def val(c):
    v = c.value
    if isinstance(v, datetime.time): return f'{v.hour}:{v.minute:02d}'
    return '' if v is None else str(v)
def isf(c): return isinstance(c.value, str) and c.value.startswith('=')
out = [f'<table class="xp" style="width:{sum(px(w.get(i, dflt)) for i in range(1, C + 1))}px"><colgroup>' + ''.join(f'<col style="width:{px(w.get(i, dflt))}px">' for i in range(1, C + 1)) + '</colgroup>']
for r in range(1, R + 1):
    h = ws.row_dimensions[r].height or ws.sheet_format.defaultRowHeight or 15
    out.append(f'<tr style="height:{round(h*1.333)}px">')
    for c in range(1, C + 1):
        sp = merged.get((r, c), (1, 1))
        if sp is None: continue
        cell = ws.cell(r, c)
        # границы слитой области берём с крайних ячеек
        last = ws.cell(r + sp[0] - 1, c + sp[1] - 1)
        st = side(cell, 'left') + side(cell, 'top') + side(last, 'right') + side(last, 'bottom')
        f = cell.font; sz = f.sz or 10
        st += f'font-size:{round(sz*1.2,1)}px;'
        if f.b: st += 'font-weight:700;'
        if f.i: st += 'font-style:italic;'
        if cell.fill and cell.fill.fill_type == 'solid' and cell.fill.fgColor and cell.fill.fgColor.type == 'rgb' and cell.fill.fgColor.rgb not in ('00000000', 'FFFFFFFF'):
            st += f'background:#{cell.fill.fgColor.rgb[-6:]};'
        ha, va = cell.alignment.horizontal, cell.alignment.vertical
        st += 'text-align:' + {'center': 'center', 'right': 'right', 'centerContinuous': 'center'}.get(ha, 'left') + ';'
        st += 'vertical-align:' + {'top': 'top', 'bottom': 'bottom'}.get(va, 'middle') + ';'
        if cell.alignment.wrap_text: st += 'white-space:normal;'
        elif cell.alignment.textRotation != 90: st += 'overflow:visible;'
        rot = cell.alignment.textRotation
        a = ''
        if sp != (1, 1): a = (f' rowspan="{sp[0]}"' if sp[0] > 1 else '') + (f' colspan="{sp[1]}"' if sp[1] > 1 else '')
        coord = f'{L(c)}{r}'
        cls = ''
        if cell.border.diagonalUp or cell.border.diagonalDown:
            d = cell.border.diagonal
            if d and d.style: cls = ' class="dg"'
        if isf(cell):
            if rot == 90: cls = ' class="rot"'
            out.append(f'<td{a}{cls} data-c="{coord}" style="{st}"></td>')
        else:
            t = html.escape(val(cell))
            if rot == 90 and t: t = f'<span class="rv">{t}</span>'; cls = ' class="rot"'
            out.append(f'<td{a}{cls} style="{st}">{t}</td>')
    out.append('</tr>')
out.append('</table>')
open('print-grid.js', 'w', encoding='utf-8').write("'use strict';\n// Сгенерировано tools/make_print.py из листа PRINT шаблона Excel отделения. Не править вручную.\nconst PRINT_GRID_HTML = " + json.dumps(''.join(out), ensure_ascii=False) + ";\nif (typeof module !== 'undefined') module.exports = { PRINT_GRID_HTML };\n")
print('ok', len(''.join(out)))
