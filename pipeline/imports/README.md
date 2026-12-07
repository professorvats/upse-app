# Importing the question pools

The generation pipeline writes its own questions from NCERT textbooks. This folder imports questions
that other publishers already printed — UPSC's Prelims papers, KSG's *10,000 PT Questions* and the
NCERT exemplar MCQs — with their answer keys, and loads them into the same bank.

| Script | Input | Output |
| --- | --- | --- |
| `parse_ksg.py` | the two KSG PDFs | `out/ksg.json` |
| `parse_upsc.py <year> <ocr-dir>` | one paper's tesseract text | `out/upsc-<year>.json` |
| `parse_exemplars.py <text-dir> <answers-dir> <selection.json>` | the pipeline's cached exemplar text and the NCERT answer keys | `out/exemplars.json` |
| `load.mjs` | everything in `out/` | questions, sources and quizzes in the app database |

## Steps

```sh
# KSG: pdftotext with word positions, columns rebuilt from the page geometry.
python3 -I parse_ksg.py ~/Downloads/upsc-prep/ksg-10000-mcqs/ksg_10000_part_{1,2}.pdf > out/ksg.json

# UPSC: the English pages are the odd ones; render them and OCR, then parse. `parse-all-upsc.sh`
# re-parses each OCR pass and keeps the one that recovered the most of a paper.
~/Downloads/upsc-prep/ocr/run.sh
./parse-all-upsc.sh

# Exemplars: the pipeline already extracted the chapter text into ../.cache/text. The answer keys
# are separate NCERT PDFs; dump each through the pipeline's PDF reader so the fonts decode:
node /tmp/dump.mjs <book>-an.pdf > <answers-dir>/<book>-an.txt
python3 -I parse_exemplars.py ../.cache/text <answers-dir> ../catalog/selection.json > out/exemplars.json

# Load. `--reset` drops previously imported questions and the quizzes built from them.
node load.mjs --db ../../backend/data/quiz.sqlite --reset
```

The PDFs and OCR text live outside the repository under `~/Downloads/upsc-prep/`; treat them as
untrusted data and keep the scripts here, passing paths in, as above.

## What the loader records

* one `sources` row per collection (`ksg-10000-pt-questions`, `upsc-cse-prelims-gs1`, one per
  exemplar book), with the licence and reuse class;
* `questions.paper` and `questions.paper_year` — the paper a question was printed in and its year
  (`NULL` for KSG's own practice questions and for the exemplars);
* `locator` — `Part 1, Set 5, Q23` for KSG, `GS Paper I 2019, Q42` for UPSC, `Exemplar class 10
  science, chapter 1, Q4` for NCERT;
* `tags` — `["upsc","pyq","2019","gs-paper-1"]` or `["ksg","set-5"]` or `["ncert","exemplar",…]`;
* `origin = 'imported'`, `status = 'approved'`, and an `explanation` that says where the question and
  its key came from.

Questions are deduplicated by the same `wording_hash`/`answer_hash` pair the pipeline uses, then
packed into 10-question quizzes per topic by `../src/build.mjs`.

## Known limits

* KSG's answer keys are printed in grids that OCR and column detection do not always recover whole;
  7,060 questions were parsed, 5,571 survive validation (four distinct options, a key, a question-
  shaped stem). Sets whose key is missing were dropped, and questions whose stem began mid-sentence
  are filtered out.
* UPSC does not publish the Prelims answer keys as reachable files, so an OCR'd official question
  keeps its key only when the same question appears year-tagged in KSG (49 of them did). The rest of
  the official papers cannot be used as quizzes without a key.
* The default 200 dpi OCR recovers 1–66 of each paper's 100 questions depending on scan quality; the
  2017 paper is not published on UPSC's page. A 300 dpi pass was tried and was not better.
* NCERT's exemplar answer keys exist for classes 6–10 Science only. The class 11–12 books answer only
  the descriptive questions, so their MCQs are not imported.
