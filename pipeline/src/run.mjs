import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildQuizzes } from './build.mjs';
import { readSelection } from './catalog.mjs';
import { chunksFile, extractChapters } from './extract.mjs';
import { fetchChapters, listChapters, pdfFile } from './fetch.mjs';
import { generateChunks, planChunks } from './generate.mjs';
import { importCandidates, readCandidates } from './import.mjs';
import { setQuestionStatus } from './review.mjs';
import { syncCatalog } from './sync.mjs';
import { verifyQuestions } from './verify.mjs';

function spreadByBook(items, bookOf) {
  const books = [...Map.groupBy(items, bookOf).values()];
  const result = [];
  for (let index = 0; books.some(book => index < book.length); index++) {
    for (const book of books) if (index < book.length) result.push(book[index]);
  }
  return result;
}

export async function growBank(ctx, { scope = {}, llm, verifier, limit = 20, chapterLimit = 30,
  verifyLimit = 400, concurrency = 2, publish = false, log = () => {} }) {
  const books = readSelection().filter(book => !scope.sources?.length || scope.sources.includes(book.id));
  if (!books.length || scope.sources?.some(id => !books.some(book => book.id === id))) {
    throw new Error('Unknown source. Use a book ID from the content catalog.');
  }
  await syncCatalog(ctx.database);
  const selected = { ...scope, sources: books.map(book => book.id) };
  const chapters = (await listChapters(ctx.database, selected)).filter(chapter => chapter.topic_id);
  const needed = chapters.filter(chapter => chapter.status !== 'extracted' || !existsSync(chunksFile(ctx, chapter.source_id, chapter.number)));
  const queue = spreadByBook(needed, chapter => chapter.source_id);
  // Try untouched chapters before retrying failed downloads.
  queue.sort((a, b) => Number(a.status === 'failed') - Number(b.status === 'failed'));
  const batch = queue.slice(0, chapterLimit);
  const fetched = await fetchChapters(ctx, {
    chapters: batch.filter(chapter => !existsSync(pdfFile(ctx, chapter.source_id, chapter.number)) ||
      ['identified', 'failed'].includes(chapter.status)),
    log,
  });
  const ready = new Set((await listChapters(ctx.database, { ...selected, status: ['fetched', 'extracted'] })).map(chapter => chapter.id));
  const extraction = batch.filter(chapter => ready.has(chapter.id));
  const extracted = await extractChapters(ctx, { chapters: extraction, log });
  const { tasks } = await planChunks(ctx, selected);
  const coverage = await ctx.database.transaction('read', db => db.all(
    "SELECT source_id, COUNT(*) AS count FROM questions WHERE status IN ('draft', 'approved') AND origin = 'generated' GROUP BY source_id"));
  const counts = new Map(coverage.map(row => [row.source_id, Number(row.count)]));
  tasks.sort((a, b) => (counts.get(a.source) ?? 0) - (counts.get(b.source) ?? 0));
  const generated = await generateChunks(ctx, {
    tasks: spreadByBook(tasks, task => task.source).slice(0, limit), llm, concurrency, log,
  });
  // Re-import grounded files from this scope so interrupted runs resume before verification.
  const sourceIds = [...new Set(chapters.map(chapter => chapter.source_id))];
  const files = sourceIds.flatMap(id => {
    const dir = resolve(ctx.out, id);
    return existsSync(dir) ? readdirSync(dir).filter(name => name.endsWith('.json')).map(name => resolve(dir, name)) : [];
  });
  const imported = files.length
    ? await importCandidates(ctx, { files: readCandidates(files), requireGrounding: true })
    : null;
  const ids = imported?.groundedIds ?? [];
  const verified = await verifyQuestions(ctx, { llm: verifier, ids, limit: verifyLimit, concurrency, log });
  const built = publish && ids.length ? await publishVerified(ctx, ids) : null;
  return { fetched, extracted, generated, imported, verified, built, extractionFailures: extraction.length - extracted.extracted };
}

async function publishVerified(ctx, ids) {
  const approved = await setQuestionStatus(ctx.database, {
    status: 'approved', verifiedOnly: true, ids, checkedOnly: true,
  });
  const { created, waiting } = await buildQuizzes(ctx);
  return { approved, quizzes: created.length, waiting };
}
