import { randomInt } from 'node:crypto';
import { readCache } from './read-cache.js';
import { mathsPractice } from './school-maths.js';
import { practiceQuestions } from './practice-bank.js';
import { curriculumSections } from './curriculum-bank.js';
import { fingerprint } from './wording.js';
import { quizzes as starterQuizzes } from './quizzes.js';
import { subjects as starterSubjects, topics as starterTopics } from './catalog.js';

// The question bank lives in the database. This module seeds the starter pack that ships with the
// app, reads the catalog of playable quizzes, and loads a quiz's questions for a room snapshot.

// Sources approved for adaptation can feed original generated items. Direct imports
// require explicit reuse rights even when a legacy database calls them approved.
export const reuseAllowed = alias => `EXISTS (SELECT 1 FROM sources src WHERE src.id=${alias}.source_id
  AND (src.reuse='reuse' OR (src.reuse='generate' AND ${alias}.origin='generated')))`;

// Imported content carries its class on the source. The original maths sets encode it in the topic.
export const questionClass = `COALESCE(s.class_level, CASE WHEN q.subject_id='school-maths'
  AND q.topic_id IN ('class-6','class-7','class-8','class-9','class-10','class-11','class-12')
  THEN CAST(SUBSTR(q.topic_id, 7) AS INTEGER) END)`;

const questionColumns = ['id', 'wording_hash', 'answer_hash', 'context', 'prompt', 'options', 'answer', 'explanation',
  'subject_id', 'topic_id', 'tags', 'source_id', 'origin', 'origin_key', 'status', 'created_at', 'updated_at'];

// A quiz is playable once every one of its questions is approved, so a rejected question can never
// reach a player. `count` is the number of those approved questions.
export const playableQuizzes = `SELECT q.id, q.title, q.subject_id, q.topic_id, CAST(COUNT(*) AS INTEGER) AS count
  FROM quizzes q JOIN quiz_questions qq ON qq.quiz_id = q.id
  LEFT JOIN eligible_questions x ON x.id = qq.question_id AND ${reuseAllowed('x')}
    AND x.subject_id = q.subject_id AND (q.topic_id IS NULL OR x.topic_id = q.topic_id)
  GROUP BY q.id, q.title, q.subject_id, q.topic_id
  HAVING COUNT(*) = COUNT(x.id)
  ORDER BY q.sort_order, q.id`;

async function insertRows(db, table, columns, rows) {
  const names = columns.join(', ');
  const slot = '(' + columns.map(() => '?').join(', ') + ')';
  for (let offset = 0; offset < rows.length; offset += 100) {
    const batch = rows.slice(offset, offset + 100);
    await db.run(`INSERT INTO ${table} (${names}) VALUES ${batch.map(() => slot).join(', ')} ON CONFLICT DO NOTHING`,
      ...batch.flat());
  }
}

export const questionOptions = options => JSON.parse(options).map((text, index) => ({ id: String(index + 1), text }));
export function creditFields(question, source) {
  const fields = ['title', 'publisher', 'license', 'license_url'].map(field =>
    `CASE WHEN ${question}.origin='imported' THEN ${source}.${field} END AS "credit_${field}"`);
  fields.push(`CASE WHEN ${question}.origin='imported' THEN COALESCE(
    CASE WHEN ${question}.locator LIKE 'https://%' THEN ${question}.locator END,
    (SELECT c.url FROM chapters c WHERE c.id=${question}.chapter_id), ${source}.url) END AS "credit_url"`);
  return fields.join(', ');
}

export function questionCredit(row) {
  return row.credit_title ? { source: { title: row.credit_title, publisher: row.credit_publisher,
    url: row.credit_url, license: row.credit_license, licenseUrl: row.credit_license_url } } : {};
}

