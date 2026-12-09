# Расчёт эталонов в ОРИГИНАЛЬНОМ Excel отделения (LibreOffice, пересчёт формул). Ядро NeoPN Pro не используется.
import openpyxl, subprocess, json, os, sys
SRC='/mnt/user-data/outputs/Расчёт ПП ОИТН шаблон.xlsx'
XL_MILK={'Nutrilon Пре 0':'Nutrilon Пре. 0'}
def put(ws,k,v):
    c=ws[k]
    if type(c).__name__=='MergedCell':
        for r in ws.merged_cells.ranges:
            if k in r: ws.cell(r.min_row,r.min_col).value=v; return
    c.value=v
OUT=['I11','AP6','AP7','AP8','AP9','AP10','AP11','AP12','AP13','AP15','AR13','AT13','AV13','AX13','AZ13','BB13','BD13','BF13','BH13','BJ13',
 'AS24','AW24','AW25','AW26','AW27','AW28','AW29','AW30','AZ24','BJ24','BJ25','BJ26','BD33','BD35','AQ37','AW37','AZ37','AG28','BJ27','AG18','AI18']
def run(c):
    wb=openpyxl.load_workbook(SRC); ws=wb['TABLES']; w=c['weightG']
    for k in ('P4','P9','P10','P11'): put(ws,k,w)
    put(ws,'P43',c['total']); put(ws,'AM9',c.get('ga',30)); put(ws,'AM10',c.get('bw',w)); put(ws,'P14',c['ent'])
    if c['milk']: put(ws,'I22',XL_MILK.get(c['milk'],c['milk'])); put(ws,'I23','3 часа'); put(ws,'I26','Начать с:')
    put(ws,'P69',c['aa']); put(ws,'P70',c['fat']); put(ws,'P60',c['gir'])
    put(ws,'P72',c['k']); put(ws,'P73',c['na']); put(ws,'P75',round(c['ca']*9.3,3)); put(ws,'P77',round(c['mg']*24.305,3))
    put(ws,'P56',c['fatH']); put(ws,'H52','периферическая линия')
    if os.environ.get('MROUND'): put(ws,'E81','Округлить значения компонентов ОР')   # режим округления доз Excel — проверяется отдельно
    p=f"/tmp/acc/in_{c['id']}{'_mr' if os.environ.get('MROUND') else ''}.xlsx"; wb.save(p)
    subprocess.run(['soffice','--headless','--calc','--convert-to','xlsx:Calc MS Excel 2007 XML','--outdir','/tmp/acc/out',p],check=True,capture_output=True)
    o=openpyxl.load_workbook(f"/tmp/acc/out/in_{c['id']}{'_mr' if os.environ.get('MROUND') else ''}.xlsx",data_only=True); pr=o['PRINT']; tb=o['TABLES']
    r={k:pr[k].value for k in OUT}
    r.update({'T_AK50':tb['AK50'].value,'T_AK57':tb['AK57'].value,'T_AK45':tb['AK45'].value,'T_AK60':tb['AK60'].value,'T_AK59':tb['AK59'].value,'T_AK55':tb['AK55'].value,'T_AK56':tb['AK56'].value})
    for k,v in list(r.items()):
        if hasattr(v,'isoformat'): r[k]=str(v)
    return r
cases=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'cases.json')))
res={c['id']:run(c) for c in cases}
json.dump(res,open(os.path.join(os.path.dirname(os.path.abspath(__file__)),('expected_excel_mround.json' if os.environ.get('MROUND') else 'expected_excel.json')),'w'),ensure_ascii=False,indent=1)
print('Excel: посчитано',len(res))
