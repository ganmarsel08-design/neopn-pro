'use strict';
// Калькулятор антибиотикотерапии ОРИТН (исследовательский статус). Семь препаратов: гентамицин, амикацин, ванкомицин, меропенем,
// пиперациллин/тазобактам, амоксициллин/клавуланат, метронидазол.
// Правила:
//  • схемы протокола РК и ANMF хранятся и считаются раздельно; общий «допустимый диапазон» не строится;
//  • обязательные сведения (масса, ГВ, возраст, показание, гипотермия, ибупрофен/индометацин, функция почек) вводятся явно, умолчаний нет;
//  • границы строк источника применяются буквально; если возраст попал в две строки или ни в одну, выбор не делается — показываются варианты и причина;
//  • мл считаются только для подтверждённой концентрации (готовый раствор отделения) или подтверждённого восстановления порошка;
//  • источник и версия — у каждой схемы. Решения, спорные места источников и неподтверждённые данные — в реестре ABX_ISSUES.
// Ничего не назначает: дозу и интервал выбирает врач. Вклад в расчёт ПП не передаётся.

const { DRUGS } = require('./drugs');

const ABX_CLINICAL_READY = false;
const ABX_STATUS = 'исследовательский справочник; pending_validation (медицинская и фармацевтическая проверка не проведена)';
const ABX_CHECKED_ON = '2026-12-10'; // дата сверки с оригиналами ANMF и протоколом РК
const INDICATIONS = ['sepsis', 'nec', 'pneumonia', 'meningitis', 'uti', 'intraabd'];
const IND_RU = { sepsis: 'сепсис', nec: 'НЭК', pneumonia: 'пневмония', meningitis: 'менингит', uti: 'инфекция мочевых путей', intraabd: 'внутрибрюшная инфекция' };
const REQUIRED = ['kg', 'gaW', 'gaD', 'pnaD', 'indication', 'hypothermia', 'cox', 'renal'];

const KZ_SEPSIS = { src: 'КП МЗ РК «Бактериальный сепсис новорождённого», 2023, раздел «Лечение (стационар)»', url: 'https://diseases.medelement.com/disease/бактериальный-сепсис-новорожденного-кп-рк-2023/17719', version: '2023' };
const anmf = (name, ver, url, due) => ({ src: `ANMF ${name}, ${ver}`, url, version: ver, reviewDue: due || null });

// ── данные: stock берётся из справочника drugs.js (одна концентрация на весь проект)
const stockOf = (id) => { const c = ((DRUGS.find((d) => d.id === id) || {}).conc || [])[0]; return c && c.ok === true && c.mg ? { ok: true, mgMl: c.mg, l: c.l } : null; };