/** Adds the hand-written starter catalog, topics, quizzes and questions unless they are already there. */
export async function seedStarter(db, now = Date.now) {
  const time = now();
  const subjectId = new Map(starterTopics.map(topic => [topic.id, topic.subjectId]));
  await insertRows(db, 'sources', ['id', 'kind', 'title', 'publisher', 'license', 'reuse', 'created_at'], [[
    'starter-pack', 'other', 'Starter question set', 'Quiz Battle', 'Original work', 'reuse', time,
  ]]);
  // Correct the stored credit on installations that already seeded the starter pack.
  await db.run('UPDATE sources SET publisher = ? WHERE id = ? AND publisher = ?', 'Quiz Battle', 'starter-pack', 'QuizBattel');
  await insertRows(db, 'subjects', ['id', 'title', 'sort_order'],
    starterSubjects.map((subject, order) => [subject.id, subject.title, order]));
  await insertRows(db, 'topics', ['id', 'subject_id', 'title', 'sort_order'],
    starterTopics.map((topic, order) => [topic.id, topic.subjectId, topic.title, order]));
  await insertRows(db, 'quizzes', ['id', 'title', 'subject_id', 'topic_id', 'origin', 'sort_order', 'created_at'],
    starterQuizzes.map((quiz, order) => [quiz.id, quiz.title, subjectId.get(quiz.topicId), quiz.topicId, 'starter', order, time]));
  await insertRows(db, 'questions', questionColumns, starterQuizzes.flatMap(quiz => quiz.questions.map(question => {
    const options = question.options.map(option => option.text);
    const answer = Number(question.correctOptionId) - 1;
    const { wordingHash, answerHash } = fingerprint({ prompt: question.prompt, options, answer });
    return [
      question.id, wordingHash, answerHash, '', question.prompt, JSON.stringify(options),
      answer, question.explanation, subjectId.get(quiz.topicId), quiz.topicId, '[]',
      'starter-pack', 'curated', question.id, 'approved', time, time,
    ];
  })));
  await insertRows(db, 'questions', questionColumns, [...practiceQuestions, ...mathsPractice].map(q => {
    const { wordingHash, answerHash } = fingerprint(q);
    return [q.id, wordingHash, answerHash, '', q.prompt, JSON.stringify(q.options), q.answer, q.explanation,
      subjectId.get(q.topicId), q.topicId, '[]', 'starter-pack', 'curated', q.id, 'approved', time, time];
  }));
  await insertRows(db, 'quiz_questions', ['quiz_id', 'question_id', 'position'],
    starterQuizzes.flatMap(quiz => quiz.questions.map((question, position) => [quiz.id, question.id, position])));
}

export async function seedContent(db, now = Date.now) {
  await seedStarter(db, now);
  await seedCurriculum(db, now());
}

async function seedCurriculum(db, time) {
  await insertRows(db, 'topics', ['id', 'subject_id', 'title'], curriculumSections.map(({ chapter }) =>
    [chapter.topicId, chapter.subjectId, chapter.topic]));
  await insertRows(db, 'sources', ['id', 'kind', 'title', 'publisher', 'code', 'class_level', 'subject_id', 'url',
    'license', 'license_url', 'reuse', 'created_at'], curriculumSections.map(({ source, chapter }) => [
    source.id, 'textbook', source.title, source.publisher, source.code, source.classLevel, chapter.subjectId,
    source.url, source.license, source.licenseUrl, 'generate', time,
  ]));
  await insertRows(db, 'chapters', ['id', 'source_id', 'number', 'title', 'topic_id', 'url', 'updated_at'],
    curriculumSections.map(({ source, chapter }) =>
      [chapter.id, source.id, chapter.number, chapter.title, chapter.topicId, chapter.url, time]));
  await insertRows(db, 'questions', [...questionColumns, 'chapter_id', 'locator'], curriculumSections.flatMap(({ source, chapter, questions }) =>
    questions.map(question => {
      const { wordingHash, answerHash } = fingerprint(question);
      return [
        question.id, wordingHash, answerHash, '', question.prompt, JSON.stringify(question.options), question.answer, question.explanation,
        chapter.subjectId, chapter.topicId, '[]', source.id, 'generated', 'curriculum-' + question.key, 'approved', time, time,
        chapter.id, 'Chapter ' + chapter.number,
      ];
    })));
}

