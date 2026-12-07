import { createHash, randomInt } from 'node:crypto';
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

async function searchIntent(db, query) {
  if (!query.search?.trim()) return intent(query, { subjectId: [], topicId: [], sourceId: [], chapterId: [] });
  const subjectId = await db.all('SELECT id AS value, title AS label FROM subjects');
  const topicId = await db.all(`SELECT id AS value, title AS label, subject_id AS "subjectId" FROM topics
    WHERE id NOT IN ('class-6','class-7','class-8','class-9','class-10','class-11','class-12')`);
  const sourceId = await db.all(`SELECT id AS value, title AS label, class_level AS "classLevel"
    FROM sources WHERE kind IN ('textbook','exemplar','dataset')`);
  const chapterId = await db.all(`SELECT id AS value, title AS label, source_id AS "sourceId" FROM chapters
    WHERE LOWER(title) NOT LIKE 'chapter %'`);
  subjectId.push(...subjectId.filter(row => row.value === 'school-maths').flatMap(row =>
    ['Maths', 'Math', 'Mathematics'].map(label => ({ ...row, label }))));
  return intent(query, { subjectId, topicId, sourceId, chapterId });
}

function predicates(criteria, { published = false, scoped = true } = {}) {
  const conditions = [];
  const params = [];
  const add = (condition, value) => { conditions.push(condition); params.push(value); };
  if (scoped) for (const [key, value] of Object.entries(criteria.scope)) {
    add(`b."${key}"=?`, key === 'classLevel' ? Number(value) : value);
  }
  if (criteria.ncert) add('LOWER(b.publisher)=?', 'ncert');
  if (criteria.chapterNumber !== null) add('b."chapterNumber"=?', criteria.chapterNumber);
  if (criteria.terms.length) {
    const termsIn = `LOWER(b.subject || ' ' || COALESCE(b.topic,'') || ' ' || COALESCE(b.source,'') ||
      ' ' || COALESCE(b.chapter,'') || ' ' || b.prompt${published ? " || ' ' || k.title" : ''})`;
    for (const term of criteria.terms) add(`${termsIn} LIKE ?`, `%${term}%`);
  }
  return { where: conditions.length ? 'WHERE ' + conditions.join(' AND ') : '', params };
}

export async function libraryPage(database, published, query) {
  return database.transaction('read', async db => {
    const criteria = await searchIntent(db, query);
    const { where, params } = predicates(criteria, { published: true });
    let quizzes = published;
    if (where && query.view !== 'topics') {
      const matches = await db.all(`SELECT DISTINCT k.id FROM (${bank}) b
        JOIN quiz_questions j ON j.question_id=b.id JOIN quizzes k ON k.id=j.quiz_id ${where}`, ...params);
      const ids = new Set(matches.map(row => row.id));
      quizzes = published.filter(quiz => ids.has(quiz.id));
    }
    const offset = Number(query.offset ?? 0);
    const response = { quizzes: quizzes.slice(offset, offset + Number(query.limit ?? 24)), total: quizzes.length };
    if (offset) return response;

    const eligible = predicates(criteria, { scoped: false });
    const groups = await db.all(`SELECT b."subjectId", b."classLevel", b."topicId", b."sourceId", b."chapterId",
      b.subject, b.topic, b.source, b.chapter, b.kind, CAST(COUNT(*) AS INTEGER) AS count
      FROM (${bank}) b ${eligible.where}
      GROUP BY b."subjectId", b."classLevel", b."topicId", b."sourceId", b."chapterId", b.subject, b.topic, b.source, b.chapter, b.kind`,
    ...eligible.params);
    const options = Object.fromEntries(dimensions.map(key => [key, new Map()]));
    const matchingTopics = new Map();
    const bookClasses = new Map();
    let available = 0;
    for (const row of groups) {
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
      if (mismatches.length > 1) continue;
      const labels = {
        subjectId: row.subject,
        classLevel: row.classLevel >= 6 && row.classLevel <= 12 ? `Class ${row.classLevel}` : null,
        topicId: row.topic,
        sourceId: ['textbook', 'exemplar', 'dataset'].includes(row.kind) ? row.source : null,
        chapterId: row.chapter && `${row.chapter} · ${row.source}`,
      };
      for (const key of mismatches.length ? mismatches : dimensions) {
        if (labels[key]) options[key].set(String(row[key]), labels[key]);
        if (key === 'sourceId' && labels[key] && row.classLevel) bookClasses.set(row.sourceId, row.classLevel);
      }
    }
    for (const [label, books] of Map.groupBy(options.sourceId, ([, title]) => title)) {
      if (books.length < 2) continue;
      for (const [id] of books) if (bookClasses.has(id)) options.sourceId.set(id, `${label} · Class ${bookClasses.get(id)}`);
    }
    const facets = Object.fromEntries(dimensions.map(key => [key, [...options[key]].map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }))]));
    const topics = [...matchingTopics.values()].sort((a, b) => a.subject.localeCompare(b.subject) || b.available - a.available ||
      a.title.localeCompare(b.title, 'en', { numeric: true }));
    return { ...response, available, facets, applied: criteria.scope, topics };
  });
}

export async function curatedQuiz(db, query, count) {
  const criteria = await searchIntent(db, query);
  const { where, params } = predicates(criteria);
  const { total } = await db.get(`SELECT CAST(COUNT(*) AS INTEGER) AS total FROM (${bank}) b ${where}`, ...params);
  if (!total || count > total) {
    throw Object.assign(new Error(total ? `Only ${total} questions match these filters.` : 'No questions match these filters.'), { statusCode: 409 });
  }
  const max = Math.min(total, 120);
  const size = count || randomInt(Math.min(max, 3), Math.min(max, 20) + 1);
  const rows = await db.all(`SELECT * FROM (${bank}) b ${where} ORDER BY RANDOM() LIMIT ?`, ...params, size);
  if (rows.length !== size) throw Object.assign(new Error('The matching questions changed. Try again.'), { statusCode: 409 });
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
