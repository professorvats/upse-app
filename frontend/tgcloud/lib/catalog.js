import { quizzes, publicQuestion } from './bank/quizzes.js';
import { subjects, topics, quizSummary } from './bank/catalog.js';
import { practiceQuestions } from './bank/practice-bank.js';
import { mathsPractice } from './bank/school-maths.js';
import { curriculumSections } from './bank/curriculum-bank.js';

export class QuizError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function requireValue(condition, status, message) {
  if (!condition) throw new QuizError(status, message);
}

const summaries = quizzes.map(quizSummary);
const byId = new Map(quizzes.map((quiz) => [quiz.id, quiz]));
function enrich(question, topicId) {
  const subjectId = topics.find((topic) => topic.id === topicId).subjectId;
  return {
    ...question,
    topicId,
    subjectId,
    subject: subjects.find((subject) => subject.id === subjectId).title,
    context: '',
  };
}
const publicOptions = q => q.options.map((text, index) => ({ text, id: String(index + 1) }));
const pool = [
  ...quizzes.flatMap((quiz) => quiz.questions.map((question) => enrich(question, quiz.topicId))),
  ...[...practiceQuestions, ...mathsPractice].map((q) =>
    enrich(
      {
        id: q.id,
        prompt: q.prompt,
        explanation: q.explanation,
        correctOptionId: String(q.answer + 1),
        options: publicOptions(q),
      },
      q.topicId,
    ),
  ),
  ...curriculumSections.flatMap(({ source, chapter, questions }) => questions.map(q => ({
    id: q.id, prompt: q.prompt, explanation: q.explanation, context: '',
    correctOptionId: String(q.answer + 1), options: publicOptions(q),
    subjectId: chapter.subjectId, subject: subjects.find(subject => subject.id === chapter.subjectId).title,
    topicId: chapter.topicId, topic: chapter.topic, chapterId: chapter.id, chapter: chapter.title,
    sourceId: source.id, source: source.title, classLevel: String(source.classLevel), publisher: source.publisher,
  }))),
].filter((q) => new Set(q.options.map((o) => o.text.trim())).size === q.options.length).map(q => ({
  ...q,
  topic: q.topic ?? topics.find(topic => q.topicId === topic.id)?.title,
  classLevel: q.classLevel ?? (q.subjectId === 'school-maths' ? q.topicId.slice(6) : undefined),
}));
const counters = new Map();
const warmups = pool.slice().sort((a, b) => a.id.localeCompare(b.id)).map(q => {
  const position = counters.get(q.subjectId) ?? 0;
  counters.set(q.subjectId, position + 1);
  return { q, position };
}).sort((a, b) => a.position - b.position || a.q.subjectId.localeCompare(b.q.subjectId)).map(entry => entry.q);

export function page(query, fallback = 50) {
  const limit = Number(query.limit ?? fallback),
    offset = Number(query.offset ?? 0);
  requireValue(
    Number.isSafeInteger(limit) && limit > 0 && limit <= 100 && Number.isSafeInteger(offset) && offset >= 0,
    400,
    'Invalid page.',
  );
  return { limit, offset };
}