/** The quiz with its questions, in the shape rooms snapshot, or null when it is unknown or not playable. */
export async function loadQuiz(db, id) {
  const questions = await db.all(`SELECT x.id, x.context, x.prompt, x.options, x.answer, x.explanation, x.status,
    CASE WHEN ${reuseAllowed('x')} THEN 1 ELSE 0 END AS reuse_allowed, x.subject_id AS question_subject_id, x.topic_id AS question_topic_id,
    q.title, q.subject_id, q.topic_id, s.title AS subject_title, ${creditFields('x', 'src')}
    FROM quizzes q JOIN subjects s ON s.id = q.subject_id
    JOIN quiz_questions qq ON qq.quiz_id = q.id LEFT JOIN eligible_questions x ON x.id = qq.question_id
    LEFT JOIN sources src ON src.id=x.source_id
    WHERE q.id = ? ORDER BY qq.position`, id);
  if (!questions.length || questions.some(question => question.status !== 'approved' || !Number(question.reuse_allowed)
    || question.question_subject_id !== question.subject_id
    || (question.topic_id && question.question_topic_id !== question.topic_id))) return null;
  const quiz = questions[0];
  return {
    id,
    title: quiz.title,
    subject: quiz.subject_title,
    subjectId: quiz.subject_id,
    topicId: quiz.topic_id ?? null,
    questions: questions.map(question => ({
      id: question.id,
      context: question.context,
      prompt: question.prompt,
      options: questionOptions(question.options),
      correctOptionId: String(question.answer + 1),
      explanation: question.explanation,
      ...questionCredit(question),
    })),
  };
}

export const approvedPool = `FROM eligible_questions x WHERE status='approved' AND ${reuseAllowed('x')}
  AND (topic_id IS NULL OR EXISTS (SELECT 1 FROM topics t WHERE t.id=x.topic_id AND t.subject_id=x.subject_id))`;
const gsPool = approvedPool + " AND subject_id NOT IN ('school-maths','csat')";
export const practicePaceSeconds = 72;

function practicePool(quiz) {
  let pool = gsPool;
  const scope = [];
  if (quiz) {
    pool = approvedPool + " AND subject_id=?";
    scope.push(quiz.subjectId);
    if (quiz.topicId && (quiz.subjectId === 'school-maths' || quiz.topicId.startsWith('school-ncert-'))) {
      pool += ' AND topic_id=?';
      scope.push(quiz.topicId);
    }
  }
  return { pool, scope };
}

export async function practiceCapacity(db, quizId) {
  const quiz = quizId ? await loadQuiz(db, quizId) : null;
  if (quizId && !quiz) return null;
  const { pool, scope } = practicePool(quiz);
  const row = await db.get(`SELECT COUNT(*) AS available ${pool}`, ...scope);
  return { available: Number(row.available) };
}

export async function timedQuiz(db, { minutes, count, quizId, previousRandomCount }) {
  const quiz = quizId ? await loadQuiz(db, quizId) : null;
  if (quizId && !quiz) return null;
  const { pool, scope } = practicePool(quiz);
  let questionCount = count ?? Math.floor(minutes * 60 / practicePaceSeconds);
  if (questionCount === 0) {
    const { count: available } = await db.get(`SELECT COUNT(*) AS count ${pool}`, ...scope);
    const max = Math.min(120, Number(available));
    if (!max) throw Object.assign(new Error('There are no questions available for this selection.'), { statusCode: 409 });
    questionCount = previousRandomCount ?? (quiz
      ? randomInt(Math.min(max, 5), Math.min(max, 20) + 1)
      : randomInt(Math.min(max, 10), max + 1));
  }
  const rows = await db.all(`SELECT x.*, s.title AS subject, ${creditFields('x', 'src')}
    FROM (SELECT x.*, ROW_NUMBER() OVER (ORDER BY CASE WHEN topic_id=? THEN 0 WHEN subject_id=? THEN 1 ELSE 2 END, RANDOM()) AS position
      ${pool} ORDER BY position LIMIT ?) x
    JOIN subjects s ON s.id=x.subject_id JOIN sources src ON src.id=x.source_id ORDER BY x.position`,
  quiz?.topicId ?? '', quiz?.subjectId ?? '', ...scope, questionCount);
  if (rows.length !== questionCount) {
    throw Object.assign(new Error(`Only ${rows.length} questions are available. Choose a smaller set for this subject or class.`), { statusCode: 409 });
  }
  return {
    ...quiz,
    id: quiz?.id ?? (minutes ? `gs-practice-${minutes}` : `gs-mixed-${questionCount}`),
    title: quiz?.title ?? 'General Studies practice',
    subject: quiz?.subject ?? 'General Studies',
    publishedCount: quiz?.questions.length,
    randomCount: count === 0,
    sessionMinutes: minutes ?? questionCount * practicePaceSeconds / 60,
    questions: rows.map(q => ({ id: q.id, subject: q.subject, subjectId: q.subject_id, topicId: q.topic_id, context: q.context, prompt: q.prompt, options: questionOptions(q.options),
      correctOptionId: String(q.answer + 1), explanation: q.explanation, ...questionCredit(q) })),
  };
}

