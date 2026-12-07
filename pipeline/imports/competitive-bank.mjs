// Import publisher-formatted pages collected by the competitive-exam adapters.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { paths, openDatabase } from '../src/config.mjs';
import { fingerprint, normalizeWording } from '../../backend/src/wording.js';
import { approvedPool } from '../../backend/src/content.js';
import { validateQuestion } from '../src/validate.mjs';
import { recordRun } from '../src/runs.mjs';

export const batchTag = 'competitive-expansion-60k';
export const target = 60000;
const cache = join(paths.cache, 'competitive');
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 20);
const publishers = { examveda: 'Examveda', gktoday: 'GKToday', testbook: 'Testbook' };
const courses = {
  education: 'education',
  'art-culture': 'art-culture',
  environment: 'environment',
  'digital-literacy': 'digital-literacy',
  history: 'history',
  geography: 'geography',
  'political-science': 'polity',
  'general-knowledge': 'general-knowledge',
  'banking-awareness': 'economy',
  commerce: 'commerce',
  management: 'management',
  sociology: 'sociology',
  psychology: 'psychology',
  'mass-communication-and-journalism': 'communication',
  'competitive-english': 'english',
  'arithmetic-ability': 'aptitude',
  'competitive-reasoning': 'reasoning',
  agriculture: 'agriculture',
  law: 'law',
  'general-science': 'science',
  'state-gk': 'regional-studies',
  'current-affairs': 'current-affairs',
  'computer-fundamentals': 'digital-literacy',
  'civil-engineering': 'civil-engineering',
  'mechanical-engineering': 'mechanical-engineering',
  'electrical-engineering': 'electrical-engineering',
};
const names = {
  education: 'Education and Teaching',
  'general-knowledge': 'General Knowledge',
  commerce: 'Commerce and Accounting',
  management: 'Business Management',
  sociology: 'Sociology',
  psychology: 'Psychology',
  communication: 'Journalism and Communication',
  english: 'English',
  aptitude: 'Quantitative Aptitude',
  reasoning: 'Logical Reasoning',
  agriculture: 'Agriculture',
  law: 'Law',
  'regional-studies': 'Indian States and Union Territories',
  'current-affairs': 'Current Affairs',
  'digital-literacy': 'Computer Fundamentals',
  'civil-engineering': 'Civil Engineering',
  'mechanical-engineering': 'Mechanical Engineering',
  'electrical-engineering': 'Electrical Engineering',
  sports: 'Sports',
  economy: 'Economy',
  environment: 'Environment',
  science: 'General Science',
  'art-culture': 'Art & Culture',
  polity: 'Polity',
  history: 'History',
  geography: 'Geography',
};
const gkTopics = {
  'Indian Culture': 'art-culture',
  'Books and Authors': 'art-culture',
  'Environmental Science': 'environment',
  'World Geography': 'geography',
  'Famous Places in India': 'geography',
  'Indian Economy': 'economy',
  'Indian Politics': 'polity',
  Biology: 'science',
  Chemistry: 'science',
  Physics: 'science',
  'General Science': 'science',
  Sports: 'sports',
};
const restricted =
  /\b(?:explosive|detonator|chemical warfare|nerve agent|weapon|weaponiz\w*|munition|ballistic missile|lethal dose|bioweapon|pathogen|virulence|recombinant virus|viral vector|gain.of.function|anthrax|culturing bacteria|reverse shell|payload injection|privilege escalation|shellcode|buffer overflow exploit)\b/i;
const absent =
  /\b(?:fig\.|as shown|shown below|above diagram|following diagram|following (?:graph|table)|underlined|in the figure|from the passage|according to the passage)\b|\\(?:begin|end|frac|sqrt|left|right|times|mathrm)\b|\ufffd/i;
const unstable =
  /\b(?:currently|at present|latest|recently|presently|incumbent|current (?:president|prime minister|minister|chairman|governor|rate|population))\b/i;
const temporal = /\b(?:19|20)\d{2}\b/;
const instruction = {
  Synonyms: 'Choose the synonym.',
  Antonyms: 'Choose the antonym.',
  'Idioms and Phrases': 'Choose the meaning of the idiom.',
  'One Word Substitution': 'Choose the word that fits the definition.',
};

