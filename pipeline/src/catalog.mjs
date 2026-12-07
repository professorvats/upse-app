import { readFileSync } from 'node:fs';
import { ncertIndex } from './ncert-catalog.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../catalog/${name}`, import.meta.url), 'utf8'));
export const readNcertCatalog = () => read('ncert-textbooks.json');
export const readNcertExemplars = () => read('ncert-exemplars.json').books;
export const readResources = () => read('resources.json');

// Flattens the UPSC taxonomy (pipeline/catalog/taxonomy.json) and checks it against itself.
export function readTaxonomy(taxonomy = read('taxonomy.json')) {
  const subjects = [];
  const topics = [];
  for (const [order, subject] of taxonomy.subjects.entries()) {
    if (subjects.some(other => other.id === subject.id)) throw new Error(`Subject ${subject.id} is listed twice in taxonomy.json.`);
    subjects.push({ id: subject.id, title: subject.title, sort_order: order });
    for (const [position, topic] of subject.topics.entries()) {
      if (topics.some(other => other.id === topic.id)) throw new Error(`Topic ${topic.id} is listed twice in taxonomy.json.`);
      topics.push({ id: topic.id, title: topic.title, subjectId: subject.id, sort_order: position, starter: Boolean(topic.starter) });
    }
  }
  return { subjects, topics };
}

/** The selected books — textbooks and, with `kind: "exemplar"`, NCERT's Exemplar Problems — each joined to
 *  NCERT's own listing of it, and checked against the taxonomy. */
export function readSelection({ taxonomy = readTaxonomy(), selection = read('selection.json'), ncert = readNcertCatalog(),
  exemplars = readNcertExemplars(), licensed = read('licensed-books.json') } = {}) {
  const byCode = new Map(ncert.books.filter(book => book.language === 'en').map(book => [book.code, book]));
  const exemplarByCode = new Map(exemplars.filter(book => book.language === 'en').map(book => [book.code, book]));
  const topicSubject = new Map(taxonomy.topics.map(topic => [topic.id, topic.subjectId]));
  const ids = new Set();
  const ncertBooks = selection.books.map(entry => {
    const label = entry.id ?? entry.code;
    const exemplar = entry.kind === 'exemplar';
    const listed = (exemplar ? exemplarByCode : byCode).get(entry.code);
    if (!listed) throw new Error(`${label}: NCERT does not list an English ${exemplar ? 'exemplar book' : 'book'} with code ${entry.code} any more.`);
    if (ids.has(entry.id)) throw new Error(`${label}: the id is used by two books.`);
    ids.add(entry.id);
    for (const topic of entry.topics ?? []) {
      if (!topicSubject.has(topic)) throw new Error(`${label}: topic ${topic} is not in taxonomy.json.`);
    }
    if (entry.defaultTopic && !entry.topics?.includes(entry.defaultTopic)) {
      throw new Error(`${label}: defaultTopic ${entry.defaultTopic} is not one of its topics.`);
    }
    const chapters = Object.entries(entry.chapters ?? {}).map(([number, [title, topic]]) => {
      if (Number(number) < 1 || Number(number) > listed.chapters) throw new Error(`${label}: chapter ${number} is outside 1–${listed.chapters}.`);
      if (topic && !entry.topics?.includes(topic)) throw new Error(`${label}: chapter ${number} uses topic ${topic}, which is not one of its topics.`);
      return { number: Number(number), title, topic };
    });
    return {
      ...entry, topics: entry.topics ?? [], chapters, classLevel: listed.class, title: listed.title, subject: listed.subject,
      chapterCount: listed.chapters, url: ncertIndex.bookUrl(entry.code, listed.chapters),
      chapterUrl: exemplar
        ? number => `https://ncert.nic.in/${listed.urlPrefix}${String(number).padStart(2, '0')}.pdf`
        : number => ncertIndex.chapterUrl(entry.code, number),
    };
  });
  const https = value => {
    try { return new URL(value).protocol === 'https:'; } catch { return false; }
  };
  const licensedBooks = licensed.books.map(book => {
    const { id, classLevel, license, chapters } = book;
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id ?? '') || ids.has(id)) throw new Error(`Invalid or duplicate licensed source: ${id}.`);
    if (!Number.isInteger(classLevel) || classLevel < 6 || classLevel > 12 ||
        !book.title || !book.publisher || !book.edition || !https(book.url) ||
        !['CC0-1.0', 'CC-BY-3.0', 'CC-BY-4.0', 'public-domain', 'written-permission'].includes(license?.id) || !https(license?.url)) {
      throw new Error(`${id}: class, edition, publisher, URL and commercial adaptation rights are required.`);
    }
    if (!Array.isArray(chapters) || !chapters.length ||
        chapters.some((chapter, index) => chapter.number !== index + 1 ||
          !chapter.title || !topicSubject.has(chapter.topic) || !https(chapter.url))) {
      throw new Error(`${id}: provide sequential chapters with a title, taxonomy topic and HTTPS PDF URL.`);
    }
    ids.add(id);
    return {
      ...book, kind: 'textbook', code: id, priority: 'foundation', chapterCount: chapters.length,
      topics: [...new Set(chapters.map(chapter => chapter.topic))],
      chapterUrl: number => chapters[number - 1].url,
    };
  });
  return [...ncertBooks, ...licensedBooks];
}

