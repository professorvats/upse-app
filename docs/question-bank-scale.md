# Building a 50,000-question Class 6–12 bank

Count 50,000 distinct **approved** English MCQs mapped to the Class 6–12 curriculum. Track coverage by grade, subject and topic with `node pipeline/src/cli.mjs coverage`. The initial allocation is 5,000 per grade for Classes 6–8, 7,500 per grade for Classes 9–10 and 10,000 per grade for Classes 11–12. Adjust topic targets after mapping syllabus units. Preserve a separate UPSC collection and use secondary mappings for topics shared with it.

## Sources and ingestion

| Source | Intake decision |
|---|---|
| NCERT textbooks and Exemplars | Use the syllabus and chapter structure to plan coverage. Commission original questions from independently usable facts and learning objectives. Record explicit permission before incorporating protected material into commercial content. [NCERT notice](https://www.ncert.nic.in/pdf/announcement/notices/Press_Release_Copyright_Infringement-NCERT.pdf) |
| Siyavula unbranded editions | Prioritise English CC BY maths and science editions, track the exact edition and attribution, and map each chapter to the Indian syllabus. The publisher lists some adaptable editions as EPUB. Slice and convert permitted chapters to PDF for the current PDF extractor. Verify each edition and any third-party material separately. [Publisher catalogue](https://www.siyavula.com/read) |
| DIKSHA | Discover supplementary material. Review the contributor's licence for the specific asset and keep the licence URL alongside the source. [CIET platform overview](https://ciet.ncert.gov.in/initiative/diksha?lang=en) |
| OpenStax and CK-12 | Review scope and teaching methods. The cited terms restrict commercial use. Use material in the paid product only under a compatible edition licence or explicit permission. [OpenStax](https://help.openstax.org/s/article/Openstax-textbook-licensing-and-customization) · [CK-12](https://help.ck12.org/hc/en-us/articles/53032403416219-Can-I-Use-CK-12-Content-to-Make-Money) |
| Competitor books, test series and websites | Benchmark curriculum coverage, question formats and difficulty. Import their questions or scan copies into the production pipeline when the publisher grants reuse and commercial adaptation rights for that edition. Obtain books from the publisher or authorised distributor. |

The third-party intake manifest is `pipeline/catalog/licensed-books.json`. Each entry requires a stable ID, title, publisher, edition, grade, catalogue URL, rights identifier and evidence URL. Supply sequential chapters with `number`, `title`, `topic` and `url`. Use CC0, CC BY or documented written permission. Attach credits at publication before shipping adapted content. The legacy NCERT catalogue remains separate.

1. Register the edition and chapter-to-topic mapping. Run `sync` and fetch approved chapter files. Keep source files outside Git.
2. Try native PDF extraction first. For authorised scans, run OCRmyPDF with the appropriate Tesseract language before extraction. Check page order and headings against the scan. Manually transcribe formulas, maps and tables when recognition is unreliable. Retain an edition hash, page number and chunk locator for each usable passage. HTML and EPUB inputs can be converted into per-chapter PDFs until native adapters are added.
3. Generate original stems, plausible distractors, one correct option and an explanation tied to the exact passage. Use one learning objective per item. Run structural validation, exact and near-duplicate checks, and independent blind verification. Review questions with disagreements, ambiguous explanations, risky licensing or borderline subject classification. For bulk imports, stage candidates as drafts and record review samples per batch before publication.
4. Publish in independent batches. Start with 500 approved items spanning each grade, then widen to 5,000 across all target subjects before scaling to 50,000. At 75% approved yield, roughly 66,700 drafts would be needed. Recalculate using the measured pilot yield and fill grade/subject gaps before generating more from already saturated chapters.

## Relational model

Keep the existing Postgres tables for subjects, hierarchical topics, source editions, chapters, questions, quizzes, quiz membership, and pipeline runs. Each topic belongs to one subject. The eligibility check verifies the question's subject and topic whenever a fixed quiz is loaded. Generated questions also have to match the subject mapped to the chapter at import. For new random topic quizzes, sample from that subject, prioritising the chosen topic. For school maths use the selected class only. Quiz rooms store a snapshot, so every player sees the same selected questions.

For subsequent migrations, give each question a stable identifier and move revisions and publication decisions into separate records. The question revision needs 14 core fields or relationships.

| Group | Fields |
|---|---|
| Identity and item | Question ID, revision, stem, context, options, correct option, explanation |
| Teaching classification | Primary topic, curriculum mapping, difficulty, language |
| Publishing | Evidence reference, review state, creation timestamp |

- Add `curricula`, `curriculum_units` and `question_curriculum_units` for board, grade, stream, syllabus revision and learning objective. A primary topic controls delivery. Secondary tags and mappings enable discovery.
- Add `source_assets`, `source_chunks` and `question_evidence` for editions, checksums, pages, permissions, attribution and multiple citations. Keep extracted source text separate from learner-facing item text.
- Add `question_revisions` and `question_reviews` for edit history, verifier version, answer confidence, classification, decision and notes. Record reuse, approval and withdrawal decisions per source edition.
- Keep options in JSON for the current four-choice format. Normalize them if analytics need persistent option IDs or the product adds multi-select. Keep the two unique duplicate hashes and add candidate retrieval by topic for semantic review.
- At 50,000 items, indexed Postgres queries are sufficient. Index published items by subject and by grade/topic through their curriculum mapping. Keep large OCR assets in object storage and partition only if measurements warrant it.

## Commands

Run in a staging database using `DB_PATH` for SQLite or a staging `DATABASE_URL` for Postgres.

```sh
node pipeline/src/cli.mjs sync
node pipeline/src/cli.mjs fetch --source SOURCE_ID
node pipeline/src/cli.mjs extract --source SOURCE_ID
node pipeline/src/cli.mjs plan --source SOURCE_ID
node pipeline/src/cli.mjs generate --source SOURCE_ID --limit 25
node pipeline/src/cli.mjs import --all
node pipeline/src/cli.mjs verify --source SOURCE_ID --limit 500
node pipeline/src/cli.mjs coverage
```

After review, approve verified questions for the reviewed topic and run `build --topic TOPIC_ID`. The generation and blind verification commands require a configured model provider. The coverage report distinguishes grade-mapped approved questions from the general bank and shows subject/topic mismatches.
