# Competitive-exam question bank

The expansion target is 60,000 additional playable English-language questions. The existing school bank stays available through the class and book filters. Competitive collections use the publisher's subject and topic and have no school class. Every question carries its four original options, published answer, explanation and source link. A dated current-affairs question also carries the date or month of its quiz.

## Run the expansion

With the OpenCode settings in `pipeline/.env`, run `node pipeline/imports/expand_competitive_bank.mjs` from the repository root. It collects the publishers, imports available records, checks the sample, estimates difficulty, replaces held questions, audits the final bank and builds topic sets. Add `--cached` to reuse saved pages. Add `--plan` to report candidate counts without writing to the database or calling the model.

## Collect and select

From the repository root, run the following with Python 3, requests and lxml installed.

```sh
python3 pipeline/imports/collect_examveda.py
python3 pipeline/imports/collect_gktoday.py
python3 pipeline/imports/collect_daily_gk.py
python3 pipeline/imports/collect_testbook.py
node pipeline/imports/competitive-bank.mjs --plan
node pipeline/imports/competitive-bank.mjs
```

The collectors follow publisher subject indexes, pagination and sitemaps. They cache parsed pages under `pipeline/.cache/competitive/`. Keep that cache with the database for source reconciliation. The plan reports available candidates by subject before database deduplication. The importer takes turns across subjects, skipping published items already saved and repeated question-and-answer pairs. Smaller subjects contribute what they have. The loader stops at the playable target and can be rerun after review.

## Review and package

Set the OpenCode chat-completion credentials in `pipeline/.env`. The database defaults to `backend/data/quiz.sqlite` and can be selected explicitly with `DB_PATH`. Run review against the same database as the import.

```sh
node pipeline/imports/sample_competitive_keys.mjs
node pipeline/imports/rate_school_bank.mjs --competitive
node pipeline/imports/competitive-bank.mjs
```

The sample covers up to four publisher questions per subject. The model sees the stem and choices without the key. A disagreement or uncertain answer places that item in draft for review. Difficulty estimates are relative to an exam candidate in the subject. Incomplete or ambiguous questions flagged during rating also move to draft. Repeat the rating and import commands until every playable item has a difficulty and the importer adds zero. The importer retains held items and selects replacements.

```sh
node pipeline/imports/audit_competitive_bank.mjs
node pipeline/src/cli.mjs build
```

The audit reconciles every playable expansion record against a cached source occurrence and checks its prompt, options, answer, explanation, provenance, taxonomy and duplicate fingerprints. Source agreement measures transcription fidelity. The independent sample provides a separate check on answer quality. The build creates fixed topic sets from eligible questions. Students can also select a topic and choose their own question count from the full available pool.

## Delivered on 7 December 2026

The local bank gained 60,000 playable questions across 1,249 topics. The app now serves 70,668 questions. The build created 5,990 fixed topic sets. Every expansion question has a publisher explanation, source locator and estimated difficulty. The blind review checked 108 questions and held 23 disagreements or uncertain answers.

| Subject | Added MCQs | Topics |
| --- | ---: | ---: |
| Current Affairs | 9,652 | 116 |
| Indian States and Union Territories | 7,742 | 29 |
| English | 7,584 | 19 |
| Agriculture | 4,383 | 44 |
| Geography | 3,952 | 38 |
| History | 3,879 | 82 |
| Commerce and Accounting | 3,532 | 65 |
| General Science | 3,277 | 4 |
| Business Management | 3,055 | 133 |
| General Knowledge | 1,995 | 9 |
| Mechanical Engineering | 1,975 | 18 |
| Logical Reasoning | 1,700 | 38 |
| Polity | 1,264 | 59 |
| Environment | 1,025 | 84 |
| Computer Fundamentals | 934 | 10 |
| Quantitative Aptitude | 917 | 39 |
| Education and Teaching | 797 | 179 |
| Sports | 622 | 1 |
| Economy | 529 | 125 |
| Art & Culture | 503 | 10 |
| Civil Engineering | 192 | 22 |
| Law | 152 | 32 |
| Psychology | 116 | 30 |
| Electrical Engineering | 88 | 33 |
| Sociology | 83 | 20 |
| Journalism and Communication | 52 | 10 |
