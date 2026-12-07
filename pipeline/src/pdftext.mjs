import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

// Turns a textbook PDF into running text in reading order. NCERT stores text by column, not by the
// order a reader follows, so lines are rebuilt from their positions on the page.

const byTop = (a, b) => b.y - a.y || a.x0 - b.x0;
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
};

// The strip between two columns: where column-width text is absent, across the middle of the page.
function findGutter(items, width, height) {
  const step = 4;
  const columns = items.filter(item => item.transform[5] > height * 0.07 && item.transform[5] < height * 0.93 && item.width < width * 0.5);
  const coverage = new Array(Math.ceil(width / step) + 1).fill(0);
  for (const item of columns) {
    const x = item.transform[4];
    for (let bin = Math.floor(x / step); bin <= Math.floor((x + item.width) / step); bin++) coverage[bin] += 1;
  }
  let best = null;
  let run = null;
  for (let bin = Math.floor(width * 0.38 / step); bin <= Math.ceil(width * 0.62 / step); bin++) {
    if (coverage[bin]) {
      run = null;
    } else {
      run = run ?? { from: bin, to: bin };
      run.to = bin;
      if (!best || run.to - run.from > best.to - best.from) best = { ...run };
    }
  }
  if (!best || (best.to - best.from + 1) * step < 8) return null;
  const [from, to] = [best.from * step, (best.to + 1) * step];
  const used = side => columns.filter(item => side(item.transform[4], item.transform[4] + item.width)).length;
  return used((x, end) => end <= from && x < from) >= 2 && used(x => x >= to) >= 2 ? [from, to] : null;
}

// Items on one baseline form a line, broken where they straddle the gutter or sit far apart.
function linesOf(items, width, height) {
  // Sideways text (a running head in the margin, an axis label) is never part of the running text.
  const upright = items.filter(item => item.str.trim() && Math.abs(item.transform[1]) < 0.5 && Math.abs(item.transform[2]) < 0.5);
  const text = upright;
  const gutter = findGutter(text, width, height);
  const rows = [];
  for (const item of text) {
    const y = item.transform[5];
    const row = rows.find(row => Math.abs(row.y - y) <= Math.max(2, 0.45 * item.height));
    if (row) row.items.push(item); else rows.push({ y, items: [item] });
  }
  const lines = [];
  for (const row of rows) {
    row.items.sort((a, b) => a.transform[4] - b.transform[4]);
    let line = null;
    for (const item of row.items) {
      const x = item.transform[4];
      const end = x + item.width;
      // On a one-column page, a wide jump is a margin note, a page number or a side heading.
      const breaks = line && (gutter ? line.x1 <= gutter[0] + 3 && x >= gutter[1] - 3 : x - line.x1 > Math.max(36, width * 0.08));
      if (breaks) line = null;
      if (!line) {
        line = { y: row.y, x0: x, x1: end, size: 0, text: '', lead: null };
        lines.push(line);
      } else if (x - line.x1 > 0.2 * item.height && !/\s$/.test(line.text)) {
        line.text += ' ';
      }
      line.text += item.str;
      line.x1 = end;
      // The size of a line is that of most of its characters: a decorative initial or a superscript does not count.
      if (item.str.trim().length > (line.lead?.str.trim().length ?? 0)) line.lead = item;
      line.size = line.lead.height;
    }
  }
  // Sideways text is read in columns: one string per vertical line, in reading order.
  const columns = new Map();
  for (const item of items) {
    if (!item.str.trim() || upright.includes(item)) continue;
    const x = Math.round(item.transform[4] / 3) * 3;
    if (!columns.has(x)) columns.set(x, []);
    columns.get(x).push(item);
  }
  const side = [...columns.values()].map(column => {
    const upward = column[0].transform[1] > 0;
    return column.sort((a, b) => (upward ? a.transform[5] - b.transform[5] : b.transform[5] - a.transform[5])).map(item => item.str).join('').trim();
  }).filter(Boolean);
  return { gutter, side, lines: lines.filter(line => line.text.trim()).map(({ y, x0, x1, size, text }) => ({ y, x0, x1, size, text: text.trim() })) };
}

// Orders the lines of one page: a two-column body reads down the left column, then down the right.
// Lines that span both columns, such as headings, close the block above them.
export function readingOrder(lines, gutter, height) {
  if (!gutter) return [...lines].sort(byTop);
  const side = line => {
    if (line.y <= height * 0.07 || line.y >= height * 0.93) return null;
    if (line.x1 <= gutter[0] + 3) return 'left';
    if (line.x0 >= gutter[1] - 3) return 'right';
    return null;
  };
  if (lines.filter(line => side(line) === 'left').length < 2 || lines.filter(line => side(line) === 'right').length < 2) {
    return [...lines].sort(byTop);
  }
  const ordered = [];
  let pending = { left: [], right: [] };
  const flush = () => {
    ordered.push(...pending.left, ...pending.right);
    pending = { left: [], right: [] };
  };
  for (const line of [...lines].sort(byTop)) {
    const column = side(line);
    if (!column) { flush(); ordered.push(line); } else pending[column].push(line);
  }
  flush();
  return ordered;
}

