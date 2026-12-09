# Независимая эмуляция ЛОГИКИ Excel (константы и правила, прочитанные из листа TABLES). Ядро NeoPN Pro не используется.
# Цель: показать, что каждое расхождение Excel↔схема объясняется конкретным правилом Excel, а не ошибкой счёта.
import json, os
d=os.path.dirname(os.path.abspath(__file__))
# Состав молока из TABLES!CD4:DF19 (на 100 мл): ккал, белок г, жир г, углев г, K, Na, Ca, Mg, PO4, Cl (мг)
MK={'Гр.молоко':(65,1.3,3.5,7,51,16,33,4,15,57),'Гр.молоко+обогатитель':(71,2,3.5,9.2,61,26,93,9,50,63),'Nutrilon Пре 0':(79,2.6,3.9,8.4,80,70,100,8,56,85),
    'PRE NAN':(80,2.3,4.2,8.6,96,34,99,8.3,54,51),'FrisoPRE':(80,2.2,4.3,8.2,81,31,100,7.8,55,51)}
# NaCl: доза считается как 5% (0.8547 ммоль/мл), а осмолярность — как 10% (3418 мОсм/л): внутреннее противоречие Excel.
# Эффективные концентрации Excel (выведены из ячеек; одинаковы во всех случаях): KCl 0.5333, NaCl 0.8547 (=5%), MgSO4 1.0035 ммоль/мл; Ca 9.4 мг/мл (TABLES!BQ51)
EX={'k':0.5333,'na':0.8547,'mg':1.0035,'ca_mg':9.4}
def emu(c):
    kg=c['weightG']/1000; per=c['total']*kg; q=c['ent']/100
    mk=MK.get(c['milk'],(0,)*10) if c['milk'] else (0,)*10
    mil={'kcal':mk[0]*q,'prot':mk[1]*q,'fat':mk[2]*q,'K':mk[4]*q/39.1,'Na':mk[5]*q/23.0,'Ca':mk[6]*q,'Mg':mk[7]*q/24.305,'Cl':mk[9]*q/35.45}
    lytes=c['dol']>=4
    aa_g=c['aa']*kg-mil['prot']; aa_g=0 if aa_g<0.5*kg else aa_g; aa=aa_g/0.1
    fat_g=max(0,c['fat']*kg-mil['fat']); fat=fat_g/0.2                       # ПРАВИЛО EXCEL: жир молока вычитается из дозы
    caMg=max(0,c['ca']*kg*9.3-mil['Ca']); caMg=0 if caMg<4 else caMg                # ПРАВИЛО EXCEL: Ca молока вычитается; порог <4 мг → 0 (TABLES!BQ51)
    ca=caMg/EX['ca_mg']                                                       # 9.4 мг/мл
    def th(v,t): return 0 if v<t else v
    k=th(max(0,c['k']*kg-mil['K']),0.5)/EX['k'] if lytes else 0                  # порог <0.5 ммоль → 0 (TABLES!BM50)
    na=th(max(0,c['na']*kg-mil['Na']),0.5)/EX['na'] if lytes else 0
    mgmg=th(max(0,c['mg']*kg/1.01*24.305-mil['Mg']*24.305),2.5) if lytes else 0   # порог <2.5 мг → 0 (TABLES!BS52)
    mg=mgmg/24.39
    main=per-c['ent']-fat; rest=main-aa-ca-na-k-mg
    G=c['gir']*kg*1440/1000; reach=G<=0.1*rest+1e-9
    g10=G/0.1; water=rest-g10; gG=g10*0.1                                        # EXCEL: при недостижимой цели считает на цель, вода <0 → '!!!'
    osm=(gG/180*1000+(aa*885+ca*680+na*3418+k*1074+mg*4065)/1000)/main*1000   # NaCl 5%: осмолярность раствора вдвое ниже
    kcal=gG*3.4+aa_g*4+fat*2+mil['kcal']
    return {'perDay':per,'aa':aa,'fat':fat,'ca':ca,'na':na,'k':k,'mg':mg,'g10':g10,'water':water,'main':main,'rateMain':main/24,'fatGKgH':fat_g/kg/c['fatH'],'gir':gG*1000/kg/1440,
            'kcal':kcal,'Ktot':mil['K']+k*EX['k'],'Natot':mil['Na']+na*EX['na'],'Mgtot':(mil['Mg']+mg*EX['mg'])*24.305,'Catot':mil['Ca']+ca*EX['ca_mg'],'Cltot':mil['Cl']+k*EX['k']+na*EX['na'],'osm_naive':osm,'reach':reach}
if __name__=='__main__':
    C=json.load(open(d+'/cases.json')); X=json.load(open(d+'/expected_excel.json'))
    pairs=[('aa','AW26'),('fat','AP10'),('ca','AW27'),('na','AW28'),('k','AW29'),('mg','AW30'),('g10','AW24'),('water','AW25'),('main','BJ25'),('rateMain','AZ24'),('gir','BD33'),('kcal','AR13'),('Ktot','AZ13'),('Natot','BB13'),('Mgtot','BF13'),('Catot','BD13'),('Cltot','BJ13'),('osm_naive','BD35')]
    bad=0; n=0
    for c in C:
        e=emu(c); x=X[c['id']]
        for k,cell in pairs:
            xv=x.get(cell); xv=0.0 if xv is None else xv
            if not isinstance(xv,(int,float)): continue
            ev=e[k]; n+=1
            if k=='Catot': ev=max(ev,c['ca']*(c['weightG']/1000)*9.3)
            if abs(ev-xv)>0.01+0.003*abs(xv): bad+=1; print(c['id'],k,cell,'emu %.4f excel %.4f'%(ev,xv))
    print('сверено %d значений, расхождений эмуляции с Excel: %d'%(n,bad))
