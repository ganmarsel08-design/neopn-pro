'use strict';
// Вкладка «Назначения» (упрощённая, 11.12.2026): врач вводит только массу, гестацию и день жизни (те же поля, что в «Расчёт ПП»),
// программа сама выбирает строку протокола и считает разовую дозу, интервал, мл и мл/сут.
// Основной источник — КП МЗ РК «Бактериальный сепсис новорождённого», 2023 (таблицы доз). Где в КП РК дозы нет — другой источник, он подписан в строке.
// Правила чтения таблиц (одинаковые для всех препаратов):
//  • ГВ — полные недели гестации при рождении; ПКВ = ГВ + возраст в сутках / 7, полные недели (строки «≤29, 30–36, 37–44, ≥45 нед» — по ПКВ, иначе «≥45» невозможно);
//  • возраст, сут = день жизни − 1 (день рождения = 1-й день жизни). «<7» и «0–7 сут» = возраст 0–7 сут; «>7» = с 8 сут; «<14» = 0–14; «>14» = с 15; «≤28» = 0–28; «>28» = с 29;
//  • если в таблице две строки сходятся на одной неделе (ампициллин «≤34» и «≥34»), неделя относится к первой строке.
// Порошки: мл считаются по разведению NAZ_DIL — его подтверждает отделение. Результат — расчёт для проверки врачом.

const NAZ_SRC = {
  kzSepsis: 'КП МЗ РК «Бактериальный сепсис новорождённого», 2023',
  kzNec: 'КП МЗ РК «НЭК новорождённых», 2023',
  kzCmv: 'КП МЗ РК «Врождённая и перинатальная ЦМВ-инфекция», 2023',
  kzRds: 'КП МЗ РК «РДС», 2016',
  aAmox: 'ANMF Amoxicillin-clavulanate v1.3 (2023) — в КП РК дозы нет',
  aFluc: 'ANMF Fluconazole v3.0 (2021) — в КП РК лечебная доза без интервала',
  idsa: 'IDSA, кандидоз, 2016 — в КП РК дозы нет',
  neofax: 'Neofax 2026 — в КП РК дозы нет',
};
// Neofax 2026 — справочник для сравнения. Там, где доза есть в КП РК, основой остаётся КП РК, а Neofax показывается свёрнутым (cmp) и только если расходится.

// Разведение порошков (одно место на весь проект). confirmed: false — значение предложено, отделение ещё не подтвердило.
const NAZ_DIL = {
  ampi: { vial: '1 г', mg: 1000, ml: 10, confirmed: false },
  benz: { vial: '1 000 000 ЕД', mg: 1000000, ml: 5, confirmed: false },
  amik: { vial: '500 мг', mg: 500, ml: 10, confirmed: false },
  vanco: { vial: '1000 мг', mg: 1000, ml: 20, confirmed: false },
  piptaz: { vial: '4,5 г (пиперациллин 4 г)', mg: 4000, ml: 20, confirmed: false },
  cefaz: { vial: '1 г', mg: 1000, ml: 10, confirmed: false },
  cefep: { vial: '1 г', mg: 1000, ml: 10, confirmed: false },
  cefotax: { vial: '1 г', mg: 1000, ml: 10, confirmed: false },
  ceftaz: { vial: '1 г', mg: 1000, ml: 10, confirmed: false },
  ceftri: { vial: '1 г', mg: 1000, ml: 10, confirmed: false },
  mero: { vial: '1 г', mg: 1000, ml: 20, confirmed: false },
  amoxclav: { vial: '600 мг (амоксициллин 500 мг)', mg: 500, ml: 10, confirmed: false },
  ganc: { vial: '500 мг', mg: 500, ml: 10, confirmed: false },
  colist: { vial: '150 мг колистина-основания', mg: 150, ml: 2, confirmed: false },  // Neofax: 150 мг + 2 мл = 75 мг/мл
};