export function createContent(database, now = Date.now, cacheFor = 30_000) {
  let cached = null;
  let expires = 0;
  let refreshing;
  const warmupDeck = readCache({ now, ttl: Math.max(cacheFor, 300_000), max: 1 });
  const capacity = readCache({ now, ttl: Math.max(cacheFor, 30_000), max: 64 });
  const classQuizzes = readCache({ now, ttl: cacheFor, max: 7 });

  async function catalog() {
    if (cached && now() < expires) return cached;
    // Concurrent requests share the same refresh after a publish or cache expiry.
    refreshing ??= database.transaction('read', async db => {
      const subjects = await db.all('SELECT id, title FROM subjects ORDER BY sort_order, id');
      const topics = await db.all('SELECT id, subject_id, title FROM topics ORDER BY sort_order, id');
      const subjectTitles = new Map(subjects.map(subject => [subject.id, subject.title]));
      const quizzes = (await db.all(playableQuizzes)).map(row => ({
        id: row.id, title: row.title, subject: subjectTitles.get(row.subject_id),
        subjectId: row.subject_id, topicId: row.topic_id ?? null, questionCount: row.count,
      }));
      const quizzesBySubject = Map.groupBy(quizzes, quiz => quiz.subjectId);
      const quizzesByTopic = Map.groupBy(quizzes, quiz => quiz.topicId);
      const topicsBySubject = Map.groupBy(topics
        .filter(topic => quizzesByTopic.has(topic.id))
        .map(topic => ({
          id: topic.id, subjectId: topic.subject_id, title: topic.title, quizCount: quizzesByTopic.get(topic.id).length,
        })), topic => topic.subjectId);
      return {
        subjectTitles,
        topicIds: new Set(topics.map(topic => topic.id)),
        quizzes,
        quizById: new Map(quizzes.map(quiz => [quiz.id, quiz])),
        subjects: subjects.filter(subject => quizzesBySubject.has(subject.id)).map(subject => ({
          ...subject, topicCount: topicsBySubject.get(subject.id)?.length ?? 0,
        })),
        topicsBySubject,
        quizzesBySubject,
        quizzesByTopic,
      };
    }).then(snapshot => {
      cached = snapshot;
      expires = now() + cacheFor;
      return snapshot;
    }).finally(() => { refreshing = undefined; });
    return refreshing;
  }

  async function known({ subjectId, topicId, quizId }) {
    const { subjectTitles, topicIds, quizById } = await catalog();
    return (!subjectId || subjectTitles.has(subjectId)) &&
      (!topicId || topicIds.has(topicId)) &&
      (!quizId || quizById.has(quizId));
  }

  async function summaries({ subjectId, topicId, quizId } = {}) {
    const { quizzes, quizById, quizzesBySubject, quizzesByTopic } = await catalog();
    if (quizId) {
      const quiz = quizById.get(quizId);
      return quiz && (!subjectId || quiz.subjectId === subjectId) && (!topicId || quiz.topicId === topicId) ? [quiz] : [];
    }
    if (topicId) {
      const items = quizzesByTopic.get(topicId) ?? [];
      return subjectId ? items.filter(quiz => quiz.subjectId === subjectId) : items;
    }
    return subjectId ? quizzesBySubject.get(subjectId) ?? [] : quizzes;
  }

  return {
    seed: db => seedContent(db, now),
    practiceCapacity(quizId) {
      return capacity(quizId, () => database.transaction('read', db => practiceCapacity(db, quizId)));
    },
    async practiceOptions() {
      return { ...await capacity(undefined, () => database.transaction('read', db => practiceCapacity(db))),
        paceSeconds: practicePaceSeconds };
    },
    async dailyPractice() {
      const dayMs = 86_400_000;
      const indiaOffset = 330 * 60_000;
      const day = Math.floor((now() + indiaOffset) / dayMs);
      const quizzes = (await catalog()).quizzes;
      return {
        quiz: quizzes[day % quizzes.length] ?? null,
        refreshAt: (day + 1) * dayMs - indiaOffset,
      };
    },
    async warmup(after = '') {
      const deck = await warmupDeck('', () => database.transaction('read', async db => {
        // Interleave subjects, and share the deck across concurrent dashboard loads.
        const rows = await db.all(`SELECT id ${approvedPool}
          ORDER BY ROW_NUMBER() OVER (PARTITION BY subject_id ORDER BY id), subject_id, id`);
        const ids = rows.map(row => row.id);
        return { ids, positions: new Map(ids.map((id, i) => [id, i])) };
      }));
      return database.transaction('read', async db => {
        const start = (deck.positions.get(after) ?? -1) + 1;
        let question;
        for (let i = 0; i < deck.ids.length && !question; i++) {
          const id = deck.ids[(start + i) % deck.ids.length];
          question = await db.get(`SELECT x.id, x.context, x.prompt, x.options, x.subject_id AS "subjectId", x.topic_id AS "topicId",
            s.title AS subject, ${creditFields('x', 'src')}
            FROM (SELECT x.* ${approvedPool} AND id=?) x JOIN subjects s ON s.id=x.subject_id
            JOIN sources src ON src.id=x.source_id`, id);
        }
        if (!question) return null;
        const { id, context, prompt, options, subjectId, topicId, subject } = question;
        return { id, context, prompt, subjectId, topicId, subject, options: questionOptions(options), ...questionCredit(question) };
      });
    },
    async answerWarmup(id, optionId) {
      const row = await database.get(`SELECT options, answer, explanation ${approvedPool}
        AND id=?`, id);
      if (!row) throw Object.assign(new Error('This warm-up question is no longer available.'), { statusCode: 404 });
      if (!questionOptions(row.options).some(option => option.id === optionId)) {
        throw Object.assign(new Error('Invalid option.'), { statusCode: 400 });
      }
      return optionId === String(row.answer + 1) ? { correct: true, explanation: row.explanation } : { correct: false };
    },
    async subjects() {
      return (await catalog()).subjects;
    },
    // Returns null for a subject the bank does not know, and skips topics without a playable quiz.
    async topicsOf(subjectId) {
      const { subjectTitles, topicsBySubject } = await catalog();
      return subjectTitles.has(subjectId) ? topicsBySubject.get(subjectId) ?? [] : null;
    },
    async quizzes(scope = {}) {
      const items = await summaries(scope);
      if (!scope.classLevel) return items;
      const ids = await classQuizzes(scope.classLevel, () => database.transaction('read', async db => {
        const rows = await db.all(`SELECT DISTINCT qq.quiz_id AS id
          FROM quiz_questions qq JOIN questions q ON q.id=qq.question_id JOIN sources s ON s.id=q.source_id
          WHERE ${questionClass}=?`, Number(scope.classLevel));
        return new Set(rows.map(row => row.id));
      }));
      return items.filter(quiz => ids.has(quiz.id));
    },
    async quiz(id) {
      return (await catalog()).quizById.get(id) ?? null;
    },
    known,
  };
}