const ABX = {
  genta: {
    id: 'genta', name: 'Гентамицин', stock: stockOf('genta'),
    kz: { ...KZ_SEPSIS, floor: true, ind: ['sepsis', 'meningitis', 'nec'], dur: { sepsis: 'бактериемия 10 сут', meningitis: '14 сут', nec: 'не указана' },
      rules: [
        { ind: ['sepsis', 'meningitis'], ga: { lte: 29 }, pna: { gte: 0, lte: 7 }, d: [5, 5], h: 48, label: 'ГВ ≤29 нед, 0–7 сут' },
        { ind: ['sepsis', 'meningitis'], ga: { lte: 29 }, pna: { gte: 8, lte: 28 }, d: [4, 4], h: 36, label: 'ГВ ≤29 нед, 8–28 сут' },
        { ind: ['sepsis', 'meningitis'], ga: { lte: 29 }, pna: { gte: 28 }, d: [4, 4], h: 24, label: 'ГВ ≤29 нед, «28 суток и старше»' },
        { ind: ['sepsis', 'meningitis'], ga: { gte: 30, lte: 34 }, pna: { lt: 7 }, d: [4.5, 4.5], h: 36, label: 'ГВ 30–34 нед, <7 сут' },
        { ind: ['sepsis', 'meningitis'], ga: { gte: 30, lte: 34 }, pna: { gt: 7 }, d: [4, 4], h: 24, label: 'ГВ 30–34 нед, >7 сут' },
        { ind: ['sepsis', 'meningitis'], ga: { gte: 35 }, d: [4, 4], h: 24, label: 'ГВ ≥35 нед' },
        { ind: ['nec'], d: [2.5, 4], h: 36, label: 'НЭК: 2,5–4 мг/кг/сут, 1 раз в 36 ч', block: 'Протокол РК при НЭК: «2,5–4 мг/кг/сут, 1 раз в 36 ч» — суточная доза и интервал 36 ч противоречат друг другу (сутки ≠ 36 ч). Доза, интервал и объём не выбираются до согласования с врачом (запись A04).', refText: 'КП РК НЭК 2023, гентамицин: 2,5–4 мг/кг/сут, 1 раз в 36 ч — дословно, расчёт не выполняется' },
      ],
      tdm: () => ['РК: нет числовых целей; указано определять концентрацию «при наличии возможности».'],
      warn: () => ['РК: время инфузии и коррекция при нарушении функции почек не указаны.'] },
    anmf: { ...anmf('Gentamicin (Newborn) v4.0', '4.0, 24/04/2024', 'https://www.anmfonline.org/wp-content/uploads/2024/04/Gentamicin_ANMFv4.0_20240424.pdf', '2029-04-24'),
      ind: INDICATIONS, indNote: 'грамотрицательные инфекции',
      rules: [
        { pma: { lt: 30 }, d: [5, 5], h: 48, route: 'в/в или в/м', infusionMin: '5–30 (первая доза болюсом 5 мин)', infusionRange: [5, 30], label: 'ПМВ <30+0' },
        { pma: { gte: 30, lt: 35 }, d: [5, 5], h: 36, route: 'в/в или в/м', infusionMin: '5–30 (первая доза болюсом 5 мин)', infusionRange: [5, 30], label: 'ПМВ 30+0–34+6' },
        { pma: { gte: 35 }, d: [5, 5], h: 24, route: 'в/в или в/м', infusionMin: '5–30 (первая доза болюсом 5 мин)', infusionRange: [5, 30], label: 'ПМВ ≥35+0' },
      ],
      adjust: [{ when: 'cox', addH: 12, note: 'ибупрофен/индометацин: интервал +12 ч' }, { when: 'hypothermia', setH: 36, note: 'лечебная гипотермия: каждые 36 ч' }],
      tdm: (p) => {
        const t = ['Одна концентрация через 22 ч после 2-й дозы; по ней интервал (таблица ТЛМ). Остаточная цель <2 мг/л; пик 5–12 мг/л (через 30 мин после дозы) — не рутинно.',
          'Лечение ≥7 сут: остаточная перед дозой на 7-е сутки, далее еженедельно.'];
        if (p.hypothermia || p.renal === 'impaired') t.push('Гипотермия / нарушение функции почек: остаточная концентрация перед каждой дозой.');
        return t;
      },
      warn: () => ['Не вводить вместе с амикацином (оба аминогликозиды). Не смешивать с пенициллинами и цефалоспоринами в одном растворе.'] },
    prep: { mode: 'solution', note: 'Ампулы 80 мг/2 мл (40 мг/мл): 1 мл (40 мг) + 19 мл NaCl 0,9 % = 20 мл, 2 мг/мл (ANMF).',
      recipe: { drawMl: 1, addMl: 19, finalMl: 20, finalConcMgMl: 2, diluent: 'NaCl 0,9 %' } },
  },
  amik: {
    id: 'amik', name: 'Амикацин', stock: stockOf('amik'),
    kz: { ...KZ_SEPSIS, floor: true, ind: ['sepsis', 'meningitis'], dur: { sepsis: 'не указана', meningitis: 'не указана' },
      rules: [
        { ga: { lte: 29 }, pna: { gte: 0, lte: 7 }, d: [14, 14], h: 48, label: 'ГВ ≤29 нед, 0–7 сут' },
        { ga: { lte: 29 }, pna: { gte: 8, lte: 28 }, d: [12, 12], h: 36, label: 'ГВ ≤29 нед, 8–28 сут' },
        { ga: { lte: 29 }, pna: { gte: 28 }, d: [12, 12], h: 24, label: 'ГВ ≤29 нед, ≥28 сут' },
        { ga: { gte: 30, lte: 34 }, pna: { lt: 7 }, d: [12, 12], h: 36, label: 'ГВ 30–34 нед, <7 сут' },
        { ga: { gte: 30, lte: 34 }, pna: { gt: 7 }, d: [12, 12], h: 24, label: 'ГВ 30–34 нед, >7 сут' },
        { ga: { gte: 35 }, d: [12, 12], h: 24, label: 'ГВ ≥35 нед' },
      ],
      tdm: () => ['РК: числовых целей нет.'], warn: () => ['РК: время инфузии, ТЛМ и коррекция при нарушении функции почек не указаны.'] },
    anmf: { ...anmf('Amikacin v3.0 (minor errata)', '3.0, errata 19/02/2026', 'https://www.anmfonline.org/wp-content/uploads/2024/04/Amikacin_ANMFv3.0_20260219.pdf', '2029-04-20'),
      ind: INDICATIONS, indNote: 'грамотрицательные инфекции, устойчивые к другим аминогликозидам',
      rules: [
        { pma: { lt: 30 }, pna: { gte: 0, lte: 7 }, d: [14, 14], h: 48, route: 'в/в или в/м', infusionMin: '20–30', infusionRange: [20, 30], label: 'ПМВ <30+0, 0–7 сут' },
        { pma: { lt: 30 }, pna: { gte: 8, lte: 28 }, d: [12, 12], h: 36, route: 'в/в или в/м', infusionMin: '20–30', infusionRange: [20, 30], label: 'ПМВ <30+0, 8–28 сут' },
        { pma: { lt: 30 }, pna: { gte: 29 }, d: [12, 12], h: 24, route: 'в/в или в/м', infusionMin: '20–30', infusionRange: [20, 30], label: 'ПМВ <30+0, ≥29 сут' },
        { pma: { gte: 30, lt: 35 }, pna: { gte: 0, lte: 7 }, d: [12, 12], h: 36, route: 'в/в или в/м', infusionMin: '20–30', infusionRange: [20, 30], label: 'ПМВ 30+0–34+6, 0–7 сут' },
        { pma: { gte: 30, lt: 35 }, pna: { gte: 8 }, d: [12, 12], h: 24, route: 'в/в или в/м', infusionMin: '20–30', infusionRange: [20, 30], label: 'ПМВ 30+0–34+6, ≥8 сут' },
        { pma: { gte: 35 }, d: [12, 12], h: 24, route: 'в/в или в/м', infusionMin: '20–30', infusionRange: [20, 30], label: 'ПМВ ≥35+0' },
      ],
      adjust: [{ when: 'hypothermia', addH: 12, note: 'лечебная гипотермия при асфиксии: интервал +12 ч' }, { when: 'cox', addH: 12, note: 'ибупрофен/индометацин: интервал +12 ч' }],
      tdm: (p) => {
        const t = ['Лечение ≤48 ч — рутинная ТЛМ не нужна, если функция почек не нарушена. Дольше 48 ч: остаточная за 1 ч до дозы, пик через 30 мин после конца инфузии.',
          'Цели: остаточная <5 мг/л; пик 24–35 мг/л (раздел мониторинга) — в практических указаниях 20–35, при тяжёлой инфекции до 40.'];
        if (p.renal === 'impaired') t.push('Нарушение функции почек: остаточная концентрация перед каждой дозой, дозу не вводить до результата.');
        return t;
      },
      warn: (p) => { const w = ['Не вводить вместе с гентамицином (оба аминогликозиды). Лечение дольше 14 сут не изучено. Содержит метабисульфит натрия.'];
        if (p.renal === 'impaired') w.push('Умеренное и тяжёлое нарушение функции почек: интервал +12–24 ч, дальше по остаточной концентрации.'); return w; },
      renalInterval: 'продлить на 12–24 ч по остаточной концентрации' },
    prep: { mode: 'powder', confirmed: false, vialMg: 500, note: 'У ANMF амикацин — раствор 500 мг/2 мл; у отделения порошок 500 мг. Объём восстановления порошка отделения по инструкции не подтверждён.', recipes: [],
      reference: ['ANMF (для раствора 500 мг/2 мл, не для порошка): 1 мл (250 мг) + 9 мл NaCl 0,9 % = 25 мг/мл; затем 3 мл (75 мг) + 12 мл NaCl 0,9 % = 15 мл, 5 мг/мл; инфузия 20–30 мин.'] },
  },
  vanco: {
    id: 'vanco', name: 'Ванкомицин', stock: stockOf('vanco'),
    kz: { ...KZ_SEPSIS, floor: true, ind: ['sepsis', 'meningitis', 'pneumonia'], dur: { sepsis: '10 сут', meningitis: '10 сут (в протоколе для менингита срок не выделен)' },
      rules: [
        { ind: ['sepsis', 'meningitis'], ga: { lte: 29 }, pna: { lt: 14 }, d: [10, 15], h: 18, label: 'ГВ ≤29 нед, <14 сут' },
        { ind: ['sepsis', 'meningitis'], ga: { lte: 29 }, pna: { gt: 14 }, d: [10, 15], h: 12, label: 'ГВ ≤29 нед, >14 сут' },
        { ind: ['sepsis', 'meningitis'], ga: { gte: 30, lte: 36 }, pna: { lt: 14 }, d: [10, 15], h: 12, label: 'ГВ 30–36 нед, <14 сут' },
        { ind: ['sepsis', 'meningitis'], ga: { gte: 30, lte: 36 }, pna: { gt: 14 }, d: [10, 15], h: 8, label: 'ГВ 30–36 нед, >14 сут' },
        { ind: ['sepsis', 'meningitis'], ga: { gte: 37, lte: 44 }, pna: { lt: 7 }, d: [10, 15], h: 12, label: '37–44 нед, <7 сут' },
        { ind: ['sepsis', 'meningitis'], ga: { gte: 37, lte: 44 }, pna: { gt: 7 }, d: [10, 15], h: 8, label: '37–44 нед, >7 сут' },
        { ind: ['sepsis', 'meningitis'], pma: { gt: 45 }, d: [10, 15], h: 6, label: '«>45 недель» (ось ГВ/ПМВ в источнике не указана; применена ПМВ)' },
        { ind: ['pneumonia'], d: [10, 10], h: 12, loadingMgKg: 15, infusionMin: 60, label: 'Врождённая пневмония: 15 мг/кг однократно, затем 10 мг/кг каждые 12 ч, 1 ч', durNote: 'срок в протоколе не указан' },
      ],
      tdm: () => ['РК: числовых целей нет.'], warn: () => ['РК: коррекция при нарушении функции почек, гипотермии и ТЛМ не указаны.'] },
    anmf: { ...anmf('Vancomycin intermittent v3.0', '3.0, errata 21/11/2024', 'https://www.anmfonline.org/wp-content/uploads/2024/12/Vancomycin-Intermittent_ANMFv3.0_20241121-2.pdf', '2028-03-24'),
      ind: INDICATIONS, indNote: 'потенциально жизнеугрожающие инфекции, когда менее токсичные препараты не подходят',
      rules: [
        { pma: { lt: 30 }, pna: { gte: 0, lte: 2 }, d: [15, 15], h: 18, infusionMin: 60, label: 'ПМВ <30+0, 0–2 сут' },
        { pma: { lt: 30 }, pna: { gte: 3 }, d: [15, 15], h: 12, infusionMin: 60, label: 'ПМВ <30+0, ≥3 сут' },
        { pma: { gte: 30, lt: 37 }, pna: { gte: 0, lte: 14 }, d: [15, 15], h: 12, infusionMin: 60, label: 'ПМВ 30+0–36+6, 0–14 сут' },
        { pma: { gte: 30, lt: 37 }, pna: { gte: 15 }, d: [15, 15], h: 8, infusionMin: 60, label: 'ПМВ 30+0–36+6, ≥15 сут' },
        { pma: { gte: 37, lt: 45 }, pna: { gte: 0, lte: 7 }, d: [15, 15], h: 12, infusionMin: 60, label: 'ПМВ 37+0–44+6, 0–7 сут' },
        { pma: { gte: 37, lt: 45 }, pna: { gte: 8 }, d: [15, 15], h: 8, infusionMin: 60, label: 'ПМВ 37+0–44+6, ≥8 сут' },
        { pma: { gte: 45 }, d: [15, 15], h: 6, infusionMin: 60, label: 'ПМВ ≥45+0' },
      ],
      adjust: [],
      tdm: (p, c) => {
        const early = c.pma < 29 || p.hypothermia || p.renal === 'impaired';
        const t = [early ? 'Остаточная концентрация перед 2-й дозой (ПМВ <29+0, гипотермия или нарушение функции почек); дождаться результата.' : 'Остаточная концентрация непосредственно перед 3-й дозой.',
          'Цель остаточной 10–20 мг/л. После любого изменения дозы или частоты — снова остаточная перед 4-й дозой (перед 2-й в группах с ранним определением). В цели — раз в 3 сут. Пик (по желанию) через 1 ч после конца инфузии: 20–40 мг/л.'];
        return t;
      },
      warn: (p) => { const w = ['Менять предпочтительнее частоту введения, а не дозу (ANMF). Максимум в источнике не указан.'];
        if (p.renal === 'impaired') w.push('Нарушение функции почек: рассмотреть менее нефротоксичный антибиотик; при использовании ванкомицина — остаточная перед 2-й дозой, интервал по цели 10–20 мг/л.');
        if (p.hypothermia) w.push('Лечебная гипотермия: остаточная перед 2-й дозой, дождаться результата.');
        return w; },
      loading: { mgKg: 20, question: 'Тяжёлый сепсис, MRSA, менингит, инфекция кости или эндокардит? (ANMF: рассмотреть нагрузочную 20 мг/кг; данные у новорождённых ограничены)' } },
    prep: { mode: 'powder', confirmed: false, vialMg: 1000, note: 'Порошок 1000 мг (Ванкомицин-ТФ): объём восстановления по инструкции препарата отделения не подтверждён.',
      recipes: [
        { key: 'std', label: '5 мг/мл (стандарт; периферически допустимо)', reconstitute: { vialMg: 1000, addMl: 20, diluent: 'вода для инъекций', concMgMl: 50 }, dilute: { drawMl: 2, addMl: 18, diluent: 'глюкоза 5 %, глюкоза 10 % или NaCl 0,9 %', finalMl: 20, finalConcMgMl: 5 } },
        { key: 'conc', label: '10 мг/мл (только при ограничении жидкости, только центральный доступ)', centralOnly: true, reconstitute: { vialMg: 1000, addMl: 20, diluent: 'вода для инъекций', concMgMl: 50 }, dilute: { drawMl: 4, addMl: 16, diluent: 'глюкоза 5 % или NaCl 0,9 %', finalMl: 20, finalConcMgMl: 10 } },
      ] },
  },
  mero: {
    id: 'mero', name: 'Меропенем', stock: stockOf('mero'),
    kz: { ...KZ_SEPSIS, floor: true, ind: ['sepsis', 'meningitis'], dur: { sepsis: '7–14 сут после получения чувствительности', meningitis: '7–14 сут после получения чувствительности' },
      rules: [
        { ind: ['sepsis'], ga: { lt: 32 }, pna: { lt: 14 }, d: [20, 20], h: 12, label: 'без поражения ЦНС, ГВ <32 нед, <14 сут' },
        { ind: ['sepsis'], ga: { lt: 32 }, pna: { gt: 14 }, d: [20, 20], h: 8, label: 'без поражения ЦНС, ГВ <32 нед, >14 сут' },
        { ind: ['sepsis'], ga: { gt: 32 }, pna: { lt: 14 }, d: [20, 20], h: 8, label: 'без поражения ЦНС, ГВ >32 нед, <14 сут' },
        { ind: ['sepsis'], ga: { gt: 32 }, pna: { gt: 14 }, d: [30, 30], h: 8, label: 'без поражения ЦНС, ГВ >32 нед, >14 сут' },
        { ind: ['meningitis'], ga: { lt: 32 }, pna: { lt: 14 }, d: [40, 40], h: 12, label: 'менингит, ГВ <32 нед, <14 сут' },
        { ind: ['meningitis'], ga: { lt: 32 }, pna: { gt: 14 }, d: [40, 40], h: 8, label: 'менингит, ГВ <32 нед, >14 сут' },
        { ind: ['meningitis'], ga: { gt: 32 }, d: [40, 40], h: 8, label: 'менингит, ГВ >32 нед' },
      ],
      tdm: () => ['РК: ТЛМ не предусмотрен.'], warn: (p) => ['РК: время инфузии не указано.', ...(p.renal === 'impaired' ? ['РК: коррекция при нарушении функции почек не указана.'] : [])] },
    anmf: { ...anmf('Meropenem v4.0', '4.0, 02/02/2023', 'https://www.anmfonline.org/wp-content/uploads/2023/05/Meropenem_ANMFv4.0_20230202.pdf', '2028-02-02'),
      ind: ['sepsis', 'intraabd', 'meningitis'], indNote: 'тяжёлые полирезистентные грамотрицательные инфекции (ESBL, карбапенем-устойчивые энтеробактерии)',
      needs: [{ key: 'mdrGramNeg', question: 'Тяжёлая полирезистентная грамотрицательная инфекция (ESBL, карбапенем-устойчивые энтеробактерии), подтверждённая или предполагаемая?', notApplicable: 'ANMF ограничивает меропенем тяжёлыми полирезистентными грамотрицательными инфекциями; при ответе «нет» схема ANMF не применяется.' }],
      rules: [{ d: [40, 40], h: 8, infusionMin: 180, infusionRange: [30, 180], label: '40 мг/кг каждые 8 ч независимо от ГВ и возраста (при менингите отдельной дозы нет)' }],
      renalTiers: [{ lt: 10, d: [10, 20], h: 24 }, { gte: 10, lt: 30, d: [10, 20], h: 12 }, { gte: 30, lte: 50, d: [20, 40], h: 12 }],
      tdm: () => ['Мониторинг: функция почек и печени, общий анализ крови.'],
      warn: (p) => { const w = ['Ограниченный (резервный) препарат: только тяжёлые полирезистентные грамотрицательные инфекции; не действует на MRSA и большинство S. epidermidis.',
        'Инфузия 3 ч; у детей ОНМТ при нехватке доступа — 30 мин, затем вернуться к 3 ч. Натрий: 3,92 ммоль в 1 г флакона.', 'Снижает уровень вальпроата. Предварительно: гиперчувствительность к пенициллинам, цефалоспоринам, карбапенемам — противопоказание.'];
        if (p.renal === 'impaired') w.push('Снижение дозы может быть неуместно, когда причиной острой почечной недостаточности служит тяжёлый сепсис (ANMF).'); return w; } },
    prep: { mode: 'powder', confirmed: false, vialMg: 1000, note: 'Порошок 1,0 г: объём восстановления по инструкции препарата отделения не подтверждён.',
      recipes: [
        { key: 'lt1kg', label: 'масса <1 кг: 10 мг/мл', cond: { kgLt: 1 }, reconstitute: { vialMg: 1000, addMl: 19.1, diluent: 'вода для инъекций', concMgMl: 50 }, dilute: { drawMl: 2, addMl: 8, diluent: 'NaCl 0,9 %', finalMl: 10, finalConcMgMl: 10 } },
        { key: 'ge1kg', label: 'масса ≥1 кг или ограничение жидкости: 20 мг/мл', cond: { kgGte: 1 }, reconstitute: { vialMg: 1000, addMl: 19.1, diluent: 'вода для инъекций', concMgMl: 50 }, dilute: { drawMl: 4, addMl: 6, diluent: 'NaCl 0,9 %', finalMl: 10, finalConcMgMl: 20 } },
      ] },
  },
  piptaz: {
    id: 'piptaz', name: 'Пиперациллин + тазобактам', stock: stockOf('piptaz'),
    kz: { ...KZ_SEPSIS, floor: true, ind: ['sepsis'], dur: { sepsis: '7–14 сут' },
      blockAll: 'В протоколе РК не указано, к чему отнесена доза 100 мг/кг — к пиперациллину или к сумме компонентов (единица дозирования не подтверждена). Автоматический выбор дозы и объёма заблокирован до согласования (запись A23). Показания, кроме сепсиса, схема РК не охватывает.',
      rules: [
        { ga: { lte: 29 }, pna: { lt: 28 }, d: [100, 100], h: 12, label: 'ГВ ≤29 нед, <28 сут' },
        { ga: { lte: 29 }, pna: { gt: 28 }, d: [100, 100], h: 8, label: 'ГВ ≤29 нед, >28 сут' },
        { ga: { gte: 30, lte: 36 }, pna: { lt: 14 }, d: [100, 100], h: 12, label: 'ГВ 30–36 нед, <14 сут' },
        { ga: { gte: 30, lte: 36 }, pna: { gt: 14 }, d: [100, 100], h: 8, label: 'ГВ 30–36 нед, >14 сут' },
        { ga: { gte: 37, lte: 44 }, pna: { lt: 7 }, d: [100, 100], h: 12, label: '37–44 нед, <7 сут' },
        { ga: { gte: 37, lte: 44 }, pna: { gt: 7 }, d: [100, 100], h: 8, label: '37–44 нед, >7 сут' },
        { pma: { gt: 45 }, d: [100, 100], h: 8, label: '«>45 недель» (ось ГВ/ПМВ в источнике не указана; применена ПМВ)' },
      ],
      tdm: () => ['РК: ТЛМ не предусмотрен.'], warn: () => ['РК: в протоколе не уточнено, 100 мг/кг — по пиперациллину или по сумме компонентов; время инфузии и менингит не указаны.'] },
    anmf: { ...anmf('Piperacillin-tazobactam v2.0', '2.0, 16/11/2020', 'https://www.anmfonline.org/wp-content/uploads/2021/06/piperacillin-tazobactam-16112020-2.0.pdf', '2025-11-16'),
      ind: ['sepsis', 'nec', 'intraabd'], indNote: 'системные инфекции без поражения ЦНС, НЭК, внутрибрюшные инфекции; доза — по пиперациллину',
      rules: [
        { pma: { lt: 30 }, d: [100, 100], h: 8, infusionMin: 30, label: 'ПМВ <30+0: 100 мг/кг каждые 8 ч' },
        { pma: { gte: 30 }, d: [80, 80], h: 6, infusionMin: 30, label: 'ПМВ ≥30+0: 80 мг/кг каждые 6 ч' },
      ],
      tdm: () => ['Мониторинг при курсе >10 сут: общий анализ крови, электролиты, функция почек и печени.'],
      warn: (p, c) => { const w = ['Доза — по пиперациллину. Натрий 2,35 ммоль на 1 г пиперациллина (Tazocin EF — 2,84, содержит ЭДТА). Совместное применение с ванкомицином: риск ОПП у новорождённых неясен.', 'Коррекция при нарушении функции почек и при гипотермии в источнике не даётся (данных нет).'];
        if (c.pma >= 36) w.push('ПМВ ≥36+0 при доказанном сепсисе ANMF предлагает рассмотреть введение каждые 4 ч.'); return w; } },
    prep: { mode: 'powder', confirmed: false, vialMg: 4000, note: 'Порошок 4,5 г (4 г + 0,5 г), Ревотаз: объём восстановления по инструкции препарата отделения не подтверждён.',
      recipes: [{ key: 'std', label: '40 мг/мл по пиперациллину', reconstitute: { vialMg: 4000, addMl: 17, diluent: 'вода для инъекций', concMgMl: 200 }, dilute: { drawMl: 2, addMl: 8, diluent: 'NaCl 0,9 %', finalMl: 10, finalConcMgMl: 40 } }] },
  },
  amoxclav: {
    id: 'amoxclav', name: 'Амоксициллин + клавуланат', stock: stockOf('amoxclav'),
    kz: { ...KZ_SEPSIS, src: 'КП МЗ РК «Врождённая пневмония», 2014', url: 'https://diseases.medelement.com/disease/врожденная-пневмония/13970', version: '2014', floor: true, ind: [], rules: [],
      tdm: () => [], warn: () => ['В протоколе РК названы «защищённые аминопенициллины» при аспирации, доза не указана.'] },
    anmf: { ...anmf('Amoxicillin-clavulanate v1.3', '1.3, 26/07/2023', 'https://www.anmfonline.org/wp-content/uploads/2023/07/Amoxicillin-clavulanate_ANMFv1.3_20230726.pdf', '2025-11-16'),
      ind: ['pneumonia', 'uti'], indNote: 'второй ряд: нетяжёлая внебольничная пневмония и ИМП',
      rules: [
        { route: 'iv', d: [25, 25], h: 12, infusionMin: [30, 40], label: 'в/в, по амоксициллину (флакон 5:1)' },
        { route: 'po', d: [15, 20], h: 12, maxDailyMgKg: 90, label: 'внутрь, по амоксициллину (суспензия 4:1), в начале кормления' },
      ],
      tdm: () => ['Мониторинг: функция почек и печени; общий анализ крови при длительном курсе.'],
      warn: () => ['Доза — по амоксициллину. Максимум в/в в источнике не указан. Противопоказаны: КлКр <30 мл/мин, гиперчувствительность к пенициллинам/цефалоспоринам/карбапенемам, желтуха или печёночная дисфункция при прошлом приёме препарата.'] },
    prep: { mode: 'powder', confirmed: false, vialMg: 500, note: 'Порошок 600 мг (500 + 100), Маклав/Линоклав: объём восстановления по инструкции препарата отделения не подтверждён.',
      recipes: [{ key: 'std', label: '10 мг/мл по амоксициллину', reconstitute: { vialMg: 500, addMl: 9.5, diluent: 'вода для инъекций', concMgMl: 50 }, dilute: { drawMl: 3, addMl: 12, diluent: 'NaCl 0,9 %', finalMl: 15, finalConcMgMl: 10 } }] },
  },
  metro: {
    id: 'metro', name: 'Метронидазол', stock: stockOf('metro'),
    kz: { src: 'КП МЗ РК «Некротизирующий энтероколит новорождённых», 2023', url: 'https://diseases.medelement.com/disease/некротизирующий-энтероколит-новорожденных-кп-рк-2023/17718', version: '2023', floor: true, ind: ['nec'], dur: { nec: 'не указана' },
      rules: [{ ind: ['nec'], d: [7.5, 7.5], h: 12, label: 'НЭК: 7,5 мг/кг в/в 2 раза в сутки' }],
      tdm: () => [], warn: () => ['РК: нагрузочная доза, время инфузии и коррекция по возрасту не указаны.'] },
    anmf: { ...anmf('Metronidazole v2.1', '2.1, 17/05/2021', 'https://www.anmfonline.org/wp-content/uploads/2021/06/metronidazole-17052021-2.1.pdf', '2026-05-17'),
      ind: ['nec', 'meningitis', 'intraabd'], indNote: 'анаэробные и протозойные инфекции, менингит, НЭК',
      rules: [
        { pma: { lt: 27 }, d: [7.5, 7.5], h: 24, loadingMgKg: 15, infusionMin: 30, label: 'ПМВ <27 нед' },
        { pma: { gte: 27, lt: 34 }, d: [7.5, 7.5], h: 12, loadingMgKg: 15, infusionMin: 30, label: 'ПМВ 27+0–33+6' },
        { pma: { gte: 34, lt: 41 }, d: [7.5, 7.5], h: 8, loadingMgKg: 15, infusionMin: 30, label: 'ПМВ 34+0–40+6' },
        { pma: { gte: 41 }, d: [7.5, 7.5], h: 6, loadingMgKg: 15, infusionMin: 30, label: 'ПМВ ≥41+0' },
      ],
      tdm: () => ['Мониторинг: общий анализ крови при курсе >1 нед; функция печени и почек; при приёме фенобарбитала или фенитоина — их концентрации.'],
      warn: () => ['«Высокорисковый препарат» (ANMF). Не охлаждать. Коррекция при нарушении функции печени и почек не уточнена («может потребоваться снижение дозы»).'] },
    prep: { mode: 'solution', note: 'Готовый раствор 5 мг/мл (500 мг/100 мл), вводить без разведения (ANMF).', recipe: null },
  },
};