// Таблица интервалов по ПКВ (КП РК 2023: ванкомицин, пиперациллин/тазобактам, цефазолин, цефтазидим, клиндамицин).
// last — интервал при ПКВ ≥45 нед (у препаратов разный).
const nazPmaTable = (p, h29a, h29b, last) => {
  if (p.pma <= 29) return p.age <= h29a.d ? { h: h29a.h1, row: `ПКВ ≤29 нед, 0–${h29a.d} сут` } : { h: h29a.h2, row: `ПКВ ≤29 нед, >${h29a.d} сут` };
  if (p.pma <= 36) return p.age <= 14 ? { h: 12, row: 'ПКВ 30–36 нед, 0–14 сут' } : { h: 8, row: 'ПКВ 30–36 нед, >14 сут' };
  if (p.pma <= 44) return p.age <= 7 ? { h: 12, row: 'ПКВ 37–44 нед, 0–7 сут' } : { h: 8, row: 'ПКВ 37–44 нед, >7 сут' };
  return { h: last, row: 'ПКВ ≥45 нед' };
};
const NAZ_T28 = { d: 28, h1: 12, h2: 8 };

// Каждый препарат: rule(p) → { d: [от, до] на кг, u: 'мг' | 'ЕД', h: интервал, row: строка протокола, load?: нагрузочная на кг }.
// men(p) — схема при менингите (если в источнике есть отдельная).
const NAZ = [
  // ── Антибиотики (КП РК «Бактериальный сепсис новорождённого», 2023)
  { id: 'ampi', g: 'Антибиотики', n: 'Ампициллин', src: 'kzSepsis', dil: 'ampi',
    rule: (p) => (p.ga <= 34 ? (p.age <= 7 ? { d: [50, 50], h: 12, row: 'ГВ ≤34 нед, 0–7 сут' } : { d: [75, 75], h: 12, row: 'ГВ ≤34 нед, >7 сут' }) : { d: [50, 50], h: 8, row: 'ГВ ≥35 нед' }),
    men: (p) => (p.age <= 7 ? { d: [100, 100], h: 12, row: 'менингит, 0–7 сут' } : { d: [75, 75], h: 6, row: 'менингит, >7 сут' }) },
  { id: 'benz', g: 'Антибиотики', n: 'Бензилпенициллин', u: 'ЕД', src: 'kzSepsis', dil: 'benz',
    rule: () => ({ d: [50000, 50000], h: 8, row: 'сепсис' }),
    men: (p) => (p.age <= 7 ? { d: [150000, 150000], h: 8, row: 'менингит, 0–7 сут' } : { d: [125000, 125000], h: 6, row: 'менингит, >7 сут' }),
    cmp: (p) => (p.age <= 7 ? { d: [50000, 50000], h: 12, row: 'СГБ-бактериемия, 0–7 сут' } : { d: [50000, 50000], h: 8, row: 'СГБ-бактериемия, с 8 сут' }) },
  { id: 'genta', g: 'Антибиотики', n: 'Гентамицин', src: 'kzSepsis', stock: { mgMl: 40, l: 'р-р 40 мг/мл' },
    rule: (p) => {
      if (p.ga <= 29) return p.age <= 7 ? { d: [5, 5], h: 48, row: 'ГВ ≤29 нед, 0–7 сут' } : p.age <= 28 ? { d: [4, 4], h: 36, row: 'ГВ ≤29 нед, 8–28 сут' } : { d: [4, 4], h: 24, row: 'ГВ ≤29 нед, >28 сут' };
      if (p.ga <= 34) return p.age <= 7 ? { d: [4.5, 4.5], h: 36, row: 'ГВ 30–34 нед, 0–7 сут' } : { d: [4, 4], h: 24, row: 'ГВ 30–34 нед, >7 сут' };
      return { d: [4, 4], h: 24, row: 'ГВ ≥35 нед' };
    }, note: 'Не вместе с амикацином.',
    // Neofax: та же таблица, но строка выбирается по ПКВ, а не по ГВ.
    cmp: (p) => {
      if (p.pma <= 29) return p.age <= 7 ? { d: [5, 5], h: 48, row: 'ПКВ ≤29 нед, 0–7 сут' } : p.age <= 28 ? { d: [4, 4], h: 36, row: 'ПКВ ≤29 нед, 8–28 сут' } : { d: [4, 4], h: 24, row: 'ПКВ ≤29 нед, ≥29 сут' };
      if (p.pma <= 34) return p.age <= 7 ? { d: [4.5, 4.5], h: 36, row: 'ПКВ 30–34 нед, 0–7 сут' } : { d: [4, 4], h: 24, row: 'ПКВ 30–34 нед, ≥8 сут' };
      return { d: [4, 4], h: 24, row: 'ПКВ ≥35 нед' };
    } },
  { id: 'amik', g: 'Антибиотики', n: 'Амикацин', src: 'kzSepsis', dil: 'amik',
    rule: (p) => {
      if (p.ga <= 29) return p.age <= 7 ? { d: [14, 14], h: 48, row: 'ГВ ≤29 нед, 0–7 сут' } : p.age <= 28 ? { d: [12, 12], h: 36, row: 'ГВ ≤29 нед, 8–28 сут' } : { d: [12, 12], h: 24, row: 'ГВ ≤29 нед, >28 сут' };
      if (p.ga <= 34) return p.age <= 7 ? { d: [12, 12], h: 36, row: 'ГВ 30–34 нед, 0–7 сут' } : { d: [12, 12], h: 24, row: 'ГВ 30–34 нед, >7 сут' };
      return { d: [12, 12], h: 24, row: 'ГВ ≥35 нед' };
    }, note: 'Не вместе с гентамицином.',
    // Neofax: по массе и возрасту (<14 / ≥14 сут).
    cmp: (p) => {
      const y = p.age < 14, t = p.w <= 800 ? [16, 48, 20, 42, '≤800 г'] : p.w <= 1200 ? [16, 42, 20, 36, '801–1200 г'] : p.w <= 2000 ? [15, 36, 18, 30, '1201–2000 г']
        : p.w <= 2800 ? [15, 36, 18, 24, '2001–2800 г'] : [15, 30, 18, 20, '>2800 г'];
      return y ? { d: [t[0], t[0]], h: t[1], row: `${t[4]}, <14 сут` } : { d: [t[2], t[2]], h: t[3], row: `${t[4]}, ≥14 сут` };
    } },
  { id: 'vanco', g: 'Антибиотики', n: 'Ванкомицин', src: 'kzSepsis', dil: 'vanco',
    rule: (p) => ({ d: [10, 15], ...nazPmaTable(p, { d: 14, h1: 18, h2: 12 }, null, 6) }) },
  { id: 'piptaz', g: 'Антибиотики', n: 'Пиперациллин/тазобактам', doseOf: 'по пиперациллину', src: 'kzSepsis', dil: 'piptaz',
    rule: (p) => ({ d: [100, 100], ...nazPmaTable(p, NAZ_T28, null, 8) }) },
  { id: 'cefaz', g: 'Антибиотики', n: 'Цефазолин', src: 'kzSepsis', dil: 'cefaz',
    rule: (p) => ({ d: [25, 25], ...nazPmaTable(p, NAZ_T28, null, 6) }) },
  { id: 'cefotax', g: 'Антибиотики', n: 'Цефотаксим', src: 'kzSepsis', dil: 'cefotax',
    rule: (p) => (p.age <= 7 ? { d: [50, 50], h: 12, row: '0–7 сут, любой ГВ' } : p.ga < 32 ? { d: [50, 50], h: 8, row: 'ГВ <32 нед, >7 сут' } : { d: [50, 50], h: 6, row: 'ГВ ≥32 нед, >7 сут' }),
    men: (p) => (p.age <= 7 ? { text: 'менингит, 0–7 сут: 100–150 мг/кг/сут, каждые 8–12 ч' } : { text: 'менингит, >7 сут: 150–200 мг/кг/сут, каждые 6–8 ч' }) },
  { id: 'ceftaz', g: 'Антибиотики', n: 'Цефтазидим', src: 'kzSepsis', dil: 'ceftaz',
    rule: (p) => ({ d: [30, 30], ...nazPmaTable(p, NAZ_T28, null, 8) }),
    men: (p) => (p.age <= 7 ? { text: 'менингит, 0–7 сут: 100–150 мг/кг/сут, каждые 8–12 ч' } : { d: [50, 50], h: 8, row: 'менингит, >7 сут: 150 мг/кг/сут каждые 8 ч' }) },
  { id: 'ceftri', g: 'Антибиотики', n: 'Цефтриаксон', src: 'kzSepsis', dil: 'ceftri',
    rule: () => ({ d: [50, 50], h: 24, row: 'сепсис' }),
    men: () => ({ d: [80, 80], h: 24, load: 100, row: 'менингит: нагрузочная 100 мг/кг, далее 80 мг/кг' }),
    note: 'Не вводить одновременно с кальцием в/в, в том числе с ПП; осторожно при желтухе.' },
  { id: 'cefep', g: 'Антибиотики', n: 'Цефепим', src: 'kzSepsis', dil: 'cefep',
    rule: (p) => (p.age <= 28 ? { d: [30, 30], h: 12, row: '0–28 сут' } : { d: [50, 50], h: 12, row: '>28 сут' }),
    men: () => ({ d: [50, 50], h: 12, row: 'менингит или тяжёлая инфекция (синегнойная палочка, энтеробактер)' }),
    cmp: (p) => (p.age <= 28 ? { d: [30, 50], h: 12, row: '0–28 сут; до 14 сут чаще 30 мг/кг' } : { text: '>28 сут: 50 мг/кг каждые 8–12 ч' }) },
  { id: 'mero', g: 'Антибиотики', n: 'Меропенем', src: 'kzSepsis', dil: 'mero',
    rule: (p) => (p.ga < 32 ? (p.age <= 14 ? { d: [20, 20], h: 12, row: 'ГВ <32 нед, 0–14 сут' } : { d: [20, 20], h: 8, row: 'ГВ <32 нед, >14 сут' }) : p.age <= 14 ? { d: [20, 20], h: 8, row: 'ГВ ≥32 нед, 0–14 сут' } : { d: [30, 30], h: 8, row: 'ГВ ≥32 нед, >14 сут' }),
    men: (p) => (p.ga < 32 && p.age <= 14 ? { d: [40, 40], h: 12, row: 'менингит, ГВ <32 нед, 0–14 сут' } : { d: [40, 40], h: 8, row: p.ga < 32 ? 'менингит, ГВ <32 нед, >14 сут' : 'менингит, ГВ ≥32 нед' }) },
  { id: 'clinda', g: 'Антибиотики', n: 'Клиндамицин', src: 'kzSepsis', stock: { mgMl: 150, l: 'р-р 150 мг/мл' }, stockConfirmed: false,
    rule: (p) => ({ d: [5, 7.5], ...nazPmaTable(p, NAZ_T28, null, 6) }) },
  { id: 'metro', g: 'Антибиотики', n: 'Метронидазол', src: 'kzNec', stock: { mgMl: 5, l: 'р-р 5 мг/мл' },
    rule: () => ({ d: [7.5, 7.5], h: 12, row: 'НЭК: 7,5 мг/кг 2 раза в сутки' }),
    // Neofax: нагрузочная 15 мг/кг, далее интервал по ПКВ.
    cmp: (p) => (p.pma < 24 ? null : p.pma <= 25 ? { d: [7.5, 7.5], h: 24, load: 15, row: 'ПКВ 24–25 нед' } : p.pma <= 27 ? { d: [10, 10], h: 24, load: 15, row: 'ПКВ 26–27 нед' }
      : p.pma <= 33 ? { d: [7.5, 7.5], h: 12, load: 15, row: 'ПКВ 28–33 нед' } : p.pma <= 40 ? { d: [7.5, 7.5], h: 8, load: 15, row: 'ПКВ 34–40 нед' } : { d: [7.5, 7.5], h: 6, load: 15, row: 'ПКВ >40 нед' }) },
  { id: 'amoxclav', g: 'Антибиотики', n: 'Амоксициллин/клавуланат', doseOf: 'по амоксициллину', src: 'aAmox', dil: 'amoxclav',
    rule: () => ({ d: [25, 25], h: 12, row: 'в/в' }) },
  { id: 'colist', g: 'Антибиотики', n: 'Колистиметат (колистин)', doseOf: 'по колистину-основанию', src: 'neofax', dil: 'colist',
    rule: () => ({ d: [1.25, 2.5], h: 12, row: '2,5–5 мг/кг/сут на 2 введения (Neofax допускает 2–4 введения)' }),
    note: '1 мг колистина-основания = 30 000 МЕ = 2,4 мг колистиметата.' },
  { id: 'linez', g: 'Антибиотики', n: 'Линезолид', src: 'neofax', stock: { mgMl: 2, l: 'готовый р-р 2 мг/мл' },
    rule: (p) => (p.ga < 34 && p.age < 7 ? { d: [10, 10], h: 12, row: 'ГВ <34 нед, <7 сут' } : { d: [10, 10], h: 8, row: p.ga < 34 ? 'ГВ <34 нед, ≥7 сут' : 'ГВ ≥34 нед' }) },
  // ── Противогрибковые и противовирусные
  { id: 'fluc', g: 'Противогрибковые и противовирусные', n: 'Флуконазол (лечение)', src: 'aFluc', stock: { mgMl: 2, l: 'р-р 2 мг/мл' },
    rule: () => ({ d: [12, 12], h: 24, load: 25, row: 'лечение: нагрузочная 25 мг/кг, далее 12 мг/кг' }),
    // Neofax: нагрузочная 12–25 мг/кг; в первые дни интервал 48 ч.
    cmp: (p) => { const l = p.ga <= 29 ? 14 : 7, first = p.age <= l;
      return { d: [12, 12], h: first ? 48 : 24, row: `ГВ ${p.ga <= 29 ? '≤29' : '≥30'} нед, ${first ? '0–' + l : '>' + l} сут; нагрузочная 12–25 мг/кг` }; } },
  { id: 'flucp', g: 'Противогрибковые и противовирусные', n: 'Флуконазол (профилактика)', src: 'kzRds', stock: { mgMl: 2, l: 'р-р 2 мг/мл' },
    rule: () => ({ d: [3, 3], h: 84, row: 'профилактика: 3 мг/кг 2 раза в неделю' }) },
  { id: 'amphol', g: 'Противогрибковые и противовирусные', n: 'Амфотерицин B, липидный комплекс', src: 'idsa', stock: { mgMl: 5, l: 'конц. 5 мг/мл' },
    rule: () => ({ d: [3, 5], h: 24, row: '3–5 мг/кг 1 раз в сутки' }) },
  { id: 'ganc', g: 'Противогрибковые и противовирусные', n: 'Ганцикловир', src: 'kzCmv', dil: 'ganc',
    rule: () => ({ d: [6, 6], h: 12, row: 'ЦМВ: 6 мг/кг 2 раза в сутки' }) },
  { id: 'caf', g: 'Дыхательные стимуляторы', n: 'Кофеин цитрат', src: 'neofax', stock: { mgMl: 20, l: 'р-р 20 мг/мл' }, stockConfirmed: false,
    rule: () => ({ d: [5, 5], h: 24, load: 20, row: 'апноэ недоношенных: поддерживающая через 24 ч после нагрузочной' }),
    note: 'Neofax допускает нагрузочную 20–40 и поддерживающую 5–20 мг/кг.' },
  { id: 'phenob', g: 'Противосудорожные', n: 'Фенобарбитал', src: 'neofax',
    rule: () => ({ d: [3, 5], h: 24, load: 20, row: 'судороги: поддерживающая 3–5 мг/кг/сут в 1–2 введения, через 12 ч после нагрузочной' }),
    note: 'Если судороги продолжаются: ещё 10–20 мг/кг, всего до 40 мг/кг. При массе <1500 г нагрузочная может быть меньше 15 мг/кг.' },
  { id: 'levet', g: 'Противосудорожные', n: 'Леветирацетам', src: 'neofax', stock: { mgMl: 100, l: 'конц. 100 мг/мл (перед введением развести до ≤15 мг/мл)' }, stockConfirmed: false,
    rule: () => ({ d: [40 / 3, 20], h: 8, load: 40, row: 'судороги: поддерживающая 40–60 мг/кг/сут на 3 введения' }),
    note: 'При необходимости вторая нагрузочная 20 мг/кг.' },
  { id: 'hydro', g: 'Гормоны', n: 'Гидрокортизон (рефрактерная гипотензия)', src: 'neofax',
    rule: (p) => ({ calc: true, warn: 'Интервал выбирает врач, в лист назначений не передаётся.',
      text: `${nazTR(1, 2, p, 'мг')} однократно, далее ${nazTR(0.5, 1, p, 'мг')} ${p.ga < 35 ? 'каждые 8–12 ч (ГВ <35 нед)' : 'каждые 6–8 ч (ГВ ≥35 нед)'}` }) },
  { id: 'sild', g: 'Лёгочная гипертензия', n: 'Силденафил', src: 'neofax',
    rule: () => ({ d: [0.5, 1], h: 8, row: 'внутрь, 3 раза в сутки' }),
    note: 'В/в: 0,4 мг/кг за 3 ч, далее 1,6 мг/кг/сут (0,067 мг/кг/ч). Глубоко недоношенным — только после васкуляризации сетчатки.' },
  { id: 'fent', g: 'Седация и обезболивание', n: 'Фентанил', src: 'neofax',
    rule: (p) => ({ calc: true, warn: 'Инфузия: в лист назначений не передаётся, назначьте вручную.',
      text: `инфузия ${nazTR(0.5, 3, p, 'мкг', '/ч')}; болюс ${nazTR(0.5, 3, p, 'мкг')} за 3–5 мин, можно каждые 2–4 ч` }),
    note: 'Налоксон должен быть под рукой.' },
  { id: 'morph', g: 'Седация и обезболивание', n: 'Морфин', src: 'neofax',
    rule: (p) => ({ calc: true, warn: 'Инфузия: в лист назначений не передаётся, назначьте вручную.',
      text: `нагрузочная ${nazTR(0.025, 0.1, p, 'мг')}, далее инфузия ${nazTR(0.01, 0.01, p, 'мг', '/ч')}, не больше ${nazTR(0.05, 0.05, p, 'мг', '/ч')}` }) },
  { id: 'midaz', g: 'Седация и обезболивание', n: 'Мидазолам', src: 'neofax',
    rule: (p) => ({ calc: true, warn: 'Инфузия: в лист назначений не передаётся, назначьте вручную.',
      text: `${p.ga < 32 ? 'ГВ <32 нед: инфузия ' + nazTR(0.02, 0.03, p, 'мг', '/ч') : 'ГВ ≥32 нед: инфузия ' + nazTR(0.06, 0.06, p, 'мг', '/ч')}; нагрузочная ${nazTR(0.05, 0.2, p, 'мг')} за 2–15 мин, при неустойчивом АД лучше без неё` }),
    note: 'При массе <1500 г осторожно: риск ВЖК и ПВЛ.' },
];

