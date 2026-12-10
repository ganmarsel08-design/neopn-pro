# Реестр версий ядра ПП

Ядро ПП (расчёт парентерального питания) не входит в лекарственный модуль и им не вызывается. Алгоритм ядра повторно не менялся.

| Точка отсчёта | Коммит |
|---|---|
| Базовая версия ядра для независимых ревью | `ef8cd4d25b96f1a91e792bc16c02fb0817b62a03` |
| Единственное изменение ядра после базовой версии | `984e0438189c2d734a95fc0735b156393efbcd98` — D1: доза Смофлипида = цель − жир молока (решение врача 2026-12-09), только `core.js` (4 строки добавлены, 2 удалены) |
| Изменения ядра после `984e043` (в т.ч. в v1.2 — `drug-module-research-v1.2`) | нет (`git diff 984e043 HEAD` по шести файлам ядра пуст) |

Остальные пять файлов ядра (rules.js, gir-timeline.js, print-fill.js, monitor-grid.js, print-grid.js) идентичны версии `ef8cd4d`.

## SHA-256 файлов ядра в исследовательской версии лекарственного модуля

| Файл | SHA-256 |
|---|---|
| rules.js | a3e37e28af9a594dbe6645d3105d5ba1cdb05b6c4eb8fda58149ce3137fea485 |
| core.js | 9031e1c7f48d7593b5b9416b57551f7579446517c408eef5af9669da49ff2411 |
| gir-timeline.js | d78757c33ca9e8fc8382899dd7b21015f2953f59aaf55a34da275a9fc8ba9f64 |
| print-fill.js | c8fcb448887c0b89a955ae5082f4909d6dd3bd382b25d357d3d093a37b593960 |
| monitor-grid.js | 92c04ac3a4f302db6217b20af691e3574a60c7e1ce43080875f0e56dd386fc14 |
| print-grid.js | 7076682e6b136d5e3d2c810d5eaf2f3fd3b1ca2a73a0ced52d8819ada2785bff |

Проверка: `git diff ef8cd4d HEAD --stat -- rules.js core.js gir-timeline.js print-fill.js monitor-grid.js print-grid.js` показывает только `core.js`, а `git diff 984e043 HEAD` по тем же файлам пуст. Тот же результат даёт сверка с `core-pn/` в пакете.