// ── реестр спорных мест, пропусков и неподтверждённых данных: решает врач/фармацевт, калькулятор их молча не разрешает
const ABX_ISSUES = [
  { id: 'A01', drug: 'genta', kind: 'overlap', src: 'КП РК сепсис 2023', text: 'ГВ ≤29 нед: строки «8–28 сут» (4 мг/кг/36 ч) и «28 суток и старше» (4 мг/кг/24 ч) перекрываются на 28-е сутки. Схема на этот день не выбирается.' },
  { id: 'A02', drug: 'genta', kind: 'gap', src: 'КП РК сепсис 2023', text: 'ГВ 30–34 нед: «<7 сут» и «>7 сут» — 7-е сутки не отнесены ни к одной строке.' },
  { id: 'A03', drug: 'genta', kind: 'source-conflict', src: 'КП РК сепсис 2023', text: 'В тексте протокола начальная доза гентамицина 5 мг/кг, затем 5 мг/кг каждые 36 ч, а в таблице для ГВ ≥35 нед — 4 мг/кг каждые 24 ч. Таблица применена буквально, противоречие передано врачу.' },
  { id: 'A04', drug: 'genta', kind: 'question', src: 'КП РК НЭК 2023', text: 'НЭК: «2,5–4 мг/кг/сут, 1 раз в 36 ч» — непонятно, суточная доза или разовая; интервал 36 ч не равен суткам. Расчёт по этой схеме заблокирован до согласования.' },
  { id: 'A05', drug: 'genta', kind: 'gap', src: 'ANMF Gentamicin v4.0', text: 'Таблица интервалов по концентрации через 22 ч: ≤1,2 / 1,3–2,6 / 2,7–3,5 / ≥3,6 мг/л — значения между границами (например 1,25) не определены; калькулятор возвращает «неоднозначно».' },
  { id: 'A06', drug: 'genta', kind: 'question', src: 'ANMF Gentamicin v4.0', text: 'Гипотермия и ибупрофен/индометацин одновременно: комбинация коррекции интервала в источнике не описана. Показаны оба варианта, выбор за врачом.' },
  { id: 'A07', drug: 'amik', kind: 'source-conflict', src: 'КП РК и ANMF', text: 'ГВ/ПМВ ≤29 нед: РК — «≥28 сут» (12 мг/кг/24 ч), ANMF — «≥29 сут». На 28-е сутки схемы расходятся; в РК к тому же строки «8–28» и «≥28» перекрываются.' },
  { id: 'A08', drug: 'amik', kind: 'gap', src: 'КП РК сепсис 2023', text: 'ГВ 30–34 нед: «<7 сут» и «>7 сут» — 7-е сутки не отнесены.' },
  { id: 'A09', drug: 'amik', kind: 'source-conflict', src: 'ANMF Amikacin v3.0 (errata 19/02/2026)', text: 'Цель пика: 24–35 мг/л в разделе мониторинга и 20–35 мг/л (до 40 при тяжёлой инфекции) в практических указаниях. Остаточная <5 мг/л совпадает. Калькулятор показывает оба диапазона.' },
  { id: 'A10', drug: 'amik', kind: 'source-conflict', src: 'ANMF Amikacin v3.0', text: 'Коррекция при ибупрофене: в разделе доз +12 ч, в обосновании упомянуто 10 ч (Smits 2015). Применено +12 ч из раздела доз.' },
  { id: 'A11', drug: 'amik', kind: 'product', src: 'ANMF Amikacin v3.0', text: 'ANMF описывает раствор 500 мг/2 мл; в перечне отделения — порошок 500 мг. Рецепт ANMF к порошку отделения не применяется, объём восстановления нужно взять из инструкции.' },
  { id: 'A12', drug: 'amik', kind: 'source-conflict', src: 'ANMF Amikacin v3.0', text: 'Совместимость: пенициллины и цефалоспорины в списке Y-site совместимых, но в тексте «не смешивать»; KCl в обоих списках. Совместимость не используется для расчёта.' },
  { id: 'A13', drug: 'vanco', kind: 'gap', src: 'КП РК сепсис 2023', text: 'Строки «37–44 нед» и «>45 недель»: 44–45 нед не определены; не указано, ГВ это или ПМВ. Для «37–44» применена ГВ, для «>45» — ПМВ, поэтому ребёнок ГВ 37–44 нед с ПМВ >45 попадает в обе строки: схема не выбирается, показаны оба варианта.' },
  { id: 'A14', drug: 'vanco', kind: 'source-conflict', src: 'КП РК и ANMF', text: 'Дети <30 нед: РК — каждые 18 ч до 14 сут, ANMF — каждые 18 ч только первые 2 сут (ПМВ), далее 12 ч. Схемы показываются раздельно.' },
  { id: 'A15', drug: 'vanco', kind: 'question', src: 'КП РК сепсис 2023', text: 'РК: доза 10–15 мг/кг дана диапазоном без критерия выбора; время инфузии и целевые концентрации не указаны.' },
  { id: 'A16', drug: 'vanco', kind: 'gap', src: 'ANMF Vancomycin v3.0', text: 'Таблица коррекции по остаточной: <5 / 5–9,9 / 10–20 / 20,1–25 / >25 — значения 9,9–10 и 20–20,1 не определены; возвращается «неоднозначно».' },
  { id: 'A17', drug: 'vanco', kind: 'product', src: 'перечень ОРИТН', text: 'Ванкомицин-ТФ 1000 мг: объём воды для восстановления и концентрация по инструкции препарата не подтверждены (ANMF: 20 мл → 50 мг/мл). Мл не считаются.' },
  { id: 'A18', drug: 'mero', kind: 'gap', src: 'КП РК сепсис 2023', text: 'Ровно 32 нед и ровно 14 сут не отнесены ни к одной строке.' },
  { id: 'A19', drug: 'mero', kind: 'source-conflict', src: 'КП РК и ANMF', text: 'Без менингита РК — 20–30 мг/кг, ANMF — 40 мг/кг каждые 8 ч для всех; ANMF ограничивает применение тяжёлыми полирезистентными грамотрицательными инфекциями; в РК коррекции при нарушении функции почек нет, в ANMF — по СКФ (мл/мин/1,73 м²).' },
  { id: 'A20', drug: 'mero', kind: 'question', src: 'ANMF Meropenem v4.0', text: 'Границы СКФ (мл/мин/1,73 м²) в таблице целые (30–50, 10–29, <10): для значений вроде 29,5 применены пороги <10, 10–<30, 30–50, >50 — подтвердить.' },
  { id: 'A21', drug: 'mero', kind: 'product', src: 'перечень ОРИТН', text: 'Меропенем 1,0 г: объём воды для восстановления по инструкции препарата отделения не подтверждён (ANMF: 19,1 мл → 50 мг/мл).' },
  { id: 'A22', drug: 'piptaz', kind: 'gap', src: 'КП РК сепсис 2023', text: 'ГВ ≤29 нед: «<28 сут» и «>28 сут» — 28-е сутки не отнесены; ГВ/ПМВ для «>45» не указано.' },
  { id: 'A23', drug: 'piptaz', kind: 'question', src: 'КП РК сепсис 2023', text: 'Не указано, 100 мг/кг даётся по пиперациллину или по сумме компонентов (ANMF — по пиперациллину). Расчёт по схеме РК заблокирован до согласования единицы; менингит схемой РК не охвачен.' },
  { id: 'A24', drug: 'piptaz', kind: 'outdated', src: 'ANMF Piperacillin-tazobactam v2.0', text: 'Срок пересмотра документа ANMF — 16.11.2025 (истёк к 10.12.2026). Проверить, нет ли новой версии.' },
  { id: 'A25', drug: 'piptaz', kind: 'product', src: 'перечень ОРИТН', text: 'Ревотаз 4,5 г: восстановление и содержание натрия по инструкции не подтверждены (ANMF: 2,35 ммоль Na на 1 г пиперациллина у других марок).' },
  { id: 'A26', drug: 'amoxclav', kind: 'outdated', src: 'ANMF Amoxicillin-clavulanate v1.3', text: 'Срок пересмотра — 16.11.2025 (истёк); соответствие версий и дат в документе неоднозначно; глюкоза 5 % указана и среди совместимых, и среди несовместимых растворов.' },
  { id: 'A27', drug: 'amoxclav', kind: 'gap', src: 'КП РК «Врождённая пневмония»', text: 'Доза в протоколе РК не указана — схемы РК нет.' },
  { id: 'A28', drug: 'amoxclav', kind: 'product', src: 'перечень ОРИТН', text: 'Маклав 600 / Линоклав 600 (500 + 100): объём восстановления по инструкции препарата не подтверждён; ANMF описывает флаконы 500/100 и 1000/200.' },
  { id: 'A29', drug: 'metro', kind: 'outdated', src: 'ANMF Metronidazole v2.1', text: 'Срок пересмотра — 17.05.2026 (истёк). Проверить новую версию.' },
  { id: 'A30', drug: 'metro', kind: 'source-conflict', src: 'КП РК НЭК и ANMF', text: 'РК: 7,5 мг/кг 2 раза в сутки без нагрузочной; ANMF: нагрузочная 15 мг/кг, интервал по ПМВ (24/12/8/6 ч). Схемы раздельные.' },
  { id: 'A33', drug: 'amik', kind: 'question', src: 'ANMF Amikacin v3.0', text: 'Колонка возраста названа «Postmenstrual age/corrected gestational age» без определения (ПМВ на сегодня или ГВ при рождении). Применена текущая ПМВ буквально: у ребёнка ГВ 28 нед на 28-е сутки ПМВ 32 нед и строка меняется на «30+0–34+6, ≥8 сут» (12 мг/кг каждые 24 ч).' },
  { id: 'A34', drug: 'all', kind: 'question', src: 'допущение разработчика (ANMF допусков не задаёт)', text: 'ТЛМ: допуски по времени — 22 ч после НАЧАЛА 2-й дозы ±30 мин; пик через 30 мин (гентамицин, амикацин) или 1 ч (ванкомицин) после конца инфузии ±15 мин; остаточная не раньше чем за 1 ч до следующей дозы (1 ч дан ANMF для амикацина, для гентамицина и ванкомицина перенесён). Вне допусков рекомендации по коррекции нет. Нужно подтвердить допуски и точку отсчёта 22 ч.' },
  { id: 'A35', drug: 'all', kind: 'question', src: 'допущение разработчика', text: 'Точность отмеривания: наименьший точно отмеряемый объём 0,1 мл и наименьшая скорость 0,1 мл/ч приняты как шаг шприца и дозатора; фактические шаги отделения не подтверждены. Проверяется и отмеряемый объём концентрата (раствор из флакона/ампулы), а не только конечный объём; без указанного в источнике времени инфузии скорость не выдаётся. Меньшие объём или скорость блокируются.' },
  { id: 'A36', drug: 'amoxclav', kind: 'question', src: 'ANMF Amoxicillin-clavulanate v1.3', text: 'Умеренное нарушение функции почек: источник рекомендует рассмотреть другой антибиотик; порог КлКр для «умеренного» нарушения и число для увеличения интервала не указаны. Расчёт заблокирован, интервал — отдельное решение врача.' },
  { id: 'A37', drug: 'mero', kind: 'question', src: 'ANMF Meropenem v4.0', text: 'Применение ограничено тяжёлой полирезистентной грамотрицательной инфекцией (ESBL, карбапенем-устойчивые энтеробактерии): это условие расчёта (ответ врача, поле mdrGramNeg), а не только предупреждение. Определение «тяжёлой» и «полирезистентной» в источнике не формализовано.' },
  { id: 'A38', drug: 'all', kind: 'question', src: 'проверка согласованности входов', text: 'Противоречие «функция почек в норме» и СКФ ≤50 мл/мин/1,73 м² (меропенем) либо КлКр <30 мл/мин (амоксициллин/клавуланат) блокирует расчёт; порог 50 мл/мин/1,73 м² взят из таблицы ANMF меропенема.' },
  { id: 'A39', drug: 'mero', kind: 'question', src: 'ANMF Meropenem, стр. 1', text: 'Единицы СКФ в таблице почечной коррекции меропенема — мл/мин/1,73 м² (подтверждено оригиналом предварительно). Подписи поля, сообщения и записи реестра приведены к этим единицам; КлКр — абсолютный, мл/мин. Ввод СКФ и КлКр раздельный, пересчёта между ними нет.' },
  { id: 'A31', drug: 'all', kind: 'question', src: 'КП РК сепсис 2023', text: 'Границы возраста РК в целых неделях применены как завершённые недели (≤29 = 29+6 и меньше); если протокол имеет в виду иное, строки смещаются.' },
  { id: 'A32', drug: 'all', kind: 'question', src: 'КП РК сепсис 2023', text: 'Приложения протокола (таблицы-изображения: ликвор, алгоритм NICE, длительность) не прочитаны.' },
];