// Препараты, о которых спрашивали, но дозы нет ни в одном источнике проекта (колистин и линезолид теперь по Neofax).
const NAZ_NO_SOURCE = [];

const nazPos = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;
const nazNum = (v) => { const s = String(v ?? '').trim().replace(',', '.'); if (s === '') return undefined; const x = Number(s); return Number.isFinite(x) ? x : NaN; };
const nazR = (x, k) => Math.round(x * 10 ** k) / 10 ** k;
// Разумная точность: мг — до 0,1 (<10 мг — до 0,01); мл — до 0,01.
const nazMg = (x) => nazR(x, x < 10 ? 2 : 1);
const nazMl = (x) => nazR(x, 2);

// Пациент из полей «Расчёт ПП»: масса сегодня (г), гестация (нед + дни), день жизни.
function nazPatient(v) {
  const w = nazNum(v.weight), ga = nazNum(v.ga), gad = nazNum(v.gad) ?? 0, dol = nazNum(v.dol), miss = [];
  if (!nazPos(w) || w < 300 || w > 7000) miss.push('масса сегодня (г)');
  if (!nazPos(ga) || ga < 22 || ga > 44 || !Number.isInteger(ga)) miss.push('гестация (полные недели)');
  if (!Number.isInteger(gad) || gad < 0 || gad > 6) miss.push('гестация, + дней (0–6)');
  if (!Number.isInteger(dol) || dol < 1 || dol > 365) miss.push('день жизни (1-й день — день рождения)');
  if (miss.length) return { missing: miss };
  const age = dol - 1, pmaExact = ga + (gad + age) / 7;
  return { kg: w / 1000, w, ga, gad, dol, age, pma: Math.floor(pmaExact + 1e-9), pmaD: Math.round((pmaExact - Math.floor(pmaExact + 1e-9)) * 7) };
}

