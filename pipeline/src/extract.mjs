import { readFileSync, writeFileSync } from 'node:fs';
import { readSelection } from './catalog.mjs';
import { pdfFile } from './fetch.mjs';
import { ensureDir } from './http.mjs';
import { readPdf } from './pdftext.mjs';

const two = number => String(number).padStart(2, '0');
const count = text => text.split(/\s+/).filter(Boolean).length;
export const textFile = (ctx, sourceId, number) => `${ctx.cache}/text/${sourceId}/ch${two(number)}.txt`;
export const chunksFile = (ctx, sourceId, number) => `${ctx.cache}/chunks/${sourceId}/ch${two(number)}.json`;
export const chunkFile = (ctx, sourceId, number, index) => `${ctx.cache}/chunks/${sourceId}/ch${two(number)}-${index}.txt`;

// Letters and digits only, so spacing and punctuation never make two titles look different.
const comparable = text => (text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const tokens = text => (text ?? '').toLowerCase().match(/[a-z]+|\d+/g) ?? [];
const median = values => {
  const sorted = values.filter(value => Number.isFinite(value)).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
};

// One letter different is a typesetting slip, not another word: "sinc" for "since".
const typo = (a, b) => a[0] === b[0] && Math.abs(a.length - b.length) <= 1 && [...a].filter((letter, index) => letter !== b[index]).length <= 1;

// Whether a running head is the book's own title or its subject rather than a chapter's. NCERT prints it
// in other words than its website lists it: spaced out ("G rade 8"), with the class after it, or misspelt.
function namesBook(head, bookTitle, subject) {
  const a = comparable(head);
  const x = tokens(head);
  const within = name => {
    const y = tokens(name);
    const [short, long] = x.length <= y.length ? [x, y] : [y, x];
    return short.length >= 2 && short.every(word => long.some(other => word === other || typo(word, other))) && short.length / long.length >= 0.5;
  };
  if (subject && a === comparable(subject)) return true;
  if (!bookTitle) return false;
  const b = comparable(bookTitle);
  return a === b || (Math.min(a.length, b.length) >= 8 && (a.includes(b) || b.includes(a))) ||
    (x.length === 1 && tokens(bookTitle).includes(x[0])) || within(bookTitle);
}

// Text printed several times over on the same spot decodes as one word run together: "Moneymoneymoney".
const collapse = text => text.trim().split(/\s+/).map(word => /^(.{3,}?)\1+$/.exec(word)?.[1] ?? word).join(' ');
// Heads that say what kind of text is on the page, not which chapter it is.
const notAChapter = /^(reprint|first edition|ncert|exercises?|work these out|overview|notes for (the )?teacher|contents|preface|foreword|curiosity\s*[—–-]|t?\s*extbook of\b|grade\s*\d|class\s+(vi|vii|viii|ix|x|xi|xii|\d)\b|let.s explore|big questions|don.t miss out|unit\b|theme\b|fig(ure)?\.?\s*\d)/i;
// The second line of a title that the page cuts in two: "Theory of Consumer" / "Behaviour".
const continuation = /^(and|or|nor|of|in|to|for|with|from|by|at|on)\b/;
// Type spaced out letter by letter ("Tapestry O F T H Epast"), damaged ("thth"), or overprinted ("xemplarxemplar")
// is not a title.
const damaged = text => {
  const words = tokens(collapse(text));
  const lone = words.filter(word => /^[b-hj-z]$/.test(word)).length;
  return !words.some(word => /^[a-z]{3,}$/.test(word)) || lone >= 2 || (lone >= 1 && words.some(word => /^\d+$/.test(word))) ||
    words.some(word => /(.{4,})\1/.test(word));
};

// The title of a chapter's opening page: the lines in the largest type. Under "Chapter N" a modest size is
// enough to recognise it; without that line, only display type twice the size of the text counts.
function openerTitle(page, number) {
  const lines = page.lines.map(line => ({ ...line, text: collapse(line.text) }))
    .filter(line => /[A-Za-z]{2}/.test(line.text) && !/^[ivxlcdm]+\)?$/i.test(line.text) && !notAChapter.test(line.text));
  const marked = number != null && lines.some(line => new RegExp(`^chapter\\s*${number}\\s*$`, 'i').test(line.text));
  const body = median(lines.map(line => line.size));
  const size = Math.max(0, ...lines.map(line => line.size));
  if (size < (marked ? Math.max(2 * body, 16) : 2 * body) || size < 20) return null;
  const title = lines.filter(line => line.size >= 0.8 * size && !/^chapter\s*\d+\s*$/i.test(line.text) && !/^\d{1,3}$/.test(line.text));
  // A title set on several lines stacks under its first line at the same left edge.
  const block = [];
  for (const line of title.sort((a, b) => b.y - a.y)) {
    const above = block.at(-1);
    if (above && (above.y - line.y > 1.6 * size || Math.abs(line.x0 - above.x0) > 3 * size)) break;
    block.push(line);
  }
  const text = block.map(line => line.text).join(' ');
  return text && !damaged(text) ? text : null;
}

