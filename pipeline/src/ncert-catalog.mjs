import { getText, userAgent } from './http.mjs';

// NCERT lists every textbook, with its book code and chapter count, inside the script of one index
// page. Reading that listing keeps our catalogue identical to what NCERT publishes.

const classes = [6, 7, 8, 9, 10, 11, 12];
const indexUrl = 'https://ncert.nic.in/textbook.php';
const chapterUrl = 'https://ncert.nic.in/textbook/pdf/{code}{chapter}.pdf';
const languages = { e: 'en', h: 'hi', u: 'ur' };

// Line comments hold books NCERT has retired, so they are dropped before anything is read.
const live = html => html.split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n');
const scripts = html => {
  const text = live(html);
  const start = text.indexOf('function change()');
  const middle = text.indexOf('function change1(sind)');
  const end = text.indexOf('function openSelectedBook()');
  if (start < 0 || middle < start || end < middle) throw new Error('NCERT’s index page has changed and can no longer be read.');
  return { subjects: text.slice(start, middle), books: text.slice(middle, end) };
};

/** The subjects and books of each class, as `{ class, subject, language, code, title, chapters }`. */
export function parseNcertCatalog(html, wanted = classes) {
  const { subjects, books } = scripts(html);
  const subjectsOf = new Map();
  for (const [, cls, body] of subjects.matchAll(/document\.test\.tclass\.value\s*==\s*(\d+)\)[\s\S]*?\{([\s\S]*?)\n\s*\}/g)) {
    for (const [, name] of body.matchAll(/tsubject\.options\[\d+\]\.text\s*=\s*"([^"]+)"/g)) {
      if (/^\.\./.test(name)) continue;
      if (!subjectsOf.has(cls)) subjectsOf.set(cls, new Set());
      subjectsOf.get(cls).add(name.trim());
    }
  }
  const result = [];
  for (const [, cls, subject, body] of books.matchAll(/tclass\.value\s*==\s*(\d+)\)\s*&&\s*\(document\.test\.tsubject\.options\[sind\]\.text\s*==\s*"([^"]+)"\)\)?\s*\{([\s\S]*?)\n\s*\}/g)) {
    if (!wanted.includes(Number(cls)) || !subjectsOf.get(cls)?.has(subject.trim())) continue;
    const options = new Map();
    for (const [, index, property, value] of body.matchAll(/tbook\.options\[(\d+)\]\.(text|value)\s*=\s*"([^"]*)"/g)) {
      if (!options.has(index)) options.set(index, {});
      options.get(index)[property] = value;
    }
    for (const option of options.values()) {
      const match = /^textbook\.php\?([a-z]{4}\d)=0-(\d+)$/.exec(option.value ?? '');
      if (match) result.push({
        class: Number(cls),
        subject: subject.trim(),
        language: languages[match[1][1]] ?? 'other',
        code: match[1],
        title: option.text.trim(),
        chapters: Number(match[2]),
      });
    }
  }
  return result.sort((a, b) => a.class - b.class || a.language.localeCompare(b.language) || a.subject.localeCompare(b.subject) || a.title.localeCompare(b.title));
}

export const ncertIndex = {
  url: indexUrl,
  // e.g. https://ncert.nic.in/textbook.php?keps2=0-10
  bookUrl: (code, chapters) => `${indexUrl}?${code}=0-${chapters}`,
  // e.g. https://ncert.nic.in/textbook/pdf/keps201.pdf
  chapterUrl: (code, chapter) => chapterUrl.replace('{code}', code).replace('{chapter}', String(chapter).padStart(2, '0')),
};

/** Refreshes catalog/ncert-textbooks.json from NCERT. */
export async function fetchNcertCatalog(fetchText = () => getText(indexUrl)) {
  return parseNcertCatalog(await fetchText());
}

// NCERT also publishes Exemplar Problems — books of exam-style questions — as one PDF per chapter,
// under https://ncert.nic.in/exemplar-problems.php. The page is a tab per class, an <h4> per subject,
// and one link per chapter.
const exemplarUrl = 'https://ncert.nic.in/exemplar-problems.php?ln=en';
export const exemplarIndex = { url: exemplarUrl };
const roman = { vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
const answerKey = /answers?|उत्तरमाला|answer\b/i;

/** The exemplar books as `{ class, subject, language, code, title, chapters, urlPrefix }`. */
export function parseNcertExemplars(html, wanted = classes) {
  const result = [];
  for (const [key, number] of Object.entries(roman)) {
    if (!wanted.includes(number)) continue;
    const pane = new RegExp(`id="pills-class${key}"[\\s\\S]*?(?=<div class="tab-pane|$)`).exec(html)?.[0];
    if (!pane) continue;
    // Each subject heading owns the links up to the next heading.
    for (const [, subject, list] of pane.matchAll(/<h4>([^<]+)<\/h4>([\s\S]*?)(?=<h4>|$)/g)) {
      const books = new Map();
      for (const [, href, label] of list.matchAll(/href="([^"]*exemplarproblem\/[^"]*\.pdf)"[^>]*>([^<]*)</g)) {
        const path = /^pdf\/publication\/exemplarproblem\/class[A-Za-z]+\/(.+?)\/(\w+?)(\d{2})\.pdf$/.exec(href);
        // "…an.pdf" files are the answer keys, and translations sit in a "(hindi)" directory.
        if (!path || answerKey.test(label)) continue;
        const [, directory, code] = path;
        // The same code can appear in both languages, so a book is one directory's chapters.
        const id = `${directory}/${code}`;
        if (!books.has(id)) books.set(id, {
          class: number,
          subject: subject.trim(),
          language: /\(hindi/i.test(directory) ? 'hi' : 'en',
          code,
          title: `${subject.trim()} Exemplar Problems`,
          chapters: 0,
          urlPrefix: `pdf/publication/exemplarproblem/class${key.toUpperCase()}/${directory}/${code}`,
        });
        books.get(id).chapters = Math.max(books.get(id).chapters, Number(path[3]));
      }
      result.push(...books.values());
    }
  }
  if (!result.length) throw new Error('NCERT’s exemplar page has changed and can no longer be read.');
  return result.sort((a, b) => a.class - b.class || a.language.localeCompare(b.language) || a.subject.localeCompare(b.subject));
}

/** Refreshes catalog/ncert-exemplars.json from NCERT. */
export async function fetchNcertExemplars(fetchText = () => getText(exemplarUrl)) {
  return parseNcertExemplars(await fetchText());
}