const nazStock = (d) => {
  if (d.stock) return { mgMl: d.stock.mgMl, l: d.stock.l, confirmed: d.stockConfirmed !== false };
  const x = NAZ_DIL[d.dil];
  if (!x) return null;
  return { mgMl: x.mg / x.ml, l: `${x.vial} + ${x.ml} мл`, confirmed: x.confirmed };
};

// Расчёт одной схемы. perKg — выбранная разовая доза на кг (для диапазона; без выбора считается весь диапазон).
function nazDose(d, s, p, perKg) {
  // В источнике только суточная доза и диапазон интервала: разовую дозу выбирает врач, программа её не подставляет.
  if (s.text) return { row: s.text, textOnly: true, calc: !!s.calc, warn: s.warn, u: d.u || 'мг' };
  const st = nazStock(d), u = d.u || 'мг';
  const per = nazPos(perKg) && perKg >= s.d[0] - 1e-9 && perKg <= s.d[1] + 1e-9 ? [perKg, perKg] : s.d;
  const mg = per.map((x) => x * p.kg), ml = st ? mg.map((x) => x / st.mgMl) : null;
  const perDay = 24 / s.h;
  const out = { row: s.row, perKg: per, range: per[0] !== per[1], u, mg: mg.map(nazMg), h: s.h, perDay: nazR(perDay, 2),
    timesInt: Number.isInteger(perDay) ? perDay : undefined, ml: ml ? ml.map(nazMl) : null, mlDay: ml ? ml.map((x) => nazR(x * perDay, 1)) : null,
    stock: st };
  if (nazPos(s.load)) { out.loadPerKg = s.load; out.loadMg = nazMg(s.load * p.kg); out.loadMl = st ? nazMl((s.load * p.kg) / st.mgMl) : null; }
  return out;
}