/**
 * Where a chapter's title is printed in its PDF: `named` is a head of the form "Chapter 3 — Health: The
 * Ultimate Treasure", `head` the running head that is not the book's own, `opening` the title of the
 * opening page. `number` is the chapter's place in NCERT's list, which tells the chapter's own heads
 * from its neighbours'.
 */
export function titleParts(pages, bookTitle = '', { number, subject } = {}) {
  const parts = { named: null, head: null, opening: null };
  const candidates = [];
  for (const head of pages[0]?.heads ?? []) {
    // Printer's marks that leaked into the furniture: "Chapter 10.inddChapter 10.indd 209".
    if (/indd/i.test(head.text)) continue;
    // A folio is the head with the page number after it: "Minerals and Rocks 43".
    const text = head.text.replace(head.numbered ? /\s*\d{1,3}\s*$/ : /$/, '').trim();
    const named = /^chapter\s*(\d+)\s*[.:—–-]\s*(.*)$/i.exec(text);
    if (named) {
      if (number == null || Number(named[1]) === number) candidates.push({ named: named[2], count: head.count });
      continue;
    }
    const plain = number == null ? text : text.replace(new RegExp(`^${number}\\s*[.–—]\\s*`), '');
    if (/^[A-Za-z]/.test(plain) && !notAChapter.test(collapse(plain)) && !damaged(plain) && !namesBook(plain, bookTitle, subject)) {
      candidates.push({ text: plain, count: head.count });
    }
  }
  const named = candidates.find(item => item.named);
  if (named?.named) parts.named = tidyTitle(named.named);
  const first = candidates.find(item => !item.named && !continuation.test(item.text));
  if (first) {
    // A title too long for one running head is printed on two: "Methods of Separation" / "in Everyday Life".
    const rest = candidates.find(item => item.text && continuation.test(item.text) && item.count >= 0.6 * first.count);
    parts.head = tidyTitle(rest ? `${first.text} ${rest.text}` : first.text);
  }
  if (!parts.named) {
    // The opening page is the one headed "Chapter N"; where the book prints no such line, only the first
    // pages can be, and they need display type to count.
    const mark = number == null ? null : new RegExp(`^chapter\\s*${number}\\s*$`, 'i');
    const marked = mark ? pages.slice(0, 8).filter(page => page.lines.some(line => mark.test(line.text))) : [];
    const opening = (marked.length ? marked : pages.slice(0, 2)).map(page => openerTitle(page, number)).find(Boolean);
    parts.opening = opening && /^[A-Z0-9]/.test(opening) ? tidyTitle(opening) : null;
  }
  return parts;
}

// A running head of one or two words, or ending in "of" or "and", may be the start of a longer title.
const cutShort = head => head.split(/\s+/).length <= 2 || /\s(of|and|or|the|to|in|on|for|with|a|an)$/i.test(head);

// `themes` are titles a book prints over several chapters, which name a section of the book, not a chapter.
// Where the running head carries only the first words of the title, the opening page has it whole.
export function chooseTitle({ named, head, opening }, themes = []) {
  if (named) return named;
  const whole = head && opening && cutShort(head) && comparable(opening).includes(comparable(head));
  const title = whole ? opening : head;
  return (title && !themes.some(theme => comparable(theme) === comparable(title)) ? title : null) ?? opening;
}

/** The chapter title as the PDF prints it, or null where the PDF states none. */
export function detectTitle(pages, bookTitle = '', options = {}) {
  return chooseTitle(titleParts(pages, bookTitle, options), options.themes);
}

/** The chapter number printed on the chapter's opening pages: the line "Chapter 11" in display type, or null. */
export function printedNumber(pages) {
  const marks = new Map();
  for (const page of pages.slice(0, 6)) {
    for (const line of page.lines) {
      const mark = /^chapter\s*(\d{1,2})\s*$/i.exec(line.text);
      if (mark && line.size >= 14) marks.set(mark[1], (marks.get(mark[1]) ?? 0) + 1);
    }
  }
  return Number([...marks].sort((a, b) => b[1] - a[1])[0]?.[0]) || null;
}

