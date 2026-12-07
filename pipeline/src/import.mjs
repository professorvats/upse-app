import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { nearDuplicateThreshold, fingerprint, normalizeWording, wordingTokens } from '../../backend/src/wording.js';
import { readSelection } from './catalog.mjs';
import { chunksFile } from './extract.mjs';
import { validateQuestion } from './validate.mjs';
import { recordRun } from './runs.mjs';

// Two runs over the same file always give a question the same id, in every database.
export const questionId = (sourceId, originKey) => 'q-' + createHash('sha256').update(`${sourceId}/${originKey}`).digest('hex').slice(0, 24);

const columns = ['id', 'wording_hash', 'answer_hash', 'context', 'prompt', 'options', 'answer', 'explanation', 'subject_id', 'topic_id',
  'difficulty', 'tags', 'source_id', 'chapter_id', 'origin', 'origin_key', 'locator', 'excerpt', 'near_duplicate_of'];
// What a re-imported item is compared on to tell a revision from an unchanged question.
const compared = ['wording_hash', 'answer_hash', 'context', 'prompt', 'options', 'answer', 'explanation', 'subject_id', 'topic_id',
  'difficulty', 'tags', 'locator', 'excerpt'];
const pad = number => String(number).padStart(2, '0');
const wordingOf = question => `${question.context} ${question.prompt} ${question.options.join(' ')}`;

// The questions of one subject, indexed by word, to find the one a new question is almost identical to.
class SimilarQuestions {
  constructor() {
    this.tokens = new Map();
    this.postings = new Map();
  }

  add(id, text) {
    this.tokens.set(id, wordingTokens(text));
    for (const word of this.tokens.get(id)) {
      if (!this.postings.has(word)) this.postings.set(word, new Set());
      this.postings.get(word).add(id);
    }
  }

  /** The most similar other question, and how much wording they share (0 to 1). */
  nearest(id, text) {
    const words = wordingTokens(text);
    const shared = new Map();
    for (const word of words) {
      for (const other of this.postings.get(word) ?? []) {
        if (other !== id) shared.set(other, (shared.get(other) ?? 0) + 1);
      }
    }
    let best = null;
    for (const [other, common] of shared) {
      const similarity = common / (words.size + this.tokens.get(other).size - common);
      if (!best || similarity > best.similarity) best = { id: other, similarity };
    }
    return best;
  }
}

// The text a chunk was written from, normalised so a quote is found despite spacing and punctuation.
const chunkText = (ctx, file) => {
  const path = chunksFile(ctx, file.source, file.chapter);
  if (!existsSync(path)) return null;
  const chunk = JSON.parse(readFileSync(path, 'utf8')).chunks.find(item => item.index === file.chunk);
  return chunk ? normalizeWording(chunk.paragraphs.map(paragraph => paragraph.text).join(' ')) : null;
};

/** Candidate files as `{ source, chapter, chunk, questions }`: one per chunk of a chapter. */
export function readCandidates(paths) {
  return paths.map(path => {
    const file = JSON.parse(readFileSync(path, 'utf8'));
    const wellFormed = /^[a-z0-9-]+$/.test(file.source ?? '') && Number.isInteger(file.chapter) && Number.isInteger(file.chunk) && Array.isArray(file.questions);
    if (!wellFormed) throw new Error(`${path}: expected { source, chapter, chunk, questions }.`);
    return { ...file, path };
  });
}

/**
 * Checks every candidate, keeps out anything that repeats a question already in the bank, and loads
 * the rest as drafts. Nothing loaded here reaches players until `approve` says so.
 */
