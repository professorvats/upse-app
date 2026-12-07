# Content pipeline

Turns selected NCERT textbooks, exemplar books and approved third-party PDFs into questions for the API. See the [50,000-question plan](../docs/question-bank-scale.md) for source intake and curriculum coverage.

```
catalog → sync → fetch → extract → (generate | hand-written candidates) → import → verify → approve/reject → build
```

Everything works offline except `catalog`, `fetch`, `generate` and `verify`, which talk to NCERT and to a model API. Run commands from `pipeline/` with Node 24:

```sh
node src/cli.mjs <command> [options]
```

## Import published questions

Use `web-import` to collect existing questions without a model. The importer keeps the source wording, answer key and attribution. It checks the question format and deduplicates against the whole bank. Approved questions appear in the library under their subject and source.

```sh
node pipeline/src/cli.mjs web-import --publish
node pipeline/src/cli.mjs web-import --source opentdb-history --limit 20
```

The catalog includes the [USGS Groundwater Quiz](https://www.usgs.gov/water-science-school/science/groundwater-truefalse-quiz), the [USGS Water Properties Quiz](https://www.usgs.gov/water-science-school/science/water-properties-truefalse-quiz), and [Open Trivia Database](https://opentdb.com/api_config.php) Geography and History. `--publish` approves the USGS questions with their official keys. The community questions stay as drafts until someone checks the answer and approves the question ID. The app displays the source and license during play and links to the source in the answer review. Open Trivia Database content remains CC BY-SA 4.0.

Add new quiz sources only after confirming that their publisher permits republication of the questions and keys. An NCERT topic match does not establish the rights on another publisher's quiz, and imported questions keep their own source rather than carrying an NCERT class or book label.

## Class 6–12 publisher collection

The school-bank adapters collect chapter-indexed questions from Learn Insta and solved NEET/AIPMT papers from NEET Coaching and NCERT Prep. Reuse for these collections is recorded under the quiz app publisher agreement confirmed by the owner. The school adapters preserve the printed options and the answer key, and skip items that depend on unavailable figures. NCERT Prep supplies earlier papers through 2005. NEET Coaching supplies later papers. Each question links to its source collection, chapter and question locator. Exam questions also carry the paper and year.

Run these from the repository root. The collectors use Python with `requests` and `beautifulsoup4`. OpenCode Go credentials and model settings are loaded by the pipeline from its private environment.

```sh
python3 pipeline/imports/collect_learninsta.py
python3 pipeline/imports/collect_neet.py
python3 pipeline/imports/collect_ncertprep.py
node pipeline/imports/check_school_keys.mjs
node pipeline/imports/load_school_bank.mjs
node pipeline/imports/rate_school_bank.mjs
node pipeline/imports/audit_school_bank.mjs
```

The first three commands cache publisher pages and extracted records under `pipeline/.cache/`. The answer-checking command spends model tokens on questions missing an adequate explanation. It hides the published key from the model and processes higher grades first. A question passes when its answer matches the key, its explanation is present and its four options pass structural validation. Publisher-supplied solutions retain their wording. Difficulty ratings are estimates relative to the class. The rating step places questions it flags as incomplete or ambiguous into the draft queue. Rerunning the loader preserves existing ratings and review decisions.

The audit reconciles every newly approved row with its cached publisher wording, options, key, explanation, class, chapter and exam reference. It reports the playable total and grade distribution from the same eligibility rule as the app. All database commands use local SQLite by default and honor `DATABASE_URL` when explicitly set.

## Commands

| Command | What it does |
| --- | --- |
| `web-import [--source id]... [--limit 20] [--publish]` | Import existing questions and official answer keys from supported web sources. |
| `run [--source id]... [--limit 20] [--chapter-limit 30] [--verify-limit 400] [--publish]` | Run a bounded batch from download through verification, optionally publishing questions that pass every automatic check. |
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
| `coverage` | Compare approved grade, subject, topic and book counts with the 50,000-question target. |
| `status` | What the bank holds: questions by status, chapters, quizzes playable. |

Scoped commands accept `-s/--source <id>` and `-p/--priority core|foundation|optional`; `fetch` and `extract` also accept `-f/--force`.

## Unattended batches

From the repository root, run a batch against the local bank, or set `DATABASE_URL` in the job environment to target the API's PostgreSQL bank.

```sh
node pipeline/src/cli.mjs run --limit 20
node pipeline/src/cli.mjs run --limit 20 --publish
node pipeline/src/cli.mjs coverage
```

The first form stages verified drafts. The second approves grounded, non-duplicate drafts when the verifier agrees on the answer and subject with high confidence. Approved questions are available to the topic-based library as soon as they are approved. The last stage also builds fixed sets for the published-quiz endpoints. Reserve `--publish` for an environment where model-verified publication is enabled.

Use one recurring job against the bank, with a persistent `pipeline/.cache` directory. Each invocation spreads downloads and generation across books and prioritises books with fewer questions in the pipeline. It reuses completed candidates, retries unfinished steps, and exits nonzero on partial download, extraction, generation or verification failure. A job can focus on individual book IDs with repeated `--source` options.

Use `run --chapter-limit 0 --limit 0` to resume importing and verifying cached candidates without starting new downloads or generation.

## The model

`generate` and `verify` need any OpenAI-compatible chat API. The defaults are DeepSeek's, so a DeepSeek API key alone is enough:

```sh
cp pipeline/.env.example pipeline/.env   # then set LLM_API_KEY=sk-...
```

`pipeline/.env` supplies model settings. Environment variables take precedence. Set `LLM_API_KEY`, `LLM_BASE_URL` and `LLM_MODEL` for a provider other than the default. For an independent verifier, set `LLM_VERIFY_MODEL` and optionally `LLM_VERIFY_BASE_URL` and `LLM_VERIFY_API_KEY`.

For [OpenCode Go](https://opencode.ai/docs/console/go/), use `https://opencode.ai/inference/go/v1` with `deepseek-v4.1-flash` for generation and `hy4-flash` for verification.

## Sources

* `catalog/selection.json` lists selected NCERT textbooks, including maths for classes 6–12, and Exemplar Problems books. A chapter must have a mapped topic before the runner generates questions.
* `catalog/licensed-books.json` lists approved third-party materials, starting with the U.S. Geological Survey's public-domain water-cycle resource. Each entry supplies rights evidence and direct chapter URLs.
* `catalog/taxonomy.json` lists the subjects and topics available for classification.
* `catalog/resources.json` — everything that was surveyed while gathering free material, with licences and how the pipeline may use it (see `docs/content-sources.md`).

## Volume: what the text can carry

`plan` turns each book's `target` into a density by spreading the target across its extracted words. The planner reports each book's projection and any shortfall based on the current cache.

NCERT's books are copyrighted and free to download. The pipeline therefore never stores textbook text in the bank: questions and explanations are written in its own words, and a short quote from the source is kept only as internal evidence (`excerpt`), never sent to clients. PDFs and extracted text live in git-ignored `.cache/`. Question pools published by others (NCERT's exemplar answer keys, UPSC papers, practice sites) are never copied — see `docs/content-sources.md` for what each licence allows.

## Checks a question must pass

`import` runs every candidate through `src/validate.mjs`: four distinct options, answer among them, an unambiguous key, prompt 15–700 characters, an explanation, a topic from the taxonomy, and — while the source chunk is on the machine — an `excerpt` that appears verbatim in the source text (the grounding check). Repeats are removed by hashing: `wording_hash` (stem plus options, normalised so punctuation, quotes and capitalisation cannot sneak a duplicate past) and `answer_hash` (stem plus correct option) are UNIQUE in the database, so the same question cannot exist twice even across imports and engines. Near-identical wording (same meaning, rephrased) is allowed by design and flagged (`near_duplicate_of`) for review.

## Data flow and status

Questions enter as `draft`, become `approved` or `rejected` in review, and only fully approved quizzes are playable — the API refuses a quiz the moment one of its questions is rejected. Every import/verify/build run is recorded in `pipeline_runs`, which `status` summarises.

## Where things live

* `.cache/` holds downloaded PDFs, extracted chunks and candidates from `run`.
* `out/` holds candidate files made with the standalone `generate` command.
* `backend/data/quiz.sqlite` (default target): the bank the API reads. Set `DATABASE_URL` to write to PostgreSQL instead — the same schema runs on both.

For the 60,000-question competitive-exam expansion, see the [publisher collection and review workflow](imports/competitive-bank.md).