// ── вход
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const isBool = (v) => typeof v === 'boolean';
function abxPatientCheck(p) {
  const errors = [], missing = [];
  for (const k of REQUIRED) if (p[k] === undefined || p[k] === null) missing.push(k);
  const has = (k) => p[k] !== undefined && p[k] !== null;
  if (has('kg') && !(typeof p.kg === 'number' && Number.isFinite(p.kg) && p.kg >= 0.3 && p.kg <= 10)) errors.push('масса: число 0,3–10 кг (граммы не принимаются)');
  if (has('gaW') && !(isInt(p.gaW) && p.gaW >= 22 && p.gaW <= 44)) errors.push('ГВ: целые недели 22–44');
  if (has('gaD') && !(isInt(p.gaD) && p.gaD >= 0 && p.gaD <= 6)) errors.push('дни ГВ: целое 0–6');
  if (has('pnaD') && !(isInt(p.pnaD) && p.pnaD >= 0 && p.pnaD <= 365)) errors.push('возраст (сутки жизни): целое 0–365');
  if (has('indication') && !INDICATIONS.includes(p.indication)) errors.push('показание: ' + INDICATIONS.join(', '));
  for (const k of ['hypothermia', 'cox']) if (has(k) && !isBool(p[k])) errors.push(`${k}: только да/нет`);
  if (has('renal') && !['normal', 'impaired'].includes(p.renal)) errors.push('функция почек: normal или impaired');
  if (p.severe !== undefined && p.severe !== null && !isBool(p.severe)) errors.push('тяжёлое состояние: только да/нет');
  if (p.mdrGramNeg !== undefined && p.mdrGramNeg !== null && !isBool(p.mdrGramNeg)) errors.push('полирезистентная грамотрицательная инфекция: только да/нет');
  for (const k of ['egfr', 'crcl']) if (p[k] !== undefined && p[k] !== null && !(typeof p[k] === 'number' && Number.isFinite(p[k]) && p[k] > 0 && p[k] <= 200)) errors.push(`${k === 'egfr' ? 'СКФ (мл/мин/1,73 м²)' : 'КлКр (абсолютный, мл/мин)'}: число >0 и ≤200`);
  return { errors, missing };
}

