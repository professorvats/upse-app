import { createHash, randomInt } from 'node:crypto';
import { readCache } from './read-cache.js';
import { approvedPool, creditFields, practicePaceSeconds, questionClass, questionCredit, questionOptions } from './content.js';

const dimensions = ['subjectId', 'classLevel', 'topicId', 'sourceId', 'chapterId'];
const words = text => (text ?? '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) ?? [];
const filler = new Set('a an me my give find show create build quiz quizzes question questions practice on about for from the of in with and ncert books book textbook chapter topic subject class classes grade standard std'.split(' '));

const bank = `SELECT q.id, q.context, q.prompt, q.options, q.answer, q.explanation,
  q.subject_id AS "subjectId", q.topic_id AS "topicId", q.source_id AS "sourceId",
  q.chapter_id AS "chapterId", ${questionClass} AS "classLevel",
  b.title AS subject, t.title AS topic, s.title AS source, c.title AS chapter, c.number AS "chapterNumber",
  s.kind, s.publisher, ${creditFields('q', 's')}
  FROM (SELECT x.* ${approvedPool}) q JOIN sources s ON s.id=q.source_id JOIN subjects b ON b.id=q.subject_id
  LEFT JOIN topics t ON t.id=q.topic_id LEFT JOIN chapters c ON c.id=q.chapter_id`;

function intent(query, labels) {
  const scope = Object.fromEntries(dimensions.filter(key => query[key]).map(key => [key, String(query[key])]));
  const text = words(query.search).join(' ');
  const classMatch = /\b(?:class|classes|grade|standard|std)\s+(6|7|8|9|10|11|12)(?:th)?\b/.exec(text) ??
    /\b(6|7|8|9|10|11|12)(?:th)?\s+(?:class|grade|standard|std)\b/.exec(text);
  const chapterMatch = /\bchapter\s+(\d{1,3})\b/.exec(text);
  const ncert = /\bncert\b/.test(text);
  const consumed = new Set();
  if (classMatch) {
    scope.classLevel ??= classMatch[1];
    for (const token of words(classMatch[0])) consumed.add(token);
  }
  if (chapterMatch) consumed.add(chapterMatch[1]);

  for (const key of ['subjectId', 'sourceId', 'topicId', 'chapterId']) {
    const matches = labels[key].map(item => ({ ...item, phrase: words(item.label).join(' ') })).filter(item =>
      item.phrase && !filler.has(item.phrase) && ` ${text} `.includes(` ${item.phrase} `) &&
      (key !== 'topicId' || (!item.subjectId || !scope.subjectId || item.subjectId === scope.subjectId)) &&
      (key !== 'sourceId' || (!item.classLevel || !scope.classLevel || String(item.classLevel) === scope.classLevel)) &&
      (key !== 'chapterId' || (!scope.sourceId || item.sourceId === scope.sourceId)) &&
      (key === 'subjectId' || words(item.phrase).some(token => !consumed.has(token))))
      .sort((a, b) => b.phrase.length - a.phrase.length);
    const best = matches[0];
    if (!best || matches.filter(item => item.phrase === best.phrase).length !== 1) continue;
    scope[key] ??= best.value;
    for (const token of words(best.phrase)) consumed.add(token);
  }
  const terms = [...new Set(words(text).filter(word => !filler.has(word) && !consumed.has(word)))].slice(0, 12);
  return { scope, terms, ncert, chapterNumber: chapterMatch ? Number(chapterMatch[1]) : null };
}

const emptyLabels = { subjectId: [], topicId: [], sourceId: [], chapterId: [] };

async function searchLabels(db) {
  const subjectId = await db.all('SELECT id AS value, title AS label FROM subjects');
  const topicId = await db.all(`SELECT id AS value, title AS label, subject_id AS "subjectId" FROM topics
    WHERE id NOT IN ('class-6','class-7','class-8','class-9','class-10','class-11','class-12')`);
  const sourceId = await db.all(`SELECT id AS value, title AS label, class_level AS "classLevel"
    FROM sources WHERE kind IN ('textbook','exemplar','dataset')`);
  const chapterId = await db.all(`SELECT id AS value, title AS label, source_id AS "sourceId" FROM chapters
    WHERE LOWER(title) NOT LIKE 'chapter %'`);
  subjectId.push(...subjectId.filter(row => row.value === 'school-maths').flatMap(row =>
    ['Maths', 'Math', 'Mathematics'].map(label => ({ ...row, label }))));
  return { subjectId, topicId, sourceId, chapterId };
}

async function searchIntent(db, query) {
  return intent(query, query.search?.trim() ? await searchLabels(db) : emptyLabels);
}

function predicates(criteria, { published = false, scoped = true } = {}) {
  const conditions = [];
  const params = [];
  const add = (condition, value) => { conditions.push(condition); params.push(value); };
  if (scoped) for (const [key, value] of Object.entries(criteria.scope)) {
    add(`b."${key}"=?`, key === 'classLevel' ? Number(value) : value);
  }
  if (criteria.ncert) conditions.push(`(LOWER(b.publisher)='ncert' OR b."chapterId" LIKE 'school-ncert-%')`);
  if (criteria.chapterNumber !== null) add('b."chapterNumber"=?', criteria.chapterNumber);
  if (criteria.terms.length) {
    const termsIn = `LOWER(b.subject || ' ' || COALESCE(b.topic,'') || ' ' || COALESCE(b.source,'') ||
      ' ' || COALESCE(b.chapter,'') || ' ' || b.prompt${published ? " || ' ' || k.title" : ''})`;
    for (const term of criteria.terms) add(`${termsIn} LIKE ?`, `%${term}%`);
  }
  return { where: conditions.length ? 'WHERE ' + conditions.join(' AND ') : '', params };
}

async function libraryGroups(db, terms) {
  if (terms.length) {
    const { where, params } = predicates({ terms, chapterNumber: null }, { scoped: false });
    return db.all(`SELECT b."subjectId", b."classLevel", b."topicId", b."sourceId", b."chapterId",
      b.subject, b.topic, b.source, b.chapter, b.kind, b.publisher, b."chapterNumber", CAST(COUNT(*) AS INTEGER) AS count
      FROM (${bank}) b ${where}
      GROUP BY b."subjectId", b."classLevel", b."topicId", b."sourceId", b."chapterId",
        b.subject, b.topic, b.source, b.chapter, b.kind, b.publisher, b."chapterNumber"`, ...params);
  }

  // Collapse the approved bank to source/topic/chapter counts before joining titles.
  return db.all(`WITH counts AS (
    SELECT subject_id, topic_id, source_id, chapter_id, CAST(COUNT(*) AS INTEGER) AS count
    ${approvedPool} GROUP BY subject_id, topic_id, source_id, chapter_id
  )
  SELECT q.subject_id AS "subjectId", q.topic_id AS "topicId", q.source_id AS "sourceId", q.chapter_id AS "chapterId",
    ${questionClass} AS "classLevel", b.title AS subject, t.title AS topic, s.title AS source,
    c.title AS chapter, s.kind, s.publisher, c.number AS "chapterNumber", q.count
  FROM counts q JOIN subjects b ON b.id=q.subject_id JOIN sources s ON s.id=q.source_id
  LEFT JOIN topics t ON t.id=q.topic_id LEFT JOIN chapters c ON c.id=q.chapter_id`);
}

const orderedOptions = options => Object.fromEntries(Object.entries(options).map(([key, values]) =>
  [key, [...values].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }))]));

