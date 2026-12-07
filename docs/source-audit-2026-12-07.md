# Source audit — 2026-12-07

- Kazakhstan protocol 185, 28 July 2023: official NRCHD PDF located at https://nrchd.kz/storage/documents/Клинические%20протоколы/Поток%20клинические%20протоколы/Парентеральное%20питание%20новорожденных.pdf . Cover confirms approval and 2023 revision. Secondary legal index https://prg.kz/document/?doc_id=36777732 lists it as active. Official supersession status and full table transcription still require verification; do not mark all rules verified.
- NICE NG154, published 26 February 2020: https://www.nice.org.uk/guidance/ng154/chapter/recommendations . Sections 1.3–1.5 distinguish starting PN from maintenance; 1.5.10–13 distinguish the first 48 hours and nutritional Ca:P ratio from compatibility. Sections 1.7 and 1.8 cover monitoring and transition. Candidate only, not executable rules.
- NICE 1.5.2 preterm maintenance amino acids differs from the current KZ-labelled warning threshold; do not combine the two jurisdictions. Product-specific lipid limits must be checked separately from guideline targets.
- Local preferences are not universal rules. Exact KZ product instructions, ESPGHAN/ESPEN primary texts, all table values, and compatibility evidence remain pending.

No clinical threshold changed in this PR. Input-contract hardening only: reject malformed objects and missing infusion arrays rather than silently assuming no infusions; reject nondecimal numeric strings; guard additional derived quantities against overflow. Explicit empty array is allowed. ClinicalReady remains false.
