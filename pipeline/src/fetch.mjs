import { existsSync, readFileSync, statSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { download, ensureDir, userAgent } from './http.mjs';
import { pageCount } from './pdftext.mjs';

const two = number => String(number).padStart(2, '0');
export const pdfFile = (ctx, sourceId, number) => `${ctx.cache}/pdf/${sourceId}/ch${two(number)}.pdf`;

/** Chapter rows joined to their book, in generation order. */
export function listChapters(database, { sources, priority, status } = {}) {
  const filters = [];
  const values = [];
  if (sources?.length) { filters.push(`s.id IN (${sources.map(() => '?').join(', ')})`); values.push(...sources); }
  if (priority) { filters.push('s.priority <= ?'); values.push({ core: 1, foundation: 2, optional: 3 }[priority]); }
  if (status?.length) { filters.push(`c.status IN (${status.map(() => '?').join(', ')})`); values.push(...status); }
  return database.transaction('read', db => db.all(`SELECT c.id, c.number, c.title, c.status, c.pages, c.word_count, c.topic_id, c.url,
    s.id AS source_id, s.code, s.title AS source_title, s.class_level, s.priority, s.notes AS edition
    FROM chapters c JOIN sources s ON s.id = c.source_id ${filters.length ? 'WHERE ' + filters.join(' AND ') : ''}
    ORDER BY s.priority, s.class_level, s.id, c.number`, ...values));
}

/** Downloads each chapter from NCERT and records that it arrived whole. A failure is recorded on the
 *  chapter and the run carries on, so a later run only fetches what is still missing. */
export async function fetchChapters(ctx, { chapters, force = false, pause = 600, log = () => {} }) {
  let fetched = 0;
  let failed = 0;
  for (const chapter of chapters) {
    const file = pdfFile(ctx, chapter.source_id, chapter.number);
    let pages = 0;
    let error = null;
    try {
      if (!force && existsSync(file)) pages = await pageCount(readFileSync(file)).catch(() => 0);
      if (!pages) {
        ensureDir(file);
        await download(chapter.url, file, { headers: { 'user-agent': userAgent } });
        pages = await pageCount(readFileSync(file));
      }
      fetched += 1;
      log(`${chapter.code} ch${two(chapter.number)}  ${pages} pages  ${(statSync(file).size / 1e6).toFixed(1)} MB`);
    } catch (failure) {
      failed += 1;
      error = failure.message.slice(0, 300);
      log(`${chapter.code} ch${two(chapter.number)}  FAILED  ${error}`);
    }
    const mark = pages ? "status = 'fetched', pages = ?, error = NULL" : "status = 'failed', error = ?";
    await ctx.database.transaction('write', db => db.run(`UPDATE chapters SET ${mark}, updated_at = ? WHERE id = ?`,
      ...(pages ? [pages] : [error]), Date.now(), chapter.id));
    if (pages) await delay(pause);
  }
  return { fetched, failed };
}
