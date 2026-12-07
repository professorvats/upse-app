import { readNcertCatalog, readResources, readSelection, readTaxonomy } from './catalog.mjs';

// Puts the taxonomy and the selected textbooks, with a row per chapter, into the bank. Running it
// again is safe: titles and topics are brought up to date, chapters are never removed.
export async function syncCatalog(database, { books, taxonomy = readTaxonomy(), now = Date.now } = {}) {
  books ??= readSelection({ taxonomy, ncert: readNcertCatalog() });
  const ncertLicense = readResources().licenses['ncert-textbook'];
  const subjectOf = new Map(taxonomy.topics.map(topic => [topic.id, topic.subjectId]));
  const time = now();
  // Lower numbers are generated first.
  const priority = ['core', 'foundation', 'optional'];
  return database.transaction('write', async db => {
    for (const subject of taxonomy.subjects) {
      await db.run(`INSERT INTO subjects (id, title, sort_order) VALUES (?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET title = excluded.title, sort_order = excluded.sort_order`, subject.id, subject.title, subject.sort_order);
    }
    for (const topic of taxonomy.topics) {
      await db.run(`INSERT INTO topics (id, subject_id, title, sort_order) VALUES (?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET subject_id = excluded.subject_id, title = excluded.title, sort_order = excluded.sort_order`,
      topic.id, topic.subjectId, topic.title, topic.sort_order);
    }
    let chapterCount = 0;
    for (const book of books) {
      const license = book.license ?? ncertLicense;
      const subjectId = subjectOf.get(book.defaultTopic ?? book.chapters.find(chapter => chapter.topic)?.topic) ?? null;
      await db.run(`INSERT INTO sources (id, kind, title, publisher, code, class_level, subject_id, language, priority, url, license, license_url, reuse, notes, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'en', ?, ?, ?, ?, 'generate', ?, ?)
        ON CONFLICT (id) DO UPDATE SET kind = excluded.kind, title = excluded.title, publisher = excluded.publisher, code = excluded.code, class_level = excluded.class_level,
          subject_id = excluded.subject_id, priority = excluded.priority, url = excluded.url, license = excluded.license,
          license_url = excluded.license_url, notes = excluded.notes`,
      book.id, book.kind ?? 'textbook', book.title, book.publisher ?? 'NCERT', book.code, book.classLevel, subjectId, priority.indexOf(book.priority) + 1, book.url, license.id,
      license.url, book.edition ?? null, time);
      const curated = new Map(book.chapters.map(chapter => [chapter.number, chapter]));
      for (let number = 1; number <= book.chapterCount; number++) {
        const curatedChapter = curated.get(number);
        const values = [`${book.id}-ch${String(number).padStart(2, '0')}`, book.id, number,
          curatedChapter?.title ?? `Chapter ${number}`, curatedChapter?.topic ?? null, book.chapterUrl(number), time];
        // A title from the selection is authoritative; otherwise a title read from the PDF is kept.
        await db.run(curatedChapter?.title
          ? `INSERT INTO chapters (id, source_id, number, title, topic_id, url, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT (source_id, number) DO UPDATE SET title = excluded.title, topic_id = excluded.topic_id, url = excluded.url`
          : `INSERT INTO chapters (id, source_id, number, title, topic_id, url, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT (source_id, number) DO UPDATE SET topic_id = excluded.topic_id, url = excluded.url`, ...values);
        chapterCount += 1;
      }
    }
    return { subjects: taxonomy.subjects.length, topics: taxonomy.topics.length, sources: books.length, chapters: chapterCount };
  });
}