const smallWords = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'as', 'with', 'by', 'from', 'into', 'its']);
const roman = /^(i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)$/i;
const numbered = /^(class|part|unit|theme|chapter|grade)$/i;

// "THE MAKING OF A GLOBAL WORLD" and "the MAnuscrIPt PAIntIng trAdItIon" become ordinary titles. A word set
// wholly in capitals is an acronym or a numeral and stays as it is, unless the whole title was in capitals.
function retitle(text, everything) {
  return text.trim().split(/\s+/).map((word, index, all) => {
    if (roman.test(word) && numbered.test(all[index - 1] ?? '')) return word.toUpperCase();
    const runs = word.match(/[A-Za-z]+|[^A-Za-z]+/g) ?? [word];
    return runs.map((run, position) => {
      if (!/^[A-Za-z]/.test(run)) return run;
      if (!everything && /^[A-Z]{2,}$/.test(run)) return run;
      const lower = run.toLowerCase();
      // After a hyphen a word starts again: "Post-Mauryan".
      const small = position ? !/^[-–—]/.test(runs[position - 1]) : index > 0 && smallWords.has(lower);
      return small ? lower : lower.charAt(0).toUpperCase() + lower.slice(1);
    }).join('');
  }).join(' ');
}

/** A heading printed in capitals becomes a normal title. */
export function tidyTitle(text) {
  text = collapse(text);
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (!letters) return '';
  if (letters === letters.toUpperCase()) return retitle(text, true);
  // Capitals inside words, where ordinary titles have none: small capitals that the PDF decoded letter by letter.
  const strayCapital = text.split(/\s+/).some(word => word.split(/[^A-Za-z]+/).some(run => /^.[^A-Z]*[A-Z].*[a-z]/.test(run)));
  // A title printed in lower case is the same kind of type.
  const noCapitals = letters === letters.toLowerCase() && /\s/.test(text.trim());
  return strayCapital || noCapitals ? retitle(text, false) : text.trim();
}

