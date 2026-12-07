# The question bank: schema, dedupe rules, API behaviour

How the bank stores questions and what guarantees it makes about them. The pipeline that fills it is described in `pipeline/README.md`; the sources and their licences in `docs/content-sources.md`.

## Schema (backend/src/schema.sql, shared by SQLite and PostgreSQL)

One schema file drives both engines: SQLite gets `STRICT` tables via a rewrite, Postgres gets `$n` placeholders instead of `?`. All tables are `CREATE ... IF NOT EXISTS`, so startup migrations are a no-op.

New tables alongside the existing profiles/rooms/answers:

* `subjects`, `topics` — the taxonomy (7 subjects, 53 topics), synced from `pipeline/catalog/taxonomy.json`. Topic ids are stable slugs (`parliament`, `money-and-banking`, …); eight are "starter" topics that mirror the seeded quizzes.
* `sources` — every book in use (kind `textbook` or `exemplar`), with NCERT code, class, priority, licence and the `reuse` class.
* `chapters` — one row per chapter of every source: number, title, topic, URL, page count, word count, status (`identified → fetched → extracted`, or `failed` with the error).
* `questions` — the bank. `context` + `prompt` + `options` (JSON array of 4) + `answer` (index) + `explanation`, classified by `subject_id`, `topic_id`, `difficulty`, `tags`; grounded by `source_id`, `chapter_id`, `locator` (page), `paper` and `paper_year` (which question paper and year, for imported previous-year questions) and `excerpt` (a short verbatim quote, internal only — never sent to clients); traceable by `origin` (`curated` for the seed, `generated` otherwise), `origin_key` and `wording_hash`/`answer_hash`; reviewable by `status` (`draft`/`approved`/`rejected`), `review_note`, `near_duplicate_of` and `verification` (blind-answer check JSON).
* `quizzes` + `quiz_questions` — fixed question sets per topic (`parliament-set-1`, ordered easy→hard). Built quizzes are never modified once created.
* `pipeline_runs` — one row per import/verify/generate run, for the `status` report.

## The no-exact-duplicate guarantee

The requirement: two questions may share a meaning but never the same working. Enforced twice, in `backend/src/wording.js` and by the database:

1. **Normalisation.** NFKC, lower-case, typographic quotes and dashes folded, thousands separators removed, punctuation to spaces. Two wordings that differ only in such furniture normalise to the same string.
2. **Two hashes, both UNIQUE.** `wording_hash` = sha256 over context + prompt + **sorted** normalised options (so option order cannot smuggle a duplicate), `answer_hash` = sha256 over context + prompt + the correct option's text (so the same stem with the same key but different distractors is caught too). A duplicate insert fails at the database level, in any engine, even across separate imports.
3. **Paraphrases are allowed and flagged.** Content-word Jaccard ≥ 0.65 marks the pair (`near_duplicate_of`); it stays in the bank for a human to look at.

Import order of checks: validate → topic → clash → unchanged no-op → near-flag → insert or revise (a revised question returns to `draft`).

## How the API consumes it

* `backend/src/content.js` seeds the starter pack (8 quizzes / 32 questions, `origin: 'curated'`, `approved`) at startup and caches the catalog views; the catalog endpoints read from it.
* `loadQuiz(db, id)` builds a quiz's JSON **inside the room-creation transaction** and returns null unless every one of its questions is `approved` — a single rejection takes the quiz out of play (`404` on quiz/room endpoints), so players never see a half-reviewed set.
* Serving a question merges `context` and `prompt` for clients that only render one field; the `excerpt` never leaves the server.
* The frontend fetches quiz summaries one page at a time. The library filters by subject or topic, and the room and solo pickers also support searching for quiz titles.

## Serving a 100,000-question bank

Use PostgreSQL as the source of truth for published questions, answer keys, quiz membership, and review status. Quiz creation reads one fixed set and takes a snapshot. Scoring and leaderboards use exact answer keys and recorded scores. The request path has no model calls.

If learners need to find questions using keywords, add PostgreSQL full-text search over approved content. Add retrieval-augmented generation only for a separate feature that needs it, such as a tutor that cites approved source passages. Keep generated material in the review pipeline before it reaches a quiz.

## Test coverage

`backend/test/` (21 tests) and `pipeline/test/` (13 tests) run against SQLite and PostgreSQL on every change: dedupe unit tests; end-to-end import → dedupe → review → build → API-serving, including a rejection removing a quiz from play; generation against a mock model server; blind verification; and the catalogue parsers against fixtures of NCERT's real pages.