export async function importCandidates(ctx, { files, requireGrounding = false, near = nearDuplicateThreshold, now = Date.now }) {
  const startedAt = now();
  const books = new Map(readSelection().map(book => [book.id, book]));
  const state = await ctx.database.transaction('read', async db => ({
    topics: await db.all('SELECT id, subject_id FROM topics'),
    chapters: await db.all('SELECT id, topic_id FROM chapters'),
    questions: await db.all(`SELECT id, wording_hash, answer_hash, source_id, origin_key, subject_id, topic_id, status, context, prompt, options,
      answer, explanation, difficulty, tags, locator, excerpt
      FROM questions`),
  }));
  const subjectOf = new Map(state.topics.map(topic => [topic.id, topic.subject_id]));
  const chapterTopic = new Map(state.chapters.map(chapter => [chapter.id, chapter.topic_id]));
  const byWording = new Map();
  const byAnswer = new Map();
  const byOrigin = new Map();
  const similar = new Map();
  const similarIn = subjectId => {
    if (!similar.has(subjectId)) similar.set(subjectId, new SimilarQuestions());
    return similar.get(subjectId);
  };
  const remember = row => {
    byWording.set(row.wording_hash, row);
    byAnswer.set(row.answer_hash, row);
    byOrigin.set(`${row.source_id}|${row.origin_key}`, row);
  };
  for (const row of state.questions) {
    remember(row);
    if (row.status !== 'rejected') similarIn(row.subject_id).add(row.id, wordingOf({ ...row, options: JSON.parse(row.options) }));
  }

  const inserted = [];
  const revised = [];
  const groundedIds = [];
  const outcome = { candidates: 0, inserted: 0, revised: 0, unchanged: 0, nearIdentical: 0, excerptUnverified: 0, duplicates: {}, invalid: {}, rejected: [] };
  const count = (group, code) => { outcome[group][code] = (outcome[group][code] ?? 0) + 1; };

  for (const file of files) {
    const book = books.get(file.source);
    const chapterId = `${file.source}-ch${pad(file.chapter)}`;
    const known = Boolean(book) && chapterTopic.has(chapterId);
    // The text the chunk was written from, when it is still on this machine.
    const sourceText = known ? chunkText(ctx, file) : null;
    const keys = new Set();
    for (const candidate of file.questions) {
      outcome.candidates += 1;
      const where = `${file.source} ch${pad(file.chapter)}-${file.chunk} ${candidate?.key ?? '(no key)'}`;
      if (!known) { count('invalid', 'unknown-chapter'); outcome.rejected.push(`${where}: unknown-chapter`); continue; }
      const { problems, question } = validateQuestion(candidate, { allowedTopics: book.topics, sourceText });
      if (requireGrounding && sourceText === null) problems.push('source-text-unavailable');
      if (candidate?.key && keys.has(candidate.key)) problems.push('key-repeated-in-file');
      keys.add(candidate?.key);
      if (problems.length) {
        for (const code of problems) count('invalid', code);
        outcome.rejected.push(`${where}: ${problems.join(', ')}`);
        continue;
      }
      if (sourceText === null) outcome.excerptUnverified += 1;

      // A question takes the topic it was given, else its chapter's, else its book's default.
      const topic = question.topic ?? chapterTopic.get(chapterId) ?? book.defaultTopic ?? null;
      if (!topic || !subjectOf.has(topic)) { count('invalid', 'no-topic'); outcome.rejected.push(`${where}: no-topic`); continue; }
      const mappedTopic = chapterTopic.get(chapterId) ?? book.defaultTopic;
      if (mappedTopic && subjectOf.get(mappedTopic) !== subjectOf.get(topic)) {
        count('invalid', 'chapter-subject-mismatch');
        outcome.rejected.push(`${where}: chapter-subject-mismatch`);
        continue;
      }
      const { wordingHash, answerHash } = fingerprint(question);
      const originKey = `ch${pad(file.chapter)}-${file.chunk}/${candidate.key}`;
      const row = {
        id: questionId(file.source, originKey),
        wording_hash: wordingHash,
        answer_hash: answerHash,
        context: question.context,
        prompt: question.prompt,
        options: JSON.stringify(question.options),
        answer: question.answer,
        explanation: question.explanation,
        subject_id: subjectOf.get(topic),
        topic_id: topic,
        difficulty: question.difficulty,
        tags: JSON.stringify(question.tags),
        chapter_id: chapterId,
        origin: 'generated',
        origin_key: originKey,
        locator: question.locator,
        excerpt: question.excerpt,
        near_duplicate_of: null,
        source_id: file.source,
        status: 'draft',
      };
      const earlier = byOrigin.get(`${file.source}|${originKey}`);
      const clash = byWording.get(wordingHash) ?? byAnswer.get(answerHash);
      if (clash && clash.id !== row.id) {
        // Another question already has this wording, or this stem with this answer.
        const code = clash.wording_hash === wordingHash
          ? (clash.answer_hash === answerHash ? 'duplicate-wording' : 'duplicate-conflicting-answer') : 'duplicate-answer';
        count('duplicates', code);
        outcome.rejected.push(`${where}: ${code} (already ${clash.id})`);
        continue;
      }
      if (sourceText !== null) groundedIds.push(row.id);
      if (earlier && compared.every(name => row[name] === earlier[name])) {
        // The same item, unchanged: importing the file again changes nothing.
        outcome.unchanged += 1;
        continue;
      }
      const match = similarIn(row.subject_id).nearest(row.id, wordingOf(question));
      if (match && match.similarity >= near) {
        // Allowed, because the wording differs; a reviewer should still see the two together.
        row.near_duplicate_of = match.id;
        outcome.nearIdentical += 1;
      }
      // The same item returned changed: it is revised in place and goes back to review.
      if (earlier) revised.push(row); else inserted.push(row);
      outcome[earlier ? 'revised' : 'inserted'] += 1;
      // Forget the wording a revised question no longer has, then remember the new one.
      if (earlier && byWording.get(earlier.wording_hash)?.id === earlier.id) byWording.delete(earlier.wording_hash);
      if (earlier && byAnswer.get(earlier.answer_hash)?.id === earlier.id) byAnswer.delete(earlier.answer_hash);
      remember(row);
      similarIn(row.subject_id).add(row.id, wordingOf(question));
    }
  }

  const time = now();
  await ctx.database.transaction('write', async db => {
    const names = [...columns, 'status', 'created_at', 'updated_at'].join(', ');
    const slot = '(' + [...columns, 0, 0, 0].map(() => '?').join(', ') + ')';
    for (let offset = 0; offset < inserted.length; offset += 100) {
      const batch = inserted.slice(offset, offset + 100).map(row => [...columns.map(name => row[name]), 'draft', time, time]);
      await db.run(`INSERT INTO questions (${names}) VALUES ${batch.map(() => slot).join(', ')}`, ...batch.flat());
    }
    const changed = [...compared, 'near_duplicate_of'];
    for (const row of revised) {
      await db.run(`UPDATE questions SET ${changed.map(name => `${name} = ?`).join(', ')}, status = 'draft', verification = NULL, updated_at = ? WHERE id = ?`,
        ...changed.map(name => row[name]), time, row.id);
    }
    await recordRun(db, {
      stage: 'import',
      label: files.length === 1 ? files[0].path.split('/').slice(-3).join('/') : `${files.length} files`,
      stats: { candidates: outcome.candidates, inserted: outcome.inserted, revised: outcome.revised, unchanged: outcome.unchanged,
        nearIdentical: outcome.nearIdentical, duplicates: outcome.duplicates, invalid: outcome.invalid },
      startedAt,
      finishedAt: time,
    });
  });
  return requireGrounding ? { ...outcome, groundedIds } : outcome;
}
