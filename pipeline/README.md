# Content pipeline

Turns NCERT textbooks and exemplar books into a reviewed, duplicate-free question bank the API serves. Nothing reaches players until it has passed checks and review. See the [50,000-question plan](../docs/question-bank-scale.md) for source intake, curriculum coverage and database design.

```
catalog → sync → fetch → extract → (generate | hand-written candidates) → import → verify → approve/reject → build
```

Everything works offline except `catalog`, `fetch`, `generate` and `verify`, which talk to NCERT and to a model API. Run commands from `pipeline/` with Node 24:

```sh
node src/cli.mjs <command> [options]
```

## Commands

| Command | What it does |
| --- | --- |
| `catalog` | Refresh `catalog/ncert-textbooks.json` and `catalog/ncert-exemplars.json` from NCERT's live indexes. |
| `sync` | Load the taxonomy and the selected books (with a row per chapter) into the bank. Safe to re-run. |
| `fetch` | Download chapter PDFs into `.cache/pdf/` (resumes interrupted transfers; NCERT's server drops long ones). |
| `extract` | Read each PDF into running text, find the chapter title, split into ~800-word chunks (`.cache/text/`, `.cache/chunks/`). |
| `plan` | List the chunks that still need questions, with the file to read and the file to write. |
| `generate` | Ask a model to write candidates for those chunks (see "The model" below). |
| `import <file.json>... \| --all` | Validate candidates, keep out repeats, load the rest as drafts. `--approve` approves in the same step. |
| `verify` | Ask a model to answer every draft blind; answer and independent subject agreement are recorded on the question. |
| `approve` / `reject <ids>` | Review. `--verified` approves only drafts with agreement on both the answer and the subject. |
| `build` | Pack approved questions into fixed quizzes per topic (`<topic>-set-N`). |
| `coverage` | Compare approved grade, subject and topic counts with the 50,000-question target. |
| `status` | What the bank holds: questions by status, chapters, quizzes playable. |

Scoped commands accept `-s/--source <id>` and `-p/--priority core|foundation|optional`; `fetch` and `extract` also accept `-f/--force`.

## The model

`generate` and `verify` need any OpenAI-compatible chat API. The defaults are DeepSeek's, so a DeepSeek API key alone is enough:

```sh
cp pipeline/.env.example pipeline/.env   # then set LLM_API_KEY=sk-...
```

`pipeline/.env` is read for the three model keys only (`LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`) and is git-ignored; environment variables win over the file. For another provider set all three, e.g. `LLM_BASE_URL=https://api.together.xyz/v1`. `verify` can use a different model from `generate` by running it with different variables — a second opinion from a different model is worth more.

## Sources

* `catalog/selection.json` — the books in use: 36 NCERT textbooks (classes 6–12, reprints of December 2026, titles verified against the PDFs) and 11 Exemplar Problems books (science classes 6–10, physics/chemistry/biology classes 11–12). Each chapter carries a title and a topic; each book a `target` — the number of questions it should carry (1,000 for classes 6–8, 4,000 for 9–12). Only a chapter with a topic is planned for questions.
* `catalog/taxonomy.json` — 7 subjects, 53 topics; the closed set questions may be filed under.
* `catalog/resources.json` — everything that was surveyed while gathering free material, with licences and how the pipeline may use it (see `docs/content-sources.md`).

## Volume: what the text can carry

`plan` turns each book's `target` into a density — its words spread over the target — and never asks a model for more than one question per 50 words of text (`questionFloor` in `src/generate.mjs`), because past that point questions become rewordings the dedupe step would flag. The text currently held (512 chapters, ~2.0 million words) carries about **38,800 grounded questions**; `plan` prints every book that falls short of its target and by how much, which is the honest list of where more *text* — not more prompting — would add questions.

NCERT's books are copyrighted and free to download. The pipeline therefore never stores textbook text in the bank: questions and explanations are written in its own words, and a short quote from the source is kept only as internal evidence (`excerpt`), never sent to clients. PDFs and extracted text live in git-ignored `.cache/`. Question pools published by others (NCERT's exemplar answer keys, UPSC papers, practice sites) are never copied — see `docs/content-sources.md` for what each licence allows.

## Checks a question must pass

`import` runs every candidate through `src/validate.mjs`: four distinct options, answer among them, an unambiguous key, prompt 15–700 characters, an explanation, a topic from the taxonomy, and — while the source chunk is on the machine — an `excerpt` that appears verbatim in the source text (the grounding check). Repeats are removed by hashing: `wording_hash` (stem plus options, normalised so punctuation, quotes and capitalisation cannot sneak a duplicate past) and `answer_hash` (stem plus correct option) are UNIQUE in the database, so the same question cannot exist twice even across imports and engines. Near-identical wording (same meaning, rephrased) is allowed by design and flagged (`near_duplicate_of`) for review.

## Data flow and status

Questions enter as `draft`, become `approved` or `rejected` in review, and only fully approved quizzes are playable — the API refuses a quiz the moment one of its questions is rejected. Every import/verify/build run is recorded in `pipeline_runs`, which `status` summarises.

## Where things live

* `.cache/` (git-ignored): downloaded PDFs, extracted text, chunk files.
* `out/` (committed): candidate files, one per chunk, with the model's questions.
* `backend/data/quiz.sqlite` (default target): the bank the API reads. Set `DATABASE_URL` to write to PostgreSQL instead — the same schema runs on both.
