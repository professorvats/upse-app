// Import English class-mapped school questions collected by the three publisher adapters.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { openDatabase, paths } from '../src/config.mjs';
import { validateQuestion } from '../src/validate.mjs';
import { recordRun } from '../src/runs.mjs';
import { questionId } from '../src/import.mjs';
import { fingerprint } from '../../backend/src/wording.js';
import { readReviews, reviewId } from './check_school_keys.mjs';

const publishers = { learninsta: 'Learn Insta', neetcoaching: 'NEET Coaching', ncertprep: 'NCERT Prep' };
// Book names printed in Learn Insta's subject indexes. Keep its course name for combined volumes.
const indexedBooks = {
  'learninsta-11-geography-a': 'Fundamentals of Physical Geography',
  'learninsta-11-geography-b': 'India: Physical Environment',
  'learninsta-12-geography-a': 'Fundamentals of Human Geography',
  'learninsta-12-geography-b': 'India: People and Economy',
  'learninsta-11-political-science-a': 'Indian Constitution at Work',
  'learninsta-11-political-science-b': 'Political Theory',
  'learninsta-12-political-science-a': 'Contemporary World Politics',
  'learninsta-12-political-science-b': 'Politics in India Since Independence',
  'learninsta-11-economics': 'Introductory Microeconomics',
  'learninsta-12-economics-a': 'Introductory Macroeconomics',
  'learninsta-12-economics-b': 'Indian Economic Development',
  'learninsta-12-history': 'Themes in Indian History',
};
const rights = 'Quiz app publisher agreement';
const evidence = 'Publisher reuse permission confirmed by the app owner on 2026-12-07.';
const titleCase = (text) =>
  text
    .split('-')
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ');
const shortHash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
const environmental =
  /^(?:our environment|ecosystem|biodiversity and conservation|environmental issues|organisms and populations|pollution of air and water|conservation of plants and animals|sustainable management of natural resources|forest and wildlife resources)$/i;
const missingVisual =
  /\b(?:following figure|in the figure|the diagram|given figure|above passage|following passage|shown below|fig[.]\s)|\\(?:frac|begin|mathrm|sqrt|left|right)|\ufffd/i;

export function prepareItem(item, review) {
  const hasSolution = item.explanation.trim().length >= 20;
  if (!hasSolution && (!review || review.answer !== item.answer)) return null;
  const explanation = hasSolution ? item.explanation : review.explanation;
  if (
    missingVisual.test([item.prompt, ...item.options, explanation].join(' ')) ||
    (/\b(?:current president|current chief minister|present prime minister|at present|currently)\b/i.test(
      item.prompt,
    ) &&
      !/\b(?:19|20)\d{2}\b/.test(item.prompt))
  )
    return null;
  const { problems, question } = validateQuestion({ ...item, key: shortHash(item.key), explanation });
  if (problems.length) return null;
  return { question, explanationSource: hasSolution ? 'publisher' : review.model };
}

export async function loadSchoolBank(database, collections, reviews) {
  const startedAt = Date.now();
  return database.transaction('write', async (db) => {
    const totals = { added: 0, skipped: 0, duplicate: 0 };
    for (const [publisher, chapters] of collections) {
      for (const c of chapters) {
        const part = /-part-([a-z])\/$/.exec(c.url)?.[1];
        const course = titleCase(c.course);
        const sourceId = [publisher, c.grade, c.course, part].filter(Boolean).join('-');
        const book =
          publishers[publisher] +
          ' · Class ' +
          c.grade +
          ' ' +
          (indexedBooks[sourceId] || course + (part ? ' · Part ' + part.toUpperCase() : '')) +
          (publisher === 'learninsta' ? ' MCQs' : ' Previous Year Questions');
        const chapterId = sourceId + '-' + shortHash(c.url);
        const title = c.title.replace(/\s+MCQ Questions$/i, '').trim();
        const subject = environmental.test(title) ? 'environment' : c.subject;
        const topic = 'unit-' + shortHash(subject + '|' + title.toLowerCase());
        let registered = false;
        for (const item of c.questions) {
          // The two exam archives overlap from 2006 onward. Use one edition for those years.
          if (publisher === 'ncertprep' && item.year >= 2006) continue;
          const ready = prepareItem(item, reviews.get(reviewId(item)));
          if (!ready) {
            totals.skipped++;
            continue;
          }
          if (!registered) {
            await db.run(
              'INSERT INTO topics (id,subject_id,title) VALUES (?,?,?) ON CONFLICT DO NOTHING',
              topic,
              subject,
              title,
            );
            await db.run(
              `INSERT INTO sources (id,kind,title,publisher,class_level,subject_id,url,license,reuse,notes,created_at)
              VALUES (?,'dataset',?,?,?,?,?,?,'reuse',?,?) ON CONFLICT (id) DO UPDATE SET title=excluded.title WHERE sources.publisher=excluded.publisher AND sources.license=excluded.license`,
              sourceId,
              book,
              publishers[publisher],
              c.grade,
              c.subject,
              c.index,
              rights,
              evidence,
              startedAt,
            );
            const source = await db.get('SELECT reuse,license FROM sources WHERE id=?', sourceId);
            if (source.reuse !== 'reuse' || source.license !== rights)
              throw Error('Source permission changed for ' + sourceId);
            await db.run(
              `INSERT INTO chapters (id,source_id,number,title,topic_id,url,status,updated_at)
              VALUES (?,?,?,?,?,?,'extracted',?) ON CONFLICT (id) DO NOTHING`,
              chapterId,
              sourceId,
              c.number,
              title,
              topic,
              c.url,
              startedAt,
            );
            registered = true;
          }
          const { question, explanationSource } = ready;
          const { wordingHash, answerHash } = fingerprint(question);
          const originKey = chapterId + '/' + item.key;
          const tags = [c.course, 'class-' + c.grade];
          const locator =
            item.locator || (publisher === 'neetcoaching' ? c.url + '#' + item.key : 'Question ' + item.key);
          const changes = await db.run(
            `INSERT INTO questions (id,wording_hash,answer_hash,context,prompt,options,answer,explanation,
            subject_id,topic_id,source_id,chapter_id,tags,origin,origin_key,locator,paper,paper_year,verification,status,created_at,updated_at)
            VALUES (?,?,?,'',?,?,?,?,?,?,?,?,?,'imported',?,?,?,?,?,'approved',?,?) ON CONFLICT DO NOTHING`,
            questionId(sourceId, originKey),
            wordingHash,
            answerHash,
            question.prompt,
            JSON.stringify(question.options),
            question.answer,
            question.explanation,
            subject,
            topic,
            sourceId,
            chapterId,
            JSON.stringify(tags),
            originKey,
            locator,
            item.paper ?? null,
            item.year ?? null,
            JSON.stringify({
              answerSource: 'publisher-key',
              explanationSource,
              ...(explanationSource !== 'publisher' ? { blindAnswerAgreed: true } : {}),
            }),
            startedAt,
            startedAt,
          );
          if (changes) totals.added++;
          else totals.duplicate++;
        }
      }
    }
    await recordRun(db, {
      stage: 'import',
      label: 'Class 6–12 publisher question banks',
      startedAt,
      finishedAt: Date.now(),
      stats: totals,
    });
    return totals;
  });
}

if (import.meta.main) {
  const collections = Object.keys(publishers).map((id) => [
    id,
    readFileSync(paths.cache + '/' + id + '/collection.jsonl', 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line)),
  ]);
  const { database, target } = await openDatabase();
  try {
    console.log(target, await loadSchoolBank(database, collections, readReviews()));
  } finally {
    await database.close();
  }
}