export function catalog(path, query, body, method) {
  requireValue(query.search === undefined || typeof query.search === 'string', 400, 'Invalid search term.');
  if (path === '/warmup/answer' && method === 'POST') {
    const q = pool.find((q) => q.id === body.questionId);
    requireValue(q, 404, 'Question not found.');
    requireValue(
      q.options.some((o) => o.id === body.optionId),
      400,
      'Invalid option.',
    );
    return q.correctOptionId === body.optionId
      ? { correct: true, explanation: q.explanation }
      : { correct: false };
  }
  if (method !== 'GET') return;
  if (path === '/practice/capacity') {
    const quiz = query.quizId && byId.get(query.quizId);
    requireValue(!query.quizId || quiz, 404, 'Quiz not found.');
    return { available: practiceCandidates(quiz && quizSummary(quiz)).length };
  }
  if (path === '/library') return libraryTopics(query);
  if (path === '/warmup') {
    const q = warmups[(warmups.findIndex(q => q.id === query.after) + 1) % warmups.length];
    return { question: { ...publicQuestion(q, 0), context: q.context ?? '' } };
  }
  if (path === '/subjects')
    return {
      subjects: subjects.map((s) => ({
        ...s,
        topicCount: topics.filter((t) => t.subjectId === s.id).length,
      })),
    };
  const [, kind, id, action] = path.split('/');
  if (kind === 'subjects' && action === 'topics')
    return {
      topics: topics
        .filter((t) => t.subjectId === id)
        .map((t) => ({ ...t, quizCount: summaries.filter((q) => q.topicId === t.id).length })),
    };
  if (kind === 'topics' && action === 'quizzes')
    return { quizzes: summaries.filter((q) => q.topicId === id) };
  if (kind !== 'quizzes') return;
  if (id) {
    const quiz = summaries.find((q) => q.id === id);
    requireValue(quiz, 404, 'Quiz not found.');
    return { quiz };
  }
  const { limit, offset } = page(query);
  const rows = summaries.filter(
    (q) =>
      (!query.subjectId || q.subjectId === query.subjectId) &&
      (!query.topicId || q.topicId === query.topicId) &&
      (!query.classLevel || (q.subjectId === 'school-maths' && q.topicId === 'class-' + query.classLevel)) &&
      q.title.toLowerCase().includes((query.search ?? '').toLowerCase()),
  );
  return { quizzes: rows.slice(offset, offset + limit), total: rows.length };
}

const dimensions = {
  subjectId: q => q.subject,
  classLevel: q => q.classLevel && 'Class ' + q.classLevel,
  topicId: q => q.topic,
  sourceId: q => q.source,
  chapterId: q => q.chapter && q.chapter + ' · ' + q.source,
};
const keys = Object.keys(dimensions);

function libraryScope(query) {
  requireValue(query && typeof query === 'object' && !Array.isArray(query) &&
    (query.search === undefined || (typeof query.search === 'string' && query.search.length <= 100)) &&
    keys.every(key => !query[key] || (typeof query[key] === 'string' && /^[a-z0-9-]{1,100}$/.test(query[key]))),
  400, 'Invalid quiz filters.');
  const applied = Object.fromEntries(keys.filter(key => query[key]).map(key => [key, query[key]]));
  const words = query.search?.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const searchable = pool.filter(q => {
    const text = [q.subject, q.topic, dimensions.classLevel(q), q.source, q.chapter, q.publisher, q.prompt].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  });
  return { applied, searchable, matches: q => keys.every(key => !applied[key] || q[key] === applied[key]) };
}

function libraryTopics(query) {
  const { applied, searchable, matches } = libraryScope(query);
  const paged = query.view === 'topics' && query.limit !== undefined;
  const matching = searchable.filter(matches);
  const options = Object.fromEntries(keys.map(key => [key, new Map()]));
  const bookClasses = new Map();
  const groups = new Map();
  for (const q of searchable) {
    const mismatches = keys.filter(key => applied[key] && q[key] !== applied[key]);
    if (mismatches.length <= 1) {
      for (const key of mismatches.length ? mismatches : keys) {
        const label = dimensions[key](q);
        if (label) options[key].set(q[key], label);
        if (label && key === 'sourceId' && q.classLevel) bookClasses.set(q.sourceId, q.classLevel);
      }
    }
    if (mismatches.length || !q.topicId) continue;
    const item = groups.get(q.topicId) ?? {
      topicId: q.topicId, title: q.topic, subjectId: q.subjectId, subject: q.subject, available: 0,
    };
    item.available++;
    groups.set(q.topicId, item);
  }
  const bookNames = Array.from(options.sourceId.values());
  for (const [id, title] of options.sourceId) {
    if (bookClasses.has(id) && bookNames.indexOf(title) !== bookNames.lastIndexOf(title)) {
      options.sourceId.set(id, title + ' · Class ' + bookClasses.get(id));
    }
  }
  const facetKeys = paged ? ['classLevel', 'subjectId', 'chapterId'] : keys;
  if (paged && !(applied.classLevel && applied.subjectId)) {
    for (const id of options.chapterId.keys()) if (id !== applied.chapterId) options.chapterId.delete(id);
  }
  const facets = Object.fromEntries(facetKeys.map(key => [key, Array.from(options[key], ([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }))]));
  const topics = [...groups.values()].sort((a, b) => a.subject.localeCompare(b.subject) || b.available - a.available ||
    a.title.localeCompare(b.title, 'en', { numeric: true }) || a.topicId.localeCompare(b.topicId));
  const overview = { available: matching.length, applied, facets };
  if (!paged) return { quizzes: [], total: 0, ...overview, topics };
  const { limit, offset } = page(query);
  return { quizzes: [], total: 0, ...(offset ? {} : overview), topics: topics.slice(offset, offset + limit),
    topicTotal: topics.length, next: offset + limit < topics.length ? offset + limit : null };
}

