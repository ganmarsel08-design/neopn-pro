# Набор NeoPN-synthetic-50-v1.3

Исходный `docs/synthetic-50/NeoPN-synthetic-50.json` не изменён. Версионный набор получен скриптом `tools/synthetic/make_v13_set.js`: во ВХОДЫ случаев добавлены явные значения новых обязательных полей v1.3 (`concurrentAminoglycoside`, `doseNumberKind`, `regimenContext`, `courseState`, `hypersensitivity`, `hypervitaminosis`, `priorAnaphylaxis`), эталоны и проверки не менялись и не подгонялись. Добавлено 14 новых случаев `SYN-V13-01…14` с ожиданиями из согласованных требований.

| Прогон на v1.3 | Случаев | Проверок | Расхождений |
|---|---|---|---|
| Исходный набор (без новых полей) | 50 | 213 | 15 в 8 случаях (SYN-16, 17, 18, 19, 25, 38, 40, 45) — ожидаемо: расчёт стал «неполный» без новых обязательных полей |
| Версионный набор v1.3 (с дополнениями v1.3.1) | 64 | 244 | 0 |

Файлы: `NeoPN-synthetic-50-v1.3.json`, `run-result-v1.3.json`, `run-result-original-set-on-v1.3.json`. Повтор: `node tools/synthetic/run.js <корень репозитория, абсолютный путь> <набор.json> <результат.json>`. Ни один случай не является назначением. `clinicalReady: false`.