// ── подбор строк источника
const inC = (v, c) => !c || ((c.lt === undefined || v < c.lt) && (c.lte === undefined || v <= c.lte) && (c.gt === undefined || v > c.gt) && (c.gte === undefined || v >= c.gte));
function matchRule(r, ctx, skip) {
  if (!skip.ga && !inC(ctx.gaV, r.ga)) return false;
  if (!skip.pma && !inC(ctx.pmaV, r.pma)) return false;
  if (!skip.pna && !inC(ctx.pnaD, r.pna)) return false;
  return true;
}
const abxRange = (lo, hi) => ({ lo, hi });
function mkOption(r, p, stock, extra = {}) {
  const dose = abxRange(r.d[0], r.d[1]);
  const o = { label: r.label, doseMgKg: dose, doseMg: abxRange(dose.lo * p.kg, dose.hi * p.kg), intervalH: r.h, dailyMgKg: abxRange(dose.lo * 24 / r.h, dose.hi * 24 / r.h), ...extra };
  if (r.route) o.route = r.route;
  if (r.infusionMin !== undefined) o.infusionMin = r.infusionMin;
  const win = r.infusionRange || (typeof r.infusionMin === 'number' ? [r.infusionMin, r.infusionMin] : Array.isArray(r.infusionMin) ? r.infusionMin : null);
  if (win) o.infusionRange = win;
  if (r.maxDailyMgKg) o.maxDailyMgKg = r.maxDailyMgKg;
  if (r.loadingMgKg) { o.loadingMgKg = r.loadingMgKg; o.loadingMg = r.loadingMgKg * p.kg; }
  if (r.loadingMgKg && r.h && r.route === undefined && /ПМВ/.test(r.label || '')) o.firstMaintenanceAfterH = r.h;
  if (stock) { o.volumeMl = abxRange(o.doseMg.lo / stock.mgMl, o.doseMg.hi / stock.mgMl); if (o.loadingMg) o.loadingVolumeMl = o.loadingMg / stock.mgMl; }
  if (r.warn) o.warn = r.warn;
  return o;
}

const SEL = { ok: 'candidate', ambiguous: 'needs-choice', provisional: 'provisional', blocked: 'blocked', conflict: 'blocked', contraindicated: 'blocked' };
function fin(out) { // готовность схемы — отдельно от успешной обработки входов; clinicalReady всегда false
  out.clinicalReady = false; out.selection = SEL[out.status] || 'none';
  out.reference = out.reference || [];
  for (const o of out.options) o.clinicalReady = false;
  return out;
}
const AMINO_VANCO = ['genta', 'amik', 'vanco'];