// A paragraph longer than a chunk is cut at sentence ends.
function pieces(text, max) {
  const result = [];
  let current = '';
  for (const sentence of text.match(/[^.!?]+[.!?]+["’”)]*\s*|[^.!?]+$/g) ?? [text]) {
    if (current && count(current + sentence) > max) { result.push(current.trim()); current = ''; }
    current += sentence;
  }
  if (current.trim()) result.push(current.trim());
  return result.length ? result : [text];
}

/** Groups paragraphs into chunks of roughly `target` words that never cut across a page's paragraphs. */
export function buildChunks(paragraphs, { target = 800, max = 1200 } = {}) {
  const chunks = [];
  let current = { paragraphs: [], words: 0 };
  const add = chunk => chunks.push({ index: chunks.length + 1, ...chunk, pages: [chunk.paragraphs[0].page, chunk.paragraphs.at(-1).page] });
  for (const paragraph of paragraphs) {
    const size = count(paragraph.text);
    if (size > max) {
      if (current.paragraphs.length) { add(current); current = { paragraphs: [], words: 0 }; }
      for (const text of pieces(paragraph.text, max)) add({ paragraphs: [{ page: paragraph.page, text }], words: count(text) });
      continue;
    }
    if (current.words + size > target && current.words >= target * 0.5) { add(current); current = { paragraphs: [], words: 0 }; }
    current.paragraphs.push(paragraph);
    current.words += size;
  }
  if (current.paragraphs.length) add(current);
  return chunks;
}

/** One chunk as the text a generator reads, with the page each part of it came from. */
export function renderChunk(chunk, header) {
  let page = null;
  const body = chunk.paragraphs.map(paragraph => {
    const marker = paragraph.page !== page ? `[p. ${paragraph.page}]\n` : '';
    page = paragraph.page;
    return marker + paragraph.text;
  }).join('\n\n');
  return `${header}\n\n${body}\n`;
}

// The same title, a running head that carries only its first lines, or the same words with the spaces
// lost. A chapter number in front of a head is furniture, not part of the title.
const alike = (a, b) => {
  const strip = text => comparable(text).replace(/^\d+/, '');
  const [short, long] = [strip(a), strip(b)].sort((x, y) => x.length - y.length);
  return short.length >= 4 && long.includes(short);
};

/** Reads each fetched PDF into running text, records the chapter title and word count, and writes its chunks. */
export async function extractChapters(ctx, { chapters, force = false, chunkWords = 800, log = () => {} }) {
  const books = new Map(readSelection().map(book => [book.id, book]));
  const done = new Map();
  let extracted = 0;

  // Everything that depends on the chapter's title is written here, so a corrected title can be written again.
  const write = async (chapter, pages, title) => {
    const paragraphs = pages.flatMap(page => page.paragraphs.map(text => ({ page: page.number, text })));
    const publisher = books.get(chapter.source_id)?.publisher ?? 'NCERT';
    const header = `Source: ${chapter.source_title} (${publisher}, Class ${chapter.class_level}), chapter ${chapter.number}: ${title}\nPages ${pages.length ? pages[0].number + '–' + pages.at(-1).number : ''}`;
    const chunks = buildChunks(paragraphs, { target: chunkWords });
    ensureDir(textFile(ctx, chapter.source_id, chapter.number));
    ensureDir(chunksFile(ctx, chapter.source_id, chapter.number));
    writeFileSync(textFile(ctx, chapter.source_id, chapter.number),
      header + '\n' + pages.map(page => `\n[p. ${page.number}]\n` + page.paragraphs.join('\n\n')).join('\n'));
    writeFileSync(chunksFile(ctx, chapter.source_id, chapter.number), JSON.stringify({
      source: chapter.source_id, chapter: chapter.number, title, header, words: paragraphs.reduce((sum, p) => sum + count(p.text), 0), chunks,
    }, null, 1));
    for (const chunk of chunks) writeFileSync(chunkFile(ctx, chapter.source_id, chapter.number, chunk.index), renderChunk(chunk, `${header}; chunk ${chunk.index} of ${chunks.length}`));
    await ctx.database.transaction('write', db => db.run(`UPDATE chapters SET status = 'extracted', title = ?, word_count = ?, error = NULL, updated_at = ?
      WHERE id = ?`, title, chunks.reduce((sum, chunk) => sum + chunk.words, 0), Date.now(), chapter.id));
    return chunks.length;
  };

  for (const chapter of chapters) {
    const where = `${chapter.code} ch${two(chapter.number)}`;
    try {
      const pages = await readPdf(readFileSync(pdfFile(ctx, chapter.source_id, chapter.number)));
      const book = books.get(chapter.source_id);
      const curated = book?.chapters.find(item => item.number === chapter.number)?.title ?? null;
      const parts = titleParts(pages, chapter.source_title, { number: chapter.number, subject: book?.subject });
      const title = curated ?? chooseTitle(parts) ?? chapter.title;
      const chunks = await write(chapter, pages, title);
      done.set(chapter, { where, number: chapter.number, parts, curated, printed: printedNumber(pages), section: null });
      extracted += 1;
      log(`  ${where}  ${title}  · ${chunks} chunks`);
    } catch (error) {
      await ctx.database.transaction('write', db => db.run("UPDATE chapters SET status = 'failed', error = ?, updated_at = ? WHERE id = ?",
        error.message.slice(0, 300), Date.now(), chapter.id));
      log(`${where}  FAILED  ${error.message.slice(0, 160)}`);
    }
  }

  // A running head that several chapters of one book share names a section of the book, not a chapter.
  const shared = new Map();
  for (const [chapter, { parts }] of done) {
    if (!parts.head) continue;
    const key = `${chapter.source_id}|${comparable(parts.head)}`;
    shared.set(key, [...(shared.get(key) ?? []), chapter]);
  }
  for (const chapters of shared.values()) {
    if (chapters.length < 2) continue;
    const head = done.get(chapters[0]).parts.head;
    for (const chapter of chapters) done.get(chapter).section = head;
    const misnamed = chapters.filter(chapter => !done.get(chapter).curated && chooseTitle(done.get(chapter).parts) === head);
    if (!misnamed.length) continue;
    log(`  note: ${chapters[0].code} prints "${head}" over chapters ${chapters.map(chapter => chapter.number).join(', ')}: a section title, not a chapter's`);
    for (const chapter of misnamed) {
      await write(chapter, await readPdf(readFileSync(pdfFile(ctx, chapter.source_id, chapter.number))), chooseTitle(done.get(chapter).parts, [head]) ?? `Chapter ${chapter.number}`);
    }
  }

  // A title in the selection is authoritative; what the PDF says is reported once sections are told from chapters.
  for (const { where, number, parts, curated, printed, section } of done.values()) {
    const detected = chooseTitle(parts, section ? [section] : []);
    if (printed != null && printed !== number) log(`  note: ${where} is numbered ${printed} in the PDF`);
    if (curated && detected && !alike(curated, detected)) log(`  note: ${where} is listed as "${curated}" but the PDF reads "${detected}"`);
  }
  return { extracted };
}
