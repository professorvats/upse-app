# Content sources: what is free, what is usable

The survey behind `pipeline/catalog/resources.json` (December 2026). The goal was a 5,000+ question UPSC-preparation bank grounded in class 6–12 NCERT, using only material that is free to obtain and clear to use.

## The decision in one paragraph

NCERT's books are free to download but copyrighted, and NCERT has said it will act against commercial reproduction of its content. UPSC's question papers carry no reuse licence, and no openly licensed NCERT/UPSC question dataset exists. So the bank is **generated, not copied**: the pipeline reads the books, and every question and explanation is written in our own words, with a short verbatim quote stored only as internal evidence. Reading a free book and writing an original question about its facts needs nobody's permission — facts are not copyrightable — which is why generation can scale freely. Copying cannot: ready-made question pools (NCERT's exemplar MCQs, UPSC papers, free practice sites) are other parties' published content, and none states a licence that allows reuse.

## What was verified, from the primary sources

**NCERT textbooks** (`ncert.nic.in/textbook.php`) — the primary source. 341 titles for classes 1–12; classes 6–9 use the new NCF-SE 2023 series (Curiosity, Exploring Society, Understanding Society, Exploration), classes 10–12 the rationalised 2023–24 editions, which dropped chapters and renumbered the rest (older chapter lists found online are wrong for 20+ books; the pipeline's titles were verified against the running heads and opening pages of the actual PDFs). Every chapter is a single PDF with a real text layer — no OCR needed. Two technical wrinkles, both handled in `pipeline/src/http.mjs`: the server uses a root certificate newer than Node's trust store (a cross-signed "ISRG Root YE" is pinned, verification stays on), and long transfers are cut short (the fetcher resumes with Range requests). Copyright: every book's notice reserves all rights; NCERT's press release of 7 April 2024 warns against publishing NCERT content commercially without permission and requires a proposal to its Publication Division to use the NCERT name. **→ read and rephrase; permission for the name was not sought and would be needed for a commercial launch.**

**NCERT Exemplar Problems** (`ncert.nic.in/exemplar-problems.php`) — ready-made exam-style MCQs with answers, one PDF per chapter: Mathematics and Science for classes 6–10, Physics/Chemistry/Biology/Mathematics for 11–12 (548 chapter PDFs; 18 English books). Eleven of them are wired into the pipeline (`catalog/ncert-exemplars.json`, kind `exemplar`): the five English Science books for classes 6–10 and the six Physics/Chemistry/Biology books for 11–12 — 198 chapters, the richest free exam-question material NCERT publishes. The exemplars' own questions are NCERT's copyright, so the pipeline reads them and writes original questions in its own words; it does not import the exemplars' MCQs verbatim, and their answer-key/model-answer PDFs are excluded. The Mathematics exemplars are outside the current taxonomy (a CSAT-numeracy subject would bring them in) and are not selected. **→ read and rephrase, same as textbooks.**

**UPSC previous-year papers** (`upsc.gov.in`) — Prelims General Studies Paper I for 2016–2026 live under `/exam-documents/question-papers/` (older ones under `/archived-exam-documents/`, keys under `/exam-documents/answer-keys/`). The site 403s non-browser clients and the paper list is embedded in page data rather than linked files; most papers are 6–34 MB scans that would need OCR. About 1,100 questions in all. The footer claims only "website content owned and managed by UPSC" — no reuse terms. **→ reference only; an import adapter was deliberately not built.**

**Datasets** — searched Hugging Face for NCERT/UPSC question data (`ncert`, `upsc`, `ncert mcq`, `civil services`, `ssc cgl`, …). Nothing openly licensed turned up: `goenkalokesh/NCERT_MCQs` is small, undocumented and unlicensed; `geekyrakshit/indian-exam-questions` is entrance-exam material; the rest are unlicensed copies of textbook text. **→ reference only.**

**Third-party MCQ books and coaching PDFs** — checked at source after a web sweep (December 2026). The prominent SlideShare/Scribd item "21000 MCQs General Studies NCERT Subjectwise" turned out to be an unauthorised upload of a commercial book in print (*Objective General Studies*, Marksman Prakashan, ₹555, © the author, explicit no-reproduction notice); most "free MCQ PDF" uploads there are pirated scans of coaching books. Portals such as IASExamPortal, Drishti IAS, Testbook, AFEIAS and Chahal Academy offer papers and MCQ PDFs free to *study*, with copyright retained and no reuse licence. **→ none of this may be downloaded, OCR'd or extracted into the bank; recorded as reference-only in `resources.json`.**

**Platforms** — DIKSHA (Ministry of Education/NCERT) and e-Pathshala host NCERT books and practice questions; DIKSHA's terms could not be read from its script-rendered site, so it is treated as not reusable until confirmed. Free practice sites (GKToday, Examveda, IndiaBix, ClearIAS, Jagran Josh, Adda247, Testbook, PhysicsWallah, …) publish large pools with answers and explanations, useful only as a style reference; none states an open licence and their terms were not reviewed. **→ nothing may be scraped or copied from them.**

## What actually happened

The owner asked in December 2026 for these pools to be imported anyway. They now sit in the bank as
`origin = 'imported'` rows with `paper`/`paper_year` provenance (see `docs/content-imports.md`), which
contradicts the reference-only conclusion above. They can be removed with three deletes; do that before
anything is published commercially.

## How this maps to the pipeline

| Source | In the bank | Where |
| --- | --- | --- |
| 36 NCERT textbooks (6–12) | questions generated from their text | `selection.json`, kind `textbook` |
| 11 exemplar books (science 6–10, PCB 11–12) | questions generated from their text | `selection.json`, kind `exemplar` |
| UPSC papers, datasets, platforms | nothing copied | `resources.json`, reuse `reference` |

## Open risks

1. **NCERT permission.** Rephrased questions are not reproduction of the books, but a commercial product that presents itself as "based on NCERT" should either obtain NCERT's permission (secy.ncert@nic.in per the press release) or describe itself without the NCERT name. This is a legal judgement, not an engineering one.
2. **Volume is bounded by text, not effort.** At the densest rate the pipeline asks of a model (one question per 50 words, below which questions become rewordings), the current 512 chapters carry ~38,800 questions. Targets above what a book's text can ground show up as shortfalls in `plan`; the fix is more source text (the unselected Mathematics exemplars, Hindi editions), not harder prompting or copying from other sites.
3. **UPSC papers** remain the strongest complement for real exam style; if their legal status is ever clarified, an OCR-plus-import path is sketched in `resources.json`.
4. **Coverage by subject.** With exemplars included, General Science has the deepest base (classes 6–10 exemplars + 6–12 textbooks + PCB exemplars 11–12); Polity, History, Geography and Economy rest on the textbooks alone, which is still 40–50 chapters each.