function evalScheme(drug, key, p) {
  const s = drug[key];
  const out = { scheme: key, src: s.src, url: s.url, version: s.version, status: 'ok', options: [], warnings: [], tdm: [], questions: [], reason: null };
  const ctx = { gaV: s.floor ? p.gaW : p.gaW + p.gaD / 7, pnaD: p.pnaD, pma: p.gaW + p.gaD / 7 + p.pnaD / 7 };
  ctx.pmaV = s.floor ? Math.floor(ctx.pma) : ctx.pma;
  if (s.reviewDue && s.reviewDue < ABX_CHECKED_ON) out.warnings.push(`Документ ANMF: срок пересмотра (${s.reviewDue.split('-').reverse().join('.')}) истёк — проверить, нет ли новой версии.`);
  if (key === 'anmf' && s.ind && !s.ind.includes(p.indication)) {
    out.status = 'not-applicable'; out.reason = `ANMF не предусматривает это показание (${IND_RU[p.indication]}); препарат применяют при: ${s.indNote}.`; return fin(out);
  }
  const rules = (s.rules || []).filter((r) => !r.ind || r.ind.includes(p.indication));
  if (key === 'kz' && !(s.ind || []).includes(p.indication)) { out.status = 'nodata'; out.reason = `В протоколе РК схемы для показания «${IND_RU[p.indication]}» нет; на другие показания схема не распространяется.`; return fin(out); }
  if (!rules.length) { out.status = 'nodata'; out.reason = key === 'kz' ? 'В протоколе РК доза не указана.' : 'Схема не найдена.'; return fin(out); }
  out.tdm = (s.tdm ? s.tdm(p, ctx) : []).slice();
  out.warnings.push(...(s.warn ? s.warn(p, ctx) : []));
  if (s.dur && s.dur[p.indication]) out.duration = s.dur[p.indication];

  // условие расчёта по клинической ситуации (меропенем ANMF: тяжёлая полирезистентная грамотрицательная инфекция)
  for (const n of s.needs || []) {
    if (p[n.key] === undefined || p[n.key] === null) { out.status = 'incomplete'; out.missing = [n.key]; out.questions.push(n.question); out.reason = 'Не хватает клинического условия расчёта: ' + n.question; return fin(out); }
    if (p[n.key] === false) { out.status = 'not-applicable'; out.reason = n.notApplicable; return fin(out); }
  }
  // схема, заблокированная целиком до согласования единицы дозирования
  if (s.blockAll) { out.status = 'blocked'; out.reason = s.blockAll; out.reference = rules.map((r) => `${r.label}: ${r.d[0]} мг/кг каждые ${r.h} ч — единица дозирования не подтверждена, расчёт не выполняется`); return fin(out); }

  // функция почек: согласованность с СКФ/КлКр
  if (drug.id === 'mero' && key === 'anmf') {
    const has = p.egfr !== undefined && p.egfr !== null;
    if (p.renal === 'normal' && has && p.egfr <= 50) { out.status = 'conflict'; out.reason = `Противоречие: функция почек указана как нормальная, а СКФ ${p.egfr} мл/мин/1,73 м² ≤50 — порог, с которого источник снижает дозу меропенема. Уточните данные.`; return fin(out); }
    if (p.renal === 'impaired') {
      if (!has) { out.status = 'incomplete'; out.missing = ['egfr']; out.reason = 'При нарушении функции почек доза меропенема зависит от СКФ — укажите СКФ (мл/мин/1,73 м²).'; return fin(out); }
      if (p.egfr > 50) { out.status = 'conflict'; out.reason = `Противоречие: функция почек указана как нарушенная, а СКФ ${p.egfr} мл/мин/1,73 м² выше порога 50, ниже которого источник даёт сниженные схемы.`; return fin(out); }
      const t = s.renalTiers.find((x) => inC(p.egfr, { lt: x.lt, lte: x.lte, gte: x.gte }));
      out.options.push(mkOption({ d: t.d, h: t.h, infusionMin: 180, infusionRange: [30, 180], label: `СКФ ${p.egfr} мл/мин/1,73 м²` }, p, drug.stock)); return fin(out);
    }
  }
  if (drug.id === 'amoxclav' && key === 'anmf') {
    const has = p.crcl !== undefined && p.crcl !== null;
    if (p.renal === 'normal' && has && p.crcl < 30) { out.status = 'conflict'; out.reason = `Противоречие: функция почек указана как нормальная, а КлКр ${p.crcl} мл/мин <30 (противопоказание). Уточните данные.`; return fin(out); }
    if (p.renal === 'impaired') {
      if (!has) { out.status = 'incomplete'; out.missing = ['crcl']; out.reason = 'При нарушении функции почек нужен клиренс креатинина (КлКр <30 — противопоказание).'; return fin(out); }
      if (p.crcl < 30) { out.status = 'contraindicated'; out.reason = 'КлКр <30 мл/мин — противопоказание (ANMF). Дети <7 сут, глубоконедоношенные и тяжёлые часто имеют КлКр <30.'; return fin(out); }
      out.status = 'blocked'; out.reason = 'Нарушение функции почек: источник рекомендует рассмотреть альтернативный антибиотик; увеличение интервала — отдельное решение врача (число в источнике не указано), доза и интервал не выбираются.'; return fin(out);
    }
  }

  const m = rules.filter((r) => matchRule(r, ctx, {}));
  for (const r of m) if (r.block) { out.status = 'blocked'; out.reason = r.block; out.reference = [r.refText || r.label]; out.options = []; return fin(out); }
  if (m.length === 0) {
    const c1 = rules.filter((r) => matchRule(r, ctx, { pna: true })), c2 = rules.filter((r) => matchRule(r, ctx, { ga: true, pma: true }));
    const base = [...new Set([...c1, ...c2])]; out.status = 'ambiguous';
    out.reason = 'Пропуск между строками источника: возраст не входит ни в одну строку. Показаны ближайшие строки, выбор за врачом.';
    out.options = base.map((r) => mkOption(r, p, drug.stock)); return fin(out);
  }
  const perRoute = {}; for (const r of m) perRoute[r.route || '-'] = (perRoute[r.route || '-'] || 0) + 1; // разные пути введения — не пересечение строк
  if (Object.values(perRoute).some((n) => n > 1)) { out.status = 'ambiguous'; out.reason = 'Строки источника перекрываются: возраст попал в несколько строк (пересечение границ). Показаны все, выбор за врачом.'; }
  let opts = m.map((r) => mkOption(r, p, drug.stock));
  for (const r of m) if (r.warn) out.warnings.push(r.warn);

  // коррекции ANMF (ибупрофен/индометацин, гипотермия)
  const active = (s.adjust || []).filter((a) => p[a.when] === true);
  if (active.length && m.length === 1) {
    const apply = (a) => { const o = mkOption({ ...m[0], h: a.setH !== undefined ? a.setH : m[0].h + (a.addH || 0) }, p, drug.stock); o.intervalNote = a.note; return o; };
    if (active.length === 1) opts = [apply(active[0])];
    else { opts = active.map(apply); out.status = 'ambiguous'; out.reason = 'Сочетание гипотермии и ибупрофена/индометацина: комбинация коррекции интервала в источнике не описана. Показаны варианты по каждому фактору отдельно.'; }
  }
  if (key === 'anmf' && drug.id === 'amik' && p.renal === 'impaired') opts = opts.map((o) => ({ ...o, intervalNote: s.renalInterval }));
  // нагрузочная доза ванкомицина
  if (key === 'anmf' && drug.id === 'vanco') {
    if (p.severe === undefined || p.severe === null) out.questions.push(s.loading.question);
    else if (p.severe === true) opts = opts.map((o) => ({ ...o, loadingMgKg: s.loading.mgKg, loadingMg: s.loading.mgKg * p.kg, ...(drug.stock ? { loadingVolumeMl: s.loading.mgKg * p.kg / drug.stock.mgMl } : {}) }));
  }
  for (const o of opts) if (o.maxDailyMgKg && o.dailyMgKg.hi > o.maxDailyMgKg) out.warnings.push(`Суточная доза ${o.dailyMgKg.hi} мг/кг выше максимума ${o.maxDailyMgKg} мг/кг/сут.`);
  out.options = opts;

  // нарушение функции почек: стандартный интервал не представляется окончательно выбранным
  if (key === 'anmf' && drug.id === 'vanco' && p.hypothermia === true && p.renal !== 'impaired') {
    for (const o of out.options) { o.provisional = true; o.requiresTdmBeforeNextDose = true; }
    if (out.status === 'ok') { out.status = 'provisional'; out.reason = 'Лечебная гипотермия: интервал — предварительный; остаточную определить перед 2-й дозой и дождаться результата, выбранным интервал считается только после него (AB11).'; }
  }
  if (p.renal === 'impaired') {
    for (const o of out.options) o.provisional = true;
    if (key === 'anmf' && AMINO_VANCO.includes(drug.id)) {
      for (const o of out.options) o.requiresTdmBeforeNextDose = true;
      if (out.status === 'ok') { out.status = 'provisional'; out.reason = 'Нарушена функция почек: стандартный интервал — не окончательная схема. Следующую дозу вводить только после результата ТЛМ (остаточная концентрация перед дозой); интервал выбирается по результату.'; }
    } else if (out.status === 'ok') {
      out.status = 'provisional'; out.reason = 'Нарушена функция почек, а коррекция при нарушении функции почек в источнике не указана: стандартная схема не является выбранной, решение за врачом.';
    }
  }
  return fin(out);
}

function abxPlan(id, p) {
  const drug = ABX[id]; if (!drug) throw new Error('неизвестный препарат: ' + id);
  p = p || {};
  const { errors, missing } = abxPatientCheck(p);
  const blank = (st, extra) => ({ status: st, inputStatus: st, clinicalReady: false, missing, errors, schemes: Object.fromEntries(['kz', 'anmf'].map((k) => [k, fin({ scheme: k, src: drug[k].src, url: drug[k].url, version: drug[k].version, status: st, options: [], warnings: [], tdm: [], questions: [], reason: extra })])) });
  if (errors.length) return blank('invalid', 'Входные данные не прошли проверку: ' + errors.join('; '));
  if (missing.length) return blank('incomplete', 'Не указано: ' + missing.join(', ') + '. Значения по умолчанию не подставляются.');
  return { status: 'ok', inputStatus: 'ok', clinicalReady: false, missing: [], errors: [], drug: id, patient: { ga: p.gaW + p.gaD / 7, pma: p.gaW + p.gaD / 7 + p.pnaD / 7 }, schemes: { kz: evalScheme(drug, 'kz', p), anmf: evalScheme(drug, 'anmf', p) } };
}