export function prepare(page, raw, publisher) {
  const subject = (page.course === 'general-knowledge' && gkTopics[page.topic]) || courses[page.course];
  if (!subject || !names[subject] || !page.topic || !raw.key || !raw.url?.startsWith('https://')) return;
  if (!Array.isArray(raw.options) || !raw.prompt || /fig\. /i.test([raw.context, raw.prompt].join(' ')))
    return;
  const combined = [raw.prompt, ...raw.options, raw.explanation].join(' ');
  if (
    /\$\$|\\[A-Za-z]+|<\/?(?:img|span|sup|sub|br)\b/i.test(combined) ||
    restricted.test(combined) ||
    absent.test(combined) ||
    /plant pathology|entomology|microbiology|biotechnology/i.test(page.topic)
  )
    return;
  if (!raw.context && unstable.test(raw.prompt) && !temporal.test(raw.prompt)) return;
  if (/^\s*(?:no solution|no description|no explanation|join (?:the )?discussion)/i.test(raw.explanation))
    return;
  if (
    /\b(?:correct answer|correct option)\s*(?:is\s*)?[:=-]?\s*(?:option\s+)([a-d])\b/i.test(raw.explanation)
  ) {
    const key = raw.explanation
      .match(/\b(?:correct answer|correct option)\s*(?:is\s*)?[:=-]?\s*(?:option\s+)([a-d])\b/i)[1]
      .toUpperCase();
    if ('ABCD'.indexOf(key) !== raw.answer) return;
  }
  const context = raw.context || instruction[page.topic] || '';
  const checked = validateQuestion({ ...raw, key: hash(String(raw.key)), context });
  // A standalone vocabulary word is a complete exercise with its explicit instruction.
  if (
    checked.problems.some(
      (code) => !(code === 'prompt-too-short' && instruction[page.topic] && raw.prompt.trim().length >= 2),
    )
  )
    return;
  const q = checked.question;
  if (normalizeWording(q.explanation) === normalizeWording(q.options[q.answer])) return;
  const topicId = 'exam-' + hash(subject + '|' + page.topic);
  const sourceId = publisher + '-' + subject;
  const id = 'mcq-' + hash(publisher + '/' + raw.key);
  return {
    id,
    q,
    subject,
    sourceId,
    topicId,
    topic: page.topic,
    base: page.base,
    url: raw.url,
    publisher,
    key: String(raw.key),
    year: raw.year ?? null,
    sourceTitle: publishers[publisher] + ' · ' + names[subject],
    course: page.course,
  };
}

export function* sourceCandidates() {
  for (const publisher of Object.keys(publishers)) {
    const folder = join(cache, publisher);
    if (!existsSync(folder)) continue;
    for (const file of readdirSync(folder)
      .filter((name) => name.endsWith('.json.gz'))
      .sort()) {
      const page = JSON.parse(gunzipSync(readFileSync(join(folder, file))));
      for (const raw of page.rows) {
        const row = prepare(page, raw, publisher);
        if (row) yield row;
      }
    }
  }
}

export function readCandidates() {
  const buckets = new Map(),
    seen = new Set();
  for (const row of sourceCandidates()) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    if (!buckets.has(row.subject)) buckets.set(row.subject, []);
    buckets.get(row.subject).push(row);
  }
  return { buckets };
}

