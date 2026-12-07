import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { readSelection, readTaxonomy } from './catalog.mjs';
import { chunkFile, chunksFile } from './extract.mjs';
import { listChapters } from './fetch.mjs';
import { ensureDir } from './http.mjs';
import { recordRun } from './runs.mjs';

const pad = number => String(number).padStart(2, '0');
export const candidateFile = (ctx, source, chapter, chunk) => `${ctx.out}/${source}/ch${pad(chapter)}-${chunk}.json`;
export const promptFile = new URL('../prompts/generate.md', import.meta.url);

// The densest we ask a model to work: a chunk of this many words has only so many distinct angles on
// its facts, and asking for more produces rewordings the dedupe step would flag anyway.
export const questionFloor = 50;

/** How many words of source text one question may lean on: the `--density` for books without a target,
 *  and for books with one, their words spread over the target — never denser than the floor. */
export function bookDensity(totalWords, target, fallback = 140) {
  return target ? Math.max(questionFloor, Math.round(totalWords / target)) : fallback;
}

/** The chunks still waiting for questions: extracted, mapped to a topic, with no candidate file yet. */
export async function planChunks(ctx, { sources, priority, force = false, density = 140, minimumWords = 150 } = {}) {
  const books = new Map(readSelection().map(book => [book.id, book]));
  const taxonomy = readTaxonomy();
  const subjectTitle = new Map(taxonomy.subjects.map(subject => [subject.id, subject.title]));
  const topics = new Map(taxonomy.topics.map(topic => [topic.id, `${topic.id} — ${topic.title} (${subjectTitle.get(topic.subjectId)})`]));
  const pending = [];
  let unmapped = 0;
  for (const chapter of await listChapters(ctx.database, { sources, priority, status: ['extracted'] })) {
    const book = books.get(chapter.source_id);
    const defaultTopic = chapter.topic_id ?? book?.defaultTopic ?? null;
    // A chapter nobody has mapped to a topic yet is left alone, and counted.
    if (!book || !defaultTopic) { unmapped += 1; continue; }
    const path = chunksFile(ctx, chapter.source_id, chapter.number);
    if (!existsSync(path)) continue;
    const { title, chunks } = JSON.parse(readFileSync(path, 'utf8'));
    pending.push({ chapter, book, defaultTopic, title, chunks });
  }
  // A book's density comes from all of its text, so questions already generated count toward its target.
  const perBook = new Map();
  for (const { chapter, book, chunks } of pending) {
    const entry = perBook.get(chapter.source_id) ?? { id: chapter.source_id, title: chapter.source_title,
      classLevel: chapter.class_level, target: book.target ?? null, words: 0, projected: 0, density: density };
    entry.words += chunks.reduce((sum, chunk) => sum + chunk.words, 0);
    perBook.set(chapter.source_id, entry);
  }
  for (const entry of perBook.values()) {
    entry.density = bookDensity(entry.words, entry.target, density);
    entry.projected = 0;
  }
  const tasks = [];
  for (const { chapter, book, defaultTopic, title, chunks } of pending) {
    const { density: wordsPerQuestion } = perBook.get(chapter.source_id);
    for (const chunk of chunks) {
      const outFile = candidateFile(ctx, chapter.source_id, chapter.number, chunk.index);
      const count = Math.max(3, Math.round(chunk.words / wordsPerQuestion));
      perBook.get(chapter.source_id).projected += count;
      if (chunk.words < minimumWords || (!force && existsSync(outFile))) continue;
      tasks.push({
        source: chapter.source_id,
        chapter: chapter.number,
        chunk: chunk.index,
        pages: chunk.pages,
        words: chunk.words,
        count,
        textFile: chunkFile(ctx, chapter.source_id, chapter.number, chunk.index),
        outFile,
        book: chapter.source_title,
        publisher: book.publisher ?? 'NCERT',
        classLevel: chapter.class_level,
        title,
        topics: book.topics.map(id => topics.get(id)).join('; '),
        defaultTopic,
      });
    }
  }
  return { tasks, unmapped, books: [...perBook.values()].sort((a, b) => a.id.localeCompare(b.id)) };
}

// What the library aims to hold per class, however the questions are spread over its books.
export const classGoals = { 6: 1000, 7: 1000, 8: 1000, 9: 4000, 10: 4000, 11: 4000, 12: 4000 };

/** Each class's questions rolled up against its goal — the number that matters to players, who pick a
 *  class and subject rather than a book. */
export function classRollup(books, goals = classGoals) {
  const classes = new Map();
  for (const book of books) {
    const entry = classes.get(book.classLevel) ?? { class: book.classLevel, goal: goals[book.classLevel] ?? null, words: 0, projected: 0 };
    entry.words += book.words;
    entry.projected += book.projected;
    classes.set(book.classLevel, entry);
  }
  return [...classes.values()].sort((a, b) => a.class - b.class);
}

/** The chat messages for one chunk: the contract in prompts/generate.md, then the source text. */
export function renderPrompt(task, template) {
  return [
    { role: 'system', content: template.replace('{{count}}', String(task.count)) },
    { role: 'user', content: [
      `BOOK: ${task.book} (${task.publisher ?? 'NCERT'}, Class ${task.classLevel}), chapter ${task.chapter}: ${task.title}`,
      `TOPICS (use the id as "topic"): ${task.topics}`,
      `DEFAULT TOPIC: ${task.defaultTopic}`,
      'SOURCE TEXT (page markers such as [p. 12] give the locator):',
      readFileSync(task.textFile, 'utf8'),
    ].join('\n\n') },
  ];
}

export async function generateChunk(ctx, llm, task, template) {
  const reply = await llm.json(renderPrompt(task, template), { maxTokens: Math.max(4000, task.count * 350) });
  const questions = Array.isArray(reply) ? reply : reply?.questions;
  if (!Array.isArray(questions) || !questions.length) throw new Error('The model returned no questions.');
  ensureDir(task.outFile);
  const tempFile = `${task.outFile}.${randomUUID()}.tmp`;
  writeFileSync(tempFile, JSON.stringify({
    source: task.source, chapter: task.chapter, chunk: task.chunk, pages: task.pages, producer: 'llm', model: llm.model,
    questions: questions.map((question, index) => ({ key: `q${index + 1}`, ...question })),
  }, null, 1) + '\n');
  renameSync(tempFile, task.outFile);
}

/** Writes one candidate file per chunk. A chunk whose file exists is not asked for again. */
export async function generateChunks(ctx, { tasks, llm, concurrency = 2, log = () => {}, now = Date.now }) {
  const template = readFileSync(promptFile, 'utf8');
  const startedAt = now();
  const queue = [...tasks];
  const failures = [];
  let written = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    for (let task = queue.shift(); task; task = queue.shift()) {
      const name = `${task.source} ch${pad(task.chapter)}-${task.chunk}`;
      try {
        await generateChunk(ctx, llm, task, template);
        written += 1;
        log(`wrote ${name}  (${task.words} words, about ${task.count} questions)`);
      } catch (error) {
        failures.push(`${name}: ${error.message}`);
        log(`FAILED ${name}: ${error.message}`);
      }
    }
  }));
  await ctx.database.transaction('write', db => recordRun(db, {
    stage: 'generate', label: `${tasks.length} chunks`, model: llm.model, startedAt, finishedAt: now(),
    stats: { written, failed: failures.length },
  }));
  return { written, failures };
}