// ── ТЛМ: таблицы источников, границы буквально
const TDM_NUM = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 200;
function table(v, rows, src) {
  const hit = rows.filter((r) => (r.lo === undefined || (r.loX ? v > r.lo : v >= r.lo)) && (r.hi === undefined || (r.hiX ? v < r.hi : v <= r.hi)));
  if (hit.length === 1) return { status: 'ok', src, action: hit[0].action, note: hit[0].note || '' };
  return { status: 'ambiguous', src, action: 'Значение лежит между границами таблицы источника — решение за врачом.', note: '' };
}
// Допуски по времени — допущения разработчика (источники ANMF их не задают), внесены в реестр (A34).
const TDM_TOL_H = { level22: 0.5, peak: 0.25, trough: 1 };
const parseT = (v) => (typeof v === 'number' ? (Number.isFinite(v) ? v : NaN) : typeof v === 'string' || v instanceof Date ? new Date(v).getTime() : NaN);
function abxTdm(id, q) {
  q = q || {};
  if (!ABX[id]) throw new Error('неизвестный препарат: ' + id);
  const R = (x) => ({ clinicalReady: false, ...x });
  if (!['level22', 'trough', 'peak'].includes(q.type) || !TDM_NUM(q.value)) return R({ status: 'invalid', note: 'Нужны тип (level22/trough/peak) и концентрация — число 0–200 мг/л.' });
  if (!['genta', 'amik', 'vanco'].includes(id)) return R({ status: 'nodata', note: 'ТЛМ для препарата источниками не предусмотрен.' });
  if (q.type === 'level22' && id !== 'genta') return R({ status: 'nodata', note: 'Для этого препарата измерение через 22 ч в источнике не предусмотрено.' });
  if (q.typeConfirmed !== true) return R({ status: 'unconfirmed', note: 'Подтвердите, что тип измерения (' + { level22: 'через 22 ч после 2-й дозы', trough: 'остаточная перед дозой', peak: 'пик после инфузии' }[q.type] + ') соответствует взятому образцу. Без подтверждения рекомендации нет.' });
  // AB10: ТЛМ привязан к клиническому контексту и режиму лечения
  if (!q.patient) return R({ status: 'incomplete', missing: ['patient'], note: 'ТЛМ без данных пациента не интерпретируется: укажите пациента (все входные данные) — рекомендация связана с режимом лечения.' });
  { const pc = abxPatientCheck(q.patient); if (pc.errors.length || pc.missing.length) return R({ status: 'invalid', note: 'Данные пациента не прошли проверку: ' + pc.errors.concat(pc.missing).join('; ') }); }
  { const sc = abxPlan(id, q.patient).schemes.anmf; if (!['ok', 'provisional'].includes(sc.status)) return R({ status: 'blocked', note: `Режим лечения по ANMF не выбран (${sc.status}${sc.reason ? ': ' + sc.reason : ''}) — таблицы ТЛМ к нему не применяются.` }); }
  if (q.type === 'level22' && q.patient.renal === 'impaired') return R({ status: 'blocked', note: 'При нарушении функции почек интервал по концентрации через 22 ч не выдаётся: ANMF требует остаточную концентрацию перед каждой дозой — используйте тип «остаточная».' });
  const need = { level22: ['doseNumber', 'doseStart', 'infusionEnd', 'sampleTime'], trough: ['doseNumber', 'infusionEnd', 'nextDoseTime', 'sampleTime'], peak: ['doseNumber', 'doseStart', 'infusionEnd', 'sampleTime'] }[q.type];
  const miss = need.filter((k) => q[k] === undefined || q[k] === null);
  if (miss.length) return R({ status: 'incomplete', missing: miss, note: 'Не заполнено: ' + miss.join(', ') + '. Номер дозы и времена обязательны, рекомендации без них нет.' });
  const tD = q.doseStart === undefined || q.doseStart === null ? undefined : parseT(q.doseStart), tE = parseT(q.infusionEnd), tS = parseT(q.sampleTime), tN = q.nextDoseTime === undefined || q.nextDoseTime === null ? undefined : parseT(q.nextDoseTime);
  if (!Number.isInteger(q.doseNumber) || q.doseNumber < 1 || [tD, tE, tS, tN].some((x) => x !== undefined && !Number.isFinite(x))) return R({ status: 'invalid', note: 'Номер дозы — целое ≥1; времена — корректные дата и время.' });
  if (tD !== undefined && tE < tD) return R({ status: 'invalid', note: 'Конец инфузии раньше начала дозы.' });
  if (tS < tE) return R({ status: 'invalid', note: 'Время забора раньше конца инфузии.' });
  if (tN !== undefined && tN < tS) return R({ status: 'invalid', note: 'Следующая доза раньше времени забора.' });
  const timing = { sinceDoseStartH: tD === undefined ? undefined : (tS - tD) / H1, sinceInfusionEndH: (tS - tE) / H1, beforeNextDoseH: tN === undefined ? undefined : (tN - tS) / H1 };
  const mm = (note) => R({ status: 'timing-mismatch', note, timing });
  if (q.type === 'level22') {
    if (q.doseNumber !== 2) return mm('Измерение через 22 ч относится ко 2-й дозе; указана доза №' + q.doseNumber + ' — рекомендации нет.');
    if (Math.abs(timing.sinceDoseStartH - 22) > TDM_TOL_H.level22) return mm(`Образец взят через ${timing.sinceDoseStartH.toFixed(1)} ч после начала дозы, а по источнику нужно 22 ч (допуск ±${TDM_TOL_H.level22} ч — допущение разработчика): рекомендации нет.`);
  }
  if (q.type === 'peak') {
    const target = id === 'vanco' ? 1 : 0.5;
    if (Math.abs(timing.sinceInfusionEndH - target) > TDM_TOL_H.peak) return mm(`Пик берут через ${target * 60} мин после конца инфузии; образец взят через ${(timing.sinceInfusionEndH * 60).toFixed(0)} мин (допуск ±15 мин — допущение разработчика): рекомендации нет.`);
  }
  if (q.type === 'trough') {
    if (timing.beforeNextDoseH < 0 || timing.beforeNextDoseH > TDM_TOL_H.trough) return mm(`Остаточную берут перед следующей дозой (не раньше чем за ${TDM_TOL_H.trough} ч); образец взят за ${timing.beforeNextDoseH.toFixed(1)} ч до неё — рекомендации нет.`);
    if (id === 'vanco') {
      if (!q.patient) return R({ status: 'incomplete', missing: ['patient'], note: 'Для ванкомицина номер дозы зависит от пациента (ПМВ, гипотермия, почки): укажите данные пациента.' });
      const pc = abxPatientCheck(q.patient); if (pc.errors.length || pc.missing.length) return R({ status: 'invalid', note: 'Данные пациента не прошли проверку.' });
      const early = q.patient.gaW + q.patient.gaD / 7 + q.patient.pnaD / 7 < 29 || q.patient.hypothermia === true || q.patient.renal === 'impaired', need2 = early ? 2 : 3;
      if (q.doseNumber < need2) return mm(`Остаточную ванкомицина определяют перед ${need2}-й дозой${early ? ' (ПМВ <29+0, гипотермия или нарушение почек)' : ''}; указана доза №${q.doseNumber} — рекомендации нет.`);
    }
  }
  const r = tdmRecommend(id, q);
  return R({ ...r, timing, tolerancesApproved: false });
}
function tdmRecommend(id, q) {
  const NOT = 'не вводить дозу; повторить остаточную перед следующей дозой; обсудить с инфекционистом или клиническим микробиологом';
  if (id === 'genta') {
    if (q.type === 'level22') return table(q.value, [
      { hi: 1.2, action: 'интервал каждые 24 ч' }, { lo: 1.3, hi: 2.6, action: 'интервал каждые 36 ч' }, { lo: 2.7, hi: 3.5, action: 'интервал каждые 48 ч' },
      { lo: 3.6, action: 'пропустить дозу, повторить концентрацию через 24 ч' }], 'ANMF Gentamicin v4.0');
    if (q.type === 'trough') return q.value < 2 ? { status: 'ok', action: 'остаточная в цели (<2 мг/л)', src: 'ANMF Gentamicin v4.0' } : { status: 'out-of-target', action: NOT, src: 'ANMF Gentamicin v4.0' };
    return q.value >= 5 && q.value <= 12 ? { status: 'ok', action: 'пик в цели (5–12 мг/л)', src: 'ANMF Gentamicin v4.0' } : { status: 'out-of-target', action: 'пик вне цели 5–12 мг/л (не рутинно; при плохом ответе, отёках, макросомии)', src: 'ANMF Gentamicin v4.0' };
  }
  const v = q.value;
  if (id === 'amik') {
    if (q.type === 'trough') return v < 5 ? { status: 'ok', action: 'остаточная в цели (<5 мг/л)', src: 'ANMF Amikacin v3.0' } : { status: 'out-of-target', action: NOT, src: 'ANMF Amikacin v3.0' };
    if (v >= 24 && v <= 35) return { status: 'ok', action: 'пик в цели 24–35 мг/л', src: 'ANMF Amikacin v3.0' };
    if (v >= 20 && v < 24) return { status: 'ambiguous', action: 'Раздел мониторинга: цель 24–35 мг/л; практические указания: 20–35 мг/л. Источник противоречит себе — решение за врачом.', src: 'ANMF Amikacin v3.0' };
    if (v > 35 && v <= 40) return { status: 'ambiguous', action: 'Выше 35 мг/л: практические указания допускают до 40 мг/л при тяжёлой или жизнеугрожающей инфекции (цель 24–35 / 20–35) — решение за врачом.', src: 'ANMF Amikacin v3.0' };
    return { status: 'out-of-target', action: 'пик вне 20–40 мг/л (цель 24–35; в практических указаниях 20–35)', src: 'ANMF Amikacin v3.0' };
  }
  if (q.type === 'trough') {
    const r = table(v, [
      { hi: 5, hiX: true, action: 'увеличить суточную дозу на 50–75 % (×1,5–1,75)' }, { lo: 5, hi: 9.9, action: 'увеличить суточную дозу на 25–50 % (×1,25–1,5)' },
      { lo: 10, hi: 20, action: 'без изменений' }, { lo: 20.1, hi: 25, action: 'уменьшить суточную дозу на 25–50 % (×0,5–0,75), остаточная перед следующей дозой' },
      { lo: 25, loX: true, action: 'не вводить дозу; повторять остаточную каждые 12 ч до 10–20 мг/л, затем 0,5 от суточной дозы' }], 'ANMF Vancomycin v3.0');
    r.note = 'ANMF: предпочтительнее менять частоту введения, а не дозу.'; return r;
  }
  return v >= 20 && v <= 40 ? { status: 'ok', action: 'пик в цели (20–40 мг/л)', src: 'ANMF Vancomycin v3.0' } : { status: 'out-of-target', action: 'пик вне 20–40 мг/л', src: 'ANMF Vancomycin v3.0' };
}
const H1 = 3600e3;