// Joins consecutive lines of one column into paragraphs: a larger gap, or a short line that ends a
// sentence, starts the next paragraph. A hyphen at a line end is a word broken across lines.
export function paragraphs(lines) {
  const result = [];
  let current = '';
  let previous = null;
  const leading = median(lines.slice(1).map((line, i) => lines[i].y - line.y).filter(gap => gap > 0));
  for (const line of lines) {
    if (previous) {
      const gap = previous.y - line.y;
      const columnWidth = Math.max(...lines.map(item => item.x1 - item.x0));
      const endsSentence = /[.!?:”’")]\s*$/.test(previous.text) && previous.x1 - previous.x0 < 0.85 * columnWidth;
      // A first line that starts further right opens a paragraph, unless it follows a list label.
      const indented = line.x0 - previous.x0 > 8 && !/^(\(?[ivx0-9]+\)|\d+\.|[•\u2013\u2014])\s/.test(previous.text);
      if (gap > 1.35 * leading || endsSentence || indented) {
        result.push(current);
        current = '';
      } else if (/-$/.test(current) && /^[a-z]/.test(line.text)) {
        current = current.slice(0, -1);
      } else {
        current += ' ';
      }
    }
    current += line.text;
    previous = line;
  }
  if (current) result.push(current);
  // "±" and "Æ" are how the bullets of these books decode.
  return result.map(text => text.replace(/\s+/g, ' ').replace(/[±Æ]/g, '•').trim()).filter(Boolean);
}

// Running heads, page numbers and printer's marks: text that repeats at the page edges. The heads
// are what names the chapter, so they are returned as well as removed from the running text.
function edgeMarks(pages) {
  const seen = new Map();
  for (const { lines, side, height } of pages) {
    const marks = new Set([...side, ...lines.filter(line => line.y >= height * 0.88 || line.y <= height * 0.12).map(line => line.text)]
      .map(text => text.trim()).filter(text => /[A-Za-z]{2}/.test(text)));
    for (const text of marks) {
      const key = text.toLowerCase().replace(/\d+/g, '#');
      if (!seen.has(key)) seen.set(key, { text, count: 0, numbers: new Set() });
      seen.get(key).count += 1;
      // "Minerals and Rocks 43", "... 44": the same head on every page, with the page number after it.
      seen.get(key).numbers.add(text.match(/\d+/g)?.join(' ') ?? '');
    }
  }
  const heads = [...seen.values()].sort((a, b) => b.count - a.count);
  return {
    isMark: line => {
      const text = line.text.toLowerCase();
      const key = text.replace(/\d+/g, '#');
      const atEdge = line.y <= line.height * 0.15 || line.y >= line.height * 0.85;
      return /^\d{1,3}$/.test(text) || (atEdge && /^[ivxlcdm]+\)?$/.test(text)) ||
        seen.get(key)?.count >= Math.max(2, pages.length * 0.2) || /\.indd\s*#$/i.test(key) ||
        /^#-#-# #:#:#$/.test(key) || /^(reprint|first edition)\b/i.test(key);
    },
    heads: heads.filter(head => head.count >= Math.max(2, pages.length * 0.2) && /^[A-Za-z]/.test(head.text))
      .map(({ numbers, ...head }) => ({ ...head, numbered: numbers.size > 1 })),
  };
}

/** How many pages a PDF has. Throws when the bytes are not a readable PDF. */
export async function pageCount(bytes) {
  const task = getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, verbosity: 0 });
  try {
    return (await task.promise).numPages;
  } finally {
    await task.destroy();
  }
}

/** The pages of a PDF, each as paragraphs in reading order, plus the lines they were built from. */
export async function readPdf(bytes) {
  const task = getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, disableFontFace: true, verbosity: 0 });
  const document = await task.promise;
  const pages = [];
  for (let number = 1; number <= document.numPages; number++) {
    const page = await document.getPage(number);
    const { width, height } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const { gutter, lines, side } = linesOf(content.items, width, height);
    pages.push({ number, height, gutter, side, lines: lines.map(line => ({ ...line, height })) });
  }
  await task.destroy();
  const { isMark, heads } = edgeMarks(pages);
  return pages.map(({ number, height, gutter, lines }) => {
    const kept = lines.filter(line => !isMark(line));
    return { number, paragraphs: paragraphs(readingOrder(kept, gutter, height)), lines: kept, heads };
  });
}