function catalogOverview(groups, criteria, paged) {
  const keys = paged ? ['classLevel', 'subjectId', 'chapterId'] : dimensions;
  const options = Object.fromEntries(keys.map(key => [key, new Map()]));
  const matchingTopics = new Map();
  const bookClasses = new Map();
  let available = 0;
  for (const row of groups) {
    if (criteria.ncert && row.publisher?.toLowerCase() !== 'ncert' && !row.chapterId?.startsWith('school-ncert-')) continue;
    if (criteria.chapterNumber !== null && Number(row.chapterNumber ?? -1) !== criteria.chapterNumber) continue;
    const mismatches = dimensions.filter(key => criteria.scope[key] && String(row[key]) !== criteria.scope[key]);
    if (!mismatches.length) {
      available += row.count;
      if (row.topicId) {
        const item = matchingTopics.get(row.topicId) ?? {
          topicId: row.topicId, title: row.topic, subjectId: row.subjectId, subject: row.subject, available: 0,
        };
        item.available += row.count;
        matchingTopics.set(row.topicId, item);
      }
    }
    const labels = {
      subjectId: row.subject,
      classLevel: row.classLevel >= 6 && row.classLevel <= 12 ? `Class ${row.classLevel}` : null,
      topicId: row.topic,
      sourceId: ['textbook', 'exemplar', 'dataset'].includes(row.kind) ? row.source : null,
      chapterId: row.chapter && `${row.chapter} · ${row.source}`,
    };
    if (paged) {
      if (labels.classLevel) options.classLevel.set(String(row.classLevel), labels.classLevel);
      if (!mismatches.includes('classLevel')) options.subjectId.set(row.subjectId, row.subject);
      if (labels.chapterId && (criteria.scope.classLevel && criteria.scope.subjectId || row.chapterId === criteria.scope.chapterId) &&
        mismatches.every(key => key === 'chapterId')) options.chapterId.set(row.chapterId, labels.chapterId);
      continue;
    }
    if (mismatches.length > 1) continue;
    for (const key of mismatches.length ? mismatches : dimensions) {
      if (labels[key]) options[key].set(String(row[key]), labels[key]);
      if (key === 'sourceId' && labels[key] && row.classLevel) bookClasses.set(row.sourceId, row.classLevel);
    }
  }
  if (!paged) {
    for (const [label, books] of Map.groupBy(options.sourceId, ([, title]) => title)) {
      if (books.length < 2) continue;
      for (const [id] of books) if (bookClasses.has(id)) options.sourceId.set(id, `${label} · Class ${bookClasses.get(id)}`);
    }
  }
  const topics = [...matchingTopics.values()].sort((a, b) => a.subject.localeCompare(b.subject) || b.available - a.available ||
    a.title.localeCompare(b.title, 'en', { numeric: true }) || a.topicId.localeCompare(b.topicId));
  return { available, facets: orderedOptions(options), applied: criteria.scope, topics };
}

