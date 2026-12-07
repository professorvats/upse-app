# The imported question pools

Besides the generated bank, the database now carries questions that were already in print: UPSC's
Prelims papers, KSG's *10,000 PT Questions*, and the NCERT exemplar MCQs. `pipeline/imports/` has the
parsers and the loader; this page records what is in the bank, how a row is traced back to its source, and
where the limits are.

## What was loaded

| Source | In the bank | From |
| --- | --- | --- |
| KSG, *10,000 PT Questions* | 5,571 questions, of which 1,153 carry a previous-year tag | the publisher's free two-part PDF |
| UPSC Civil Services Prelims GS Paper I | 42 OCR'd questions (2016, 2018–2021) | upsc.gov.in scans |
| NCERT Exemplar Science, classes 6–10 | 857 multiple-choice questions | the five exemplar books and NCERT's answer keys |
| **Total** | **6,530 questions** (including the 32 starter questions) | |

That is 649 new 10-question quizzes across 60 topics, packed the same way the generation pipeline packs
its own questions. Previous-year coverage runs from 1995 to 2021, thickest in 2012–2020; 2017 comes from
KSG's year tags because UPSC's page does not list that paper.

## The provenance fields

Two columns were added to `questions` (see `backend/src/schema.sql`; existing databases are migrated at
startup):

* `paper` — the paper the question was printed in, e.g. `UPSC CSE Prelims GS Paper I`; `NULL` for KSG's
  own practice questions and for exemplars.
* `paper_year` — the year of that paper; `NULL` when it is not from a paper.

The rest of the trail is unchanged: `source_id` points at the collection row (KSG, the 2020 paper, a
named exemplar book), `locator` gives the position inside it (`Part 1, Set 5, Q23`, `GS Paper I 2019,
Q42`, `Exemplar class 10 science, chapter 1, Q4`), `tags` repeats the same facts as JSON, and
`origin = 'imported'` separates these rows from generated and curated ones. To pull a paper's questions:

```sql
SELECT prompt FROM questions
WHERE paper = 'UPSC CSE Prelims GS Paper I' AND paper_year = 2019 AND status = 'approved';
```

## Where the answer keys come from

* **NCERT exemplars** — NCERT's own answer-key PDFs, one per book. The MCQs in a chapter are numbered
  1..n and the key lists those numbers, so the pairing is exact.
* **KSG** — the answer grid printed at the end of each test, matched to the question numbers.
* **UPSC papers** — UPSC does not publish the Prelims keys in a file reachable without JavaScript, so an
  OCR'd official question keeps its key only when KSG also prints that question with a year tag. 49 were
  matched; the remaining OCR'd questions would need the official key to be usable as quizzes and are
  therefore left out.

## Known gaps

* KSG's 7,060 parsed questions include sets whose key grid did not survive OCR; those sets are dropped
  rather than guessed. A question whose stem starts mid-sentence (the scan lost its first line) is
  filtered out too.
* The UPSC scans are 200 dpi OCR; between 1 and 66 of each paper's 100 English questions survive the
  parser depending on print quality. Hindi pages are not parsed.
* Exemplar MCQs beyond class 10 are absent because the class 11–12 books' answer chapters answer only the
  descriptive questions; there is no printed MCQ key to pair them with.
* Classification into the 53-topic taxonomy is by keyword. A question whose words match no topic is not
  imported; 935 KSG and 7 UPSC questions were left out that way.

## Licence position — read this before publishing

`docs/content-sources.md` treats all of these pools as **reference only**: UPSC and NCERT content is
copyrighted with no reuse licence, and the project's rule was to generate original questions and copy
nothing. Loading them into the bank — as requested — breaks that rule. The rows are marked
`origin = 'imported'` and are easy to remove:

```sql
DELETE FROM quiz_questions WHERE quiz_id IN (SELECT id FROM quizzes WHERE origin = 'built');
DELETE FROM quizzes WHERE origin = 'built';
DELETE FROM questions WHERE origin = 'imported';
```

KSG's book is free to download but its licence does not allow redistribution; NCERT requires permission
to present content as NCERT-based; UPSC's pages carry no reuse terms. Treat this bank as a private study
tool unless permission is obtained.