export function selectCurated(scope, count) {
  requireValue(Number.isInteger(count) && count >= 0 && count <= 120, 400, 'Choose a valid question count.');
  const { applied, searchable, matches } = libraryScope(scope);
  const candidates = searchable.filter(matches);
  const max = Math.min(120, candidates.length);
  requireValue(max > 0 && count <= max, 409, 'There are too few questions matching these filters.');
  const upper = Math.min(max, 20);
  const lower = Math.min(max, 3);
  const size = count || lower + Math.floor(Math.random() * (upper - lower + 1));
  shuffle(candidates);
  const sample = candidates.slice(0, size);
  const common = (key, fallback) => sample[0][key] && sample.every(q => q[key] === sample[0][key]) ? sample[0][key] : fallback;
  const subject = common('subject', 'Mixed subjects');
  return {
    id: 'curated-' + scopeHash(JSON.stringify([applied, scope.search ?? ''])),
    title: common('chapter', null) ?? common('topic', null) ?? (subject === 'Mixed subjects' ? 'Curated quiz' : subject + ' practice'),
    subject, subjectId: common('subjectId', null), topicId: common('topicId', null),
    randomCount: count === 0, sessionMinutes: size * 1.2, questions: sample,
  };
}

function scopeHash(scope) {
  let hash = 0xcbf29ce484222325n;
  for (const character of scope) hash = BigInt.asUintN(64, (hash ^ BigInt(character.codePointAt(0))) * 0x100000001b3n);
  return hash.toString(16);
}

function shuffle(candidates) {
  for (let i = candidates.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[other]] = [candidates[other], candidates[i]];
  }
}

function practiceCandidates(scope) {
  return pool.filter((q) =>
    scope
      ? q.subjectId === scope.subjectId && (scope.subjectId !== 'school-maths' || q.topicId === scope.topicId)
      : !['school-maths', 'csat'].includes(q.subjectId),
  );
}

export function selectQuiz(id, count, mixed = false, minutes, previousCount) {
  const quiz = id ? byId.get(id) : null;
  requireValue(!id || quiz, 404, 'Quiz not found.');
  if (!quiz && !mixed) return { id: '', title: 'Quiz room', subject: '', questions: [] };
  if (quiz && (count == null || count === -1)) return { ...quiz, ...quizSummary(quiz) };
  requireValue(
    minutes !== undefined
      ? Number.isInteger(minutes) && minutes >= 2 && minutes <= 1440
      : Number.isInteger(count) && count >= 0 && count <= 120,
    400,
    'Choose a valid question count or session duration.',
  );
  const scope = quiz && quizSummary(quiz);
  const candidates = practiceCandidates(scope);
  shuffle(candidates);
  if (scope)
    candidates.sort((a, b) => Number(b.topicId === scope.topicId) - Number(a.topicId === scope.topicId));
  const max = Math.min(120, candidates.length);
  const lower = Math.min(max, scope ? 5 : 10);
  const upper = scope ? Math.min(max, 20) : max;
  const size = minutes
    ? Math.floor((minutes * 60) / 72)
    : count || previousCount || lower + Math.floor(Math.random() * (upper - lower + 1));
  requireValue(
    (count !== 0 || max > 0) && size <= candidates.length,
    409,
    'Too few questions are available. Choose a smaller or published set.',
  );
  return {
    ...scope,
    id: id || (minutes ? 'gs-practice-' + minutes : 'gs-mixed-' + size),
    title: scope?.title ?? 'General Studies practice',
    subject: scope?.subject ?? 'General Studies',
    publishedCount: scope?.questionCount,
    randomCount: count === 0,
    sessionMinutes: minutes ?? size * 1.2,
    questions: candidates.slice(0, size),
  };
}

export { quizSummary, publicQuestion };