// ── порошок и разведение: первичное восстановление → концентрация восстановленного раствора → разведение → конечный объём → скорость
// Расчёт зависит от клинического контекста: пациент (все входы), схема источника (kz/anmf), доза из выбранного варианта схемы, путь, время инфузии.
// Допущения разработчика (внесены в реестр, A35): наименьший точно отмеряемый объём 0,1 мл и наименьшая скорость 0,1 мл/ч.
const posNum = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const MIN_MEASURABLE_ML = 0.1, MIN_RATE_ML_H = 0.1;
function abxPrep(idOrDrug, doseMg, o) {
  const drug = typeof idOrDrug === 'string' ? ABX[idOrDrug] : idOrDrug;
  if (!drug) throw new Error('неизвестный препарат');
  o = o || {};
  const B = (blocked, extra) => ({ clinicalReady: false, blocked, ...extra });
  const prep = drug.prep, warnings = [];
  const reference = (prep.recipes || []).map((r) => `ANMF, ${r.label}: во флакон ${r.reconstitute.vialMg} мг + ${r.reconstitute.addMl} мл (${r.reconstitute.diluent}) → ${r.reconstitute.concMgMl} мг/мл; взять ${r.dilute.drawMl} мл + ${r.dilute.addMl} мл (${r.dilute.diluent}) → ${r.dilute.finalMl} мл, ${r.dilute.finalConcMgMl} мг/мл`).concat(prep.reference || []);
  if (!o.patient || !o.scheme) return B('нет клинического контекста: нужны пациент (все входные данные) и выбранная схема источника (kz или anmf)', { reference });
  if (!['kz', 'anmf'].includes(o.scheme)) return B('неизвестная схема источника: нужна kz или anmf', { reference });
  if (!posNum(doseMg)) return B('доза должна быть положительным конечным числом, мг', { reference });
  const plan = abxPlan(drug.id, o.patient);
  if (plan.status !== 'ok') return B('входные данные пациента не прошли проверку или не заполнены: ' + plan.errors.concat(plan.missing).join('; '), { reference });
  const sc = plan.schemes[o.scheme];
  if (!['ok', 'provisional', 'ambiguous'].includes(sc.status)) return B(`схема источника не выбрана (${sc.status}): ${sc.reason || ''} — приготовление не рассчитывается, схема заблокирована`, { reference });
  const route = o.route || 'iv';
  if (route !== 'iv') return B('приготовление рассчитывается только для в/в введения; для приёма внутрь — не в/в раствор', { reference });
  const ivOk = (x) => !x.route || x.route === 'iv' || /в\/в/.test(x.route);
  let cands = sc.options.filter(ivOk);
  if (o.optionIndex !== undefined) { cands = Number.isInteger(o.optionIndex) && sc.options[o.optionIndex] && ivOk(sc.options[o.optionIndex]) ? [sc.options[o.optionIndex]] : []; if (!cands.length) return B('неверный номер варианта схемы', { reference }); }
  else if (cands.length !== 1) return B(cands.length ? 'спорное место источника: нужен явный выбор варианта схемы врачом (optionIndex)' : 'в схеме нет в/в варианта', { reference });
  const opt = cands[0];
  let noRate = false;
  const eq = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
  const inRange = doseMg >= opt.doseMg.lo - 1e-9 && doseMg <= opt.doseMg.hi + 1e-9;
  if (!inRange && !(opt.loadingMg && eq(doseMg, opt.loadingMg))) return B(`доза ${doseMg} мг вне схемы источника (${opt.doseMg.lo.toFixed(3)}–${opt.doseMg.hi.toFixed(3)} мг${opt.loadingMg ? ', нагрузочная ' + opt.loadingMg.toFixed(3) + ' мг' : ''}) и не соответствует выбранному варианту`, { reference });
  if (!posNum(o.infusionMin)) return B('время инфузии, мин — положительное конечное число', { reference });
  if (opt.infusionRange) { const [a, b] = opt.infusionRange; if (o.infusionMin < a - 1e-9 || o.infusionMin > b + 1e-9) return B(`время инфузии ${o.infusionMin} мин вне допустимого времени инфузии по источнику (${a === b ? a : a + '–' + b} мин)`, { reference }); }
  else { noRate = true; warnings.push('Время инфузии в источнике не указано: скорость не выдаётся (введённое время не подтверждено источником, AB09).'); }
  if (sc.status === 'provisional') { warnings.push('Схема предварительная (нарушение функции почек): следующую дозу вводить только после результата ТЛМ.'); }
  const done = (x) => {
    for (const k of ['volumeMl', 'rateMlH', 'finalMl', 'finalConcMgMl']) if (x[k] !== undefined && !(Number.isFinite(x[k]) && x[k] > 0)) return B(`результат не конечен (${k}): расчёт отклонён`, { reference });
    if (x.volumeMl < MIN_MEASURABLE_ML) return B(`объём ${x.volumeMl.toFixed(4)} мл меньше ${String(MIN_MEASURABLE_ML).replace('.', ',')} мл: точно отмерить нельзя; нужна другая концентрация`, { reference });
    if (x.rateMlH !== undefined && x.rateMlH < MIN_RATE_ML_H) return B(`скорость ${x.rateMlH.toFixed(3)} мл/ч ниже шага дозатора ${String(MIN_RATE_ML_H).replace('.', ',')} мл/ч; нужна другая концентрация или время`, { reference });
    // A35 (AB-ревью 2): отмеряемый объём концентрата проверяется отдельно от конечного объёма
    if (x.concDrawMl !== undefined && x.concDrawMl < MIN_MEASURABLE_ML) return B(`объём концентрата ${x.concDrawMl.toFixed(4)} мл меньше ${String(MIN_MEASURABLE_ML).replace('.', ',')} мл: точно отмерить нельзя; нужна другая концентрация`, { reference });
    if (noRate) { x = { ...x }; delete x.rateMlH; }
    return { clinicalReady: false, provisional: sc.status === 'provisional' || undefined, scheme: o.scheme, option: opt.label, ...x, warnings: x.warnings.concat(warnings), reference };
  };
  if (prep.mode === 'powder') {
    if (prep.confirmed !== true) return B('порошок: объём восстановленного раствора не подтверждён инструкцией препарата отделения — мл не считаются', { reference, note: prep.note });
    const rec = (prep.recipes || []).find((r) => r.key === o.recipe);
    if (!rec) return B('не выбран способ приготовления (recipe)', { reference });
    if (rec.cond) { if (!posNum(o.patient.kg)) return B('для выбора разведения нужна масса, кг', { reference }); if ((rec.cond.kgLt !== undefined && !(o.patient.kg < rec.cond.kgLt)) || (rec.cond.kgGte !== undefined && !(o.patient.kg >= rec.cond.kgGte))) return B('способ приготовления не подходит этой массе', { reference }); }
    if (rec.centralOnly) { if (!o.access) return B('не указан венозный доступ (периферический/центральный)', { reference }); if (o.access !== 'central') return B('концентрация 10 мг/мл допустима только через центральный катетер', { reference }); }
    const vol = doseMg / rec.dilute.finalConcMgMl;
    if (vol > rec.dilute.finalMl) return B(`невозможное разведение: доза ${doseMg} мг при ${rec.dilute.finalConcMgMl} мг/мл — ${vol.toFixed(1)} мл, больше конечного объёма ${rec.dilute.finalMl} мл`, { reference });
    return done({ concDrawMl: doseMg / rec.reconstitute.concMgMl, reconstitute: rec.reconstitute, dilute: rec.dilute, finalMl: rec.dilute.finalMl, finalConcMgMl: rec.dilute.finalConcMgMl, volumeMl: vol, rateMlH: vol / (o.infusionMin / 60), warnings: [] });
  }
  // готовый раствор отделения: считается только при подтверждённой концентрации
  if (!drug.stock || drug.stock.ok !== true) return B('концентрация раствора не подтверждена', { reference });
  if (!prep.recipe) { const vol = doseMg / drug.stock.mgMl; return done({ stockMl: vol, volumeMl: vol, finalConcMgMl: drug.stock.mgMl, finalMl: vol, rateMlH: vol / (o.infusionMin / 60), warnings: [] }); }
  const r = prep.recipe, vol = doseMg / r.finalConcMgMl;
  if (vol > r.finalMl) return B(`невозможное разведение: ${vol.toFixed(1)} мл больше конечного объёма ${r.finalMl} мл`, { reference: [prep.note] });
  return done({ concDrawMl: doseMg / drug.stock.mgMl, stockMl: doseMg / drug.stock.mgMl, volumeMl: vol, finalMl: r.finalMl, finalConcMgMl: r.finalConcMgMl, rateMlH: vol / (o.infusionMin / 60), warnings: [] });
}


if (typeof module !== 'undefined') module.exports = { ABX, ABX_ISSUES, ABX_CLINICAL_READY, ABX_STATUS, ABX_CHECKED_ON, INDICATIONS, IND_RU, abxPlan, abxTdm, abxPrep, abxPatientCheck };