export function createLibrary(database, now = Date.now) {
  const cachedLabels = readCache({ now, ttl: 60_000, max: 1 });
  const cachedBrowse = readCache({ now, ttl: 60_000, max: 1 });
  const cachedSearch = readCache({ now, ttl: 30_000, max: 8 });
  const cachedOverview = readCache({ now, ttl: 30_000, max: 24 });
  const read = work => database.transaction('read', work);

  return async (published, query) => {
    const labels = query.search?.trim() ? await cachedLabels('', () => read(searchLabels)) : emptyLabels;
    const criteria = intent(query, labels);
    const offset = Number(query.offset ?? 0);
    const limit = Number(query.limit ?? 24);
    const paged = query.view === 'topics' && query.limit !== undefined;
    let quizzes = published;
    if (query.view !== 'topics') {
      const { where, params } = predicates(criteria, { published: true });
      if (where) {
        const matches = await read(db => db.all(`SELECT DISTINCT k.id FROM (${bank}) b
          JOIN quiz_questions j ON j.question_id=b.id JOIN quizzes k ON k.id=j.quiz_id ${where}`, ...params));
        const ids = new Set(matches.map(row => row.id));
        quizzes = published.filter(quiz => ids.has(quiz.id));
      }
    }
    const response = { quizzes: quizzes.slice(offset, offset + limit), total: quizzes.length };
    if (offset && !paged) return response;

    const overview = await cachedOverview(JSON.stringify([paged, criteria]), async () => {
      const groups = criteria.terms.length
        ? await cachedSearch(JSON.stringify(criteria.terms), () => read(db => libraryGroups(db, criteria.terms)))
        : await cachedBrowse('', () => read(db => libraryGroups(db, [])));
      return catalogOverview(groups, criteria, paged);
    });
    if (!paged) return { ...response, ...overview };

    const { topics, ...metadata } = overview;
    const next = offset + limit < topics.length ? offset + limit : null;
    return { ...response, ...(offset ? {} : metadata), topics: topics.slice(offset, offset + limit), topicTotal: topics.length, next };
  };
}

export async function curatedQuiz(db, query, count) {
  const criteria = await searchIntent(db, query);
  const { where, params } = predicates(criteria);
  let size = count;
  if (!size) {
    const { total } = await db.get(`SELECT CAST(COUNT(*) AS INTEGER) AS total FROM
      (SELECT 1 FROM (${bank}) b ${where} LIMIT 20) candidates`, ...params);
    if (total) size = randomInt(Math.min(total, 3), total + 1);
  }
  const rows = size ? await db.all(`SELECT * FROM (${bank}) b ${where} ORDER BY RANDOM() LIMIT ?`, ...params, size) : [];
  if (!rows.length || rows.length !== size) {
    throw Object.assign(new Error(rows.length ? `Only ${rows.length} questions match these filters.` : 'No questions match these filters.'), { statusCode: 409 });
  }
  const common = (key, fallback) => rows.every(row => row[key] === rows[0][key]) ? rows[0][key] ?? fallback : fallback;
  const id = createHash('sha256').update(JSON.stringify(criteria)).digest('hex').slice(0, 24);
  const subject = common('subject', 'Mixed subjects');
  const title = common('chapter', null) ?? common('topic', null) ?? (subject === 'Mixed subjects' ? 'Curated quiz' : subject + ' practice');
  return {
    id: 'curated-' + id, title, subject, subjectId: common('subjectId', null), topicId: common('topicId', null),
    sessionMinutes: size * practicePaceSeconds / 60, randomCount: count === 0,
    questions: rows.map(q => ({ id: q.id, subject: q.subject, subjectId: q.subjectId, topicId: q.topicId,
      context: q.context, prompt: q.prompt, options: questionOptions(q.options),
      correctOptionId: String(q.answer + 1), explanation: q.explanation, ...questionCredit(q) })),
  };
}