export async function writeBank(db, buckets, goal = target) {
  const time = Date.now();
  // SQLite has already taken a write lock. Serialize concurrent PostgreSQL imports of this batch.
  if (db.rowLock) await db.get('SELECT pg_advisory_xact_lock(63210175)');
  const existing = await db.all('SELECT id,prompt,options,answer FROM questions');
  const ids = new Set(existing.map((row) => row.id));
  const duplicates = new Set(
    existing.map(
      (row) =>
        fingerprint({ prompt: row.prompt, options: JSON.parse(row.options), answer: row.answer }).answerHash,
    ),
  );
  const current = Number(
    (await db.get(`SELECT COUNT(*) AS n ${approvedPool} AND tags LIKE ?`, '%' + batchTag + '%')).n,
  );
  let added = 0;
  const registered = new Set(),
    sources = new Set();
  const lists = [...buckets.values()];
  const longest = Math.max(0, ...lists.map((group) => group.length));
  for (let i = 0; i < longest && current + added < goal; i++)
    for (const group of lists) {
      const row = group[i];
      if (!row || ids.has(row.id) || current + added >= goal) continue;
      const { q } = row;
      const bare = fingerprint({ ...q, context: '' }).answerHash;
      if (duplicates.has(bare)) continue;
      const { wordingHash, answerHash } = fingerprint(q);
      if (!sources.has(row.sourceId)) {
        await db.run(
          'INSERT INTO subjects (id,title,sort_order) VALUES (?,?,20) ON CONFLICT DO NOTHING',
          row.subject,
          names[row.subject],
        );
        await db.run(
          `INSERT INTO sources(id,kind,title,publisher,subject_id,url,license,reuse,notes,created_at) VALUES (?,'dataset',?,?,?,?,?,'reuse',?,?) ON CONFLICT DO NOTHING`,
          row.sourceId,
          row.sourceTitle,
          publishers[row.publisher],
          row.subject,
          row.publisher === 'examveda'
            ? 'https://www.examveda.com/'
            : row.publisher === 'gktoday'
              ? 'https://www.gktoday.in/quizbase'
              : row.base,
          'Quiz app publisher agreement',
          'Publisher reuse confirmed by app owner, 2026-12-07.',
          time,
        );
        sources.add(row.sourceId);
      }
      const chapter = row.sourceId + '-' + hash(row.base + '|' + row.topic);
      if (!registered.has(chapter)) {
        await db.run(
          'INSERT INTO topics (id,subject_id,title) VALUES (?,?,?) ON CONFLICT DO NOTHING',
          row.topicId,
          row.subject,
          row.topic,
        );
        await db.run(
          `INSERT INTO chapters(id,source_id,number,title,topic_id,url,status,updated_at)
        SELECT ?,?,COALESCE(MAX(number),0)+1,?,?,?,'extracted',? FROM chapters WHERE source_id=? ON CONFLICT DO NOTHING`,
          chapter,
          row.sourceId,
          row.topic,
          row.topicId,
          row.base,
          time,
          row.sourceId,
        );
        registered.add(chapter);
      }
      const changes = await db.run(
        `INSERT INTO questions (id,wording_hash,answer_hash,context,prompt,options,answer,explanation,subject_id,topic_id,tags,
      source_id,chapter_id,paper_year,origin,origin_key,locator,verification,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'imported',?,?,?,'approved',?,?) ON CONFLICT DO NOTHING`,
        row.id,
        wordingHash,
        answerHash,
        q.context,
        q.prompt,
        JSON.stringify(q.options),
        q.answer,
        q.explanation,
        row.subject,
        row.topicId,
        JSON.stringify([batchTag, row.course]),
        row.sourceId,
        chapter,
        row.year,
        row.key,
        row.url,
        JSON.stringify({ answerSource: 'published-key', explanationSource: 'publisher', sourceId: row.key }),
        time,
        time,
      );
      if (changes) {
        added++;
        duplicates.add(bare);
        ids.add(row.id);
      }
    }
  await recordRun(db, {
    stage: 'import',
    label: batchTag,
    startedAt: time,
    finishedAt: Date.now(),
    stats: { added, current, goal },
  });
  return { previous: current, added, total: current + added, goal };
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { plan: { type: 'boolean' }, limit: { type: 'string', default: String(target) } },
  });
  const { buckets } = readCandidates();
  if (values.plan)
    console.log(Object.fromEntries([...buckets].map(([subject, rows]) => [subject, rows.length])));
  else {
    const goal = Number(values.limit);
    if (!Number.isSafeInteger(goal) || goal < 1 || goal > target) throw Error('Invalid import target');
    const { database } = await openDatabase();
    try {
      console.log(await database.transaction('write', (db) => writeBank(db, buckets, goal)));
    } finally {
      await database.close();
    }
  }
}