// Полный расчёт препарата: основная схема и (если есть) схема при менингите.
function nazCalc(id, v, opt = {}) {
  const d = NAZ.find((x) => x.id === id);
  if (!d) return { error: 'нет такого препарата' };
  const p = v && v.kg ? v : nazPatient(v || {});
  if (p.missing) return { missing: p.missing };
  const base = nazDose(d, d.rule(p), p, opt.perKg);
  const men = d.men ? nazDose(d, d.men(p), p, opt.perKg) : null;
  const cs = d.cmp ? d.cmp(p) : null, cmp = cs ? nazDose(d, cs, p) : null;
  return { id, n: d.n, g: d.g, doseOf: d.doseOf, src: NAZ_SRC[d.src], neofax: d.src === 'neofax', note: d.note, base, men, patient: p,
    cmp, cmpSame: cmp ? nazSame(base, cmp) : true };
}

// Совпадает ли схема Neofax со схемой КП РК (доза на кг и интервал; нагрузочная — если есть в обеих).
function nazSame(a, b) {
  if (a.textOnly || b.textOnly) return a.row === b.row;
  if (b.loadPerKg !== undefined && a.loadPerKg !== b.loadPerKg) return false;  // нагрузочная есть только в Neofax или другая
  return a.perKg[0] === b.perKg[0] && a.perKg[1] === b.perKg[1] && a.h === b.h;
}
const nazF = (x, k = 2) => String(nazR(x, k)).replace('.', ',');
// «0,5–3 мкг/кг/ч (0,6–3,6 мкг/ч)» — доза на кг и на массу ребёнка, для схем без разовой дозы.
function nazTR(a, b, p, u, per = '') {
  const kg = a === b ? nazF(a, 3) : nazF(a, 3) + '–' + nazF(b, 3), t = (x) => nazF(x * p.kg, x * p.kg < 1 ? 3 : 2), tot = a === b ? t(a) : t(a) + '–' + t(b);
  return `${kg} ${u}/кг${per} (${tot} ${u}${per})`;
}
const nazRange = (a, k = 2) => (a[0] === a[1] ? nazF(a[0], k) : nazF(a[0], k) + '–' + nazF(a[1], k));
const nazEvery = (h) => (h === 84 ? '2 раза в неделю' : `каждые ${nazF(h, 0)} ч`);
// Короткая строка для врача: «50 мг/кг = 62,5 мг каждые 12 ч · 0,63 мл»
function nazLine(x) {
  if (x.textOnly) return x.calc ? x.row : x.row + ' — разовую дозу и интервал выбирает врач';
  const u = x.u === 'ЕД' ? 'ЕД' : 'мг';
  let t = '';
  if (x.loadMg !== undefined) t += `нагрузочная ${nazF(x.loadPerKg)} ${u}/кг = ${nazF(x.loadMg)} ${u}${x.loadMl !== null ? ` (${nazF(x.loadMl)} мл)` : ''}, далее `;
  t += `${nazRange(x.perKg)} ${u}/кг = ${nazRange(x.mg)} ${u} ${nazEvery(x.h)}`;
  if (x.ml) t += ` · ${nazRange(x.ml)} мл`;
  return t;
}

// Сравнение с Neofax одной строкой, без мл: «15 мг/кг = 12,8 мг каждые 36 ч (801–1200 г, <14 сут)».
function nazCmpLine(x) {
  if (x.textOnly) return x.row;
  const u = x.u === 'ЕД' ? 'ЕД' : 'мг';
  return (x.loadPerKg !== undefined ? `нагрузочная ${nazF(x.loadPerKg)} ${u}/кг, далее ` : '') + `${nazRange(x.perKg)} ${u}/кг = ${nazRange(x.mg)} ${u} ${nazEvery(x.h)} (${x.row})`;
}

if (typeof module !== 'undefined') module.exports = { NAZ, NAZ_SRC, NAZ_DIL, NAZ_NO_SOURCE, nazPatient, nazCalc, nazLine, nazCmpLine, nazStock, nazF, nazRange, nazEvery, nazSame, nazTR };
