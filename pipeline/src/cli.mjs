// The content pipeline, one command at a time. Run `node src/cli.mjs` for the list of commands.
import { parseArgs } from 'node:util';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { openDatabase, paths } from './config.mjs';
import { fetchNcertCatalog, fetchNcertExemplars, ncertIndex, exemplarIndex } from './ncert-catalog.mjs';
import { syncCatalog } from './sync.mjs';
import { fetchChapters, listChapters } from './fetch.mjs';
import { extractChapters } from './extract.mjs';
import { classRollup, generateChunks, planChunks } from './generate.mjs';
import { createLlm } from './llm.mjs';
import { importCandidates, readCandidates } from './import.mjs';
import { setQuestionStatus } from './review.mjs';
import { verifyQuestions } from './verify.mjs';
import { buildQuizzes } from './build.mjs';
import { coverage } from './coverage.mjs';
import { bankStatus, formatStatus } from './status.mjs';
import { growBank } from './run.mjs';
import { importWebQuestions } from './web-import.mjs';

const log = line => console.log(line);
const seconds = started => `(${((Date.now() - started) / 1000).toFixed(1)} s)`;
const scope = values => ({ sources: values.source, priority: values.priority });
function positiveOption(values, key, fallback, max, min = 1) {
  const value = Number(values[key] ?? fallback);
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`--${key} must be between ${min} and ${max}.`);
  return value;
}

// Every candidate file under out/, which is what `import --all` reads.
function candidateFiles(directory = paths.out) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = `${directory}/${entry.name}`;
    return entry.isDirectory() ? candidateFiles(path) : entry.name.endsWith('.json') ? [path] : [];
  });
}

const usage = `Usage: node src/cli.mjs <command> [options]

  run [--source id]... [--priority ...] [--limit 20] [--chapter-limit 30] [--verify-limit 400] [--publish]
                                  download, extract, generate, import and verify a resumable batch
  web-import [--source id]... [--limit 20] [--publish]
                                  import published questions and answer keys from approved web sources
  catalog                         refresh catalog/ncert-textbooks.json and ncert-exemplars.json from NCERT
  sync                            load the taxonomy and selected books into the database
  fetch      [--source id]... [--priority core|foundation|optional] [--force]
                                  download chapters from NCERT (resumes what is missing)
  extract    [--source id]... [--priority ...] [--force] [--chunk-words 800]
                                  read the PDFs into text, find chapter titles, split into chunks
  plan       [--source id]... [--priority ...] [--density 140]
                                  list the chunks that still need questions
  generate   [same as plan] [--limit n] [--concurrency 2] [--force]
                                  write questions with a model (LLM_BASE_URL, LLM_API_KEY, LLM_MODEL)
  import     <file.json>... | --all [--approve]
                                  check candidates, remove repeats, load them as drafts
  verify     [--source id] [--limit 500]
                                  let a model answer drafts blind and record whether it agrees
  approve    [--source id] [--topic id] [--verified]
  reject     <question id>... [--note "..."]
  build      [--topic id] [--size 10] [--min-size 5]
                                  pack approved questions into quizzes
  coverage                         audit subject consistency and class 6–12 coverage as JSON
  status                           what the bank holds`;

const commands = {
  async 'web-import'({ values }) {
    const { database, target } = await openDatabase();
    try {
      log(`Target: ${target}`);
      const results = await importWebQuestions(database, {
        sources: values.source, limit: positiveOption(values, 'limit', 20, 50), publish: values.publish, log,
      });
      if (results.some(result => result.error)) process.exitCode = 1;
    } finally {
      await database.close();
    }
  },

  async run({ values }) {
    if (values.priority && !['core', 'foundation', 'optional'].includes(values.priority)) throw new Error('Unknown priority.');
    const options = {
      scope: scope(values), publish: values.publish, log,
      limit: positiveOption(values, 'limit', 20, 100, 0),
      chapterLimit: positiveOption(values, 'chapter-limit', 30, 100, 0),
      verifyLimit: positiveOption(values, 'verify-limit', 400, 2000),
      concurrency: positiveOption(values, 'concurrency', 2, 16),
    };
    const llm = createLlm();
    const verifier = process.env.LLM_VERIFY_MODEL ? createLlm({
      model: process.env.LLM_VERIFY_MODEL,
      baseUrl: process.env.LLM_VERIFY_BASE_URL,
      apiKey: process.env.LLM_VERIFY_API_KEY,
    }) : llm;
    const { database, target } = await openDatabase();
    try {
      log(`Target: ${target}`);
      const result = await growBank({ database, ...paths, out: paths.cache + '/candidates' }, { ...options, llm, verifier });
      const { imported, verified, generated, fetched, extracted, built } = result;
      log(`Fetched ${fetched.fetched}, extracted ${extracted.extracted}, generated ${generated.written} chunks.`);
      log(`Imported ${imported?.inserted ?? 0} new drafts and verified ${verified.checked} questions.`);
      if (built) log(`Approved ${built.approved} questions and built ${built.quizzes} sets.`);
      if (fetched.failed || result.extractionFailures || generated.failures.length || verified.failures.length) process.exitCode = 1;
    } finally {
      await database.close();
    }
  },

  async catalog() {
    const books = await fetchNcertCatalog();
    writeFileSync(paths.catalog + '/ncert-textbooks.json', JSON.stringify({
      publisher: 'NCERT', source: ncertIndex.url, fetchedAt: new Date().toISOString().slice(0, 10),
      chapterUrl: ncertIndex.chapterUrl('{code}', '{chapter}'), books,
    }, null, 2) + '\n');
    log(`Wrote ${books.length} textbooks for classes 6–12 to catalog/ncert-textbooks.json`);
    const exemplars = await fetchNcertExemplars();
    writeFileSync(paths.catalog + '/ncert-exemplars.json', JSON.stringify({
      publisher: 'NCERT', source: exemplarIndex.url, fetchedAt: new Date().toISOString().slice(0, 10),
      chapterUrl: 'https://ncert.nic.in/{urlPrefix}{chapter}.pdf', books: exemplars,
    }, null, 2) + '\n');
    log(`Wrote ${exemplars.length} exemplar books to catalog/ncert-exemplars.json`);
  },

  async sync({ values }) {
    const { database, target } = await openDatabase();
    try {
      log(`Target: ${target}`);
      for (const [name, count] of Object.entries(await syncCatalog(database))) log(`${name}: ${count}`);
    } finally {
      await database.close();
    }
  },

  async fetch({ values }) {
    const started = Date.now();
    const { database, target } = await openDatabase();
    try {
      const chapters = await listChapters(database, { ...scope(values), status: values.force ? undefined : ['identified', 'failed'] });
      log(`Target: ${target}\n${chapters.length} chapters to fetch`);
      const result = await fetchChapters({ database, cache: paths.cache }, { chapters, force: Boolean(values.force), log });
      log(`Fetched ${result.fetched}, failed ${result.failed} ${seconds(started)}`);
    } finally {
      await database.close();
    }
  },

  async extract({ values }) {
    const started = Date.now();
    const { database, target } = await openDatabase();
    try {
      const chapters = await listChapters(database, { ...scope(values), status: values.force ? undefined : ['fetched'] });
      log(`Target: ${target}\n${chapters.length} chapters to extract`);
      const options = { chapters, force: Boolean(values.force), chunkWords: Number(values['chunk-words'] ?? 800), log };
      log(`Extracted ${(await extractChapters({ database, cache: paths.cache }, options)).extracted} ${seconds(started)}`);
    } finally {
      await database.close();
    }
  },

  async plan({ values }) {
    const { database } = await openDatabase();
    try {
      const plan = await planChunks({ database, cache: paths.cache, out: paths.out }, { ...scope(values), force: Boolean(values.force), density: Number(values.density ?? 140) });
      const projected = plan.books.reduce((sum, book) => sum + book.projected, 0);
      log(`${plan.tasks.length} chunks are waiting for questions, about ${projected} in all` +
        (plan.unmapped ? `\n${plan.unmapped} extracted chapters have no topic yet and were skipped.` : ''));
      // Books whose target their text cannot carry at the density floor are named, rather than padded.
      const short = plan.books.filter(book => book.target && book.projected < book.target);
      for (const book of short) {
        log(`  ${book.id}: about ${book.projected} questions from ${book.words} words — short of its target of ${book.target}` +
          ` (1 question per ${book.density} words, the densest allowed)`);
      }
      for (const roll of classRollup(plan.books)) {
        log(`Class ${roll.class}: about ${roll.projected} questions across its books` +
          (roll.goal ? ` — ${roll.projected >= roll.goal ? 'meets' : 'short of'} the goal of ${roll.goal}` : ''));
      }
      for (const task of plan.tasks) {
        log(`  ${task.source} ch${String(task.chapter).padStart(2, '0')}-${task.chunk}  ${task.words} words, about ${task.count} questions\n` +
          `      read  ${task.textFile}\n      write ${task.outFile}`);
      }
    } finally {
      await database.close();
    }
  },

  async generate({ values }) {
    const { database } = await openDatabase();
    try {
      const plan = await planChunks({ database, cache: paths.cache, out: paths.out }, { ...scope(values), force: Boolean(values.force), density: Number(values.density ?? 140) });
      const tasks = values.limit ? plan.tasks.slice(0, Number(values.limit)) : plan.tasks;
      const llm = createLlm();
      log(`${tasks.length} chunks to write with ${llm.model}`);
      const result = await generateChunks({ database, cache: paths.cache, out: paths.out }, { tasks, llm, concurrency: Number(values.concurrency ?? 2), log });
      log(`Wrote ${result.written} candidate files; ${result.failures.length} failed.`);
    } finally {
      await database.close();
    }
  },

  async import({ values, positionals }) {
    const files = values.all ? candidateFiles() : positionals.slice(1);
    if (!files.length) return log('Give candidate files to import, or --all.');
    const { database, target } = await openDatabase();
    try {
      log(`Target: ${target}`);
      const outcome = await importCandidates({ database, cache: paths.cache, out: paths.out }, { files: readCandidates(files) });
      const { rejected, ...report } = outcome;
      log(JSON.stringify(report));
      for (const line of rejected.slice(0, 40)) log(`  kept out: ${line}`);
      if (rejected.length > 40) log(`  ... and ${rejected.length - 40} more`);
      log(values.approve
        ? `Approved ${await setQuestionStatus(database, { status: 'approved', source: values.source })} questions.`
        : 'The new questions are drafts. Review them, then run `approve`.');
    } finally {
      await database.close();
    }
  },

  async verify({ values }) {
    const { database } = await openDatabase();
    try {
      const result = await verifyQuestions({ database }, { llm: createLlm(), source: values.source, limit: Number(values.limit ?? 500), log });
      log(`A model answered ${result.checked} draft questions blind and agreed with ${result.agreed} keys and ${result.subjectAgreed} subject labels; ${result.failures.length} could not be checked.`);
    } finally {
      await database.close();
    }
  },

  async approve({ values }) {
    const { database } = await openDatabase();
    try {
      log(`Approved ${await setQuestionStatus(database, {
        status: 'approved', source: values.source, topic: values.topic, verifiedOnly: Boolean(values.verified),
      })} questions.`);
    } finally {
      await database.close();
    }
  },

  async reject({ values, positionals }) {
    const ids = positionals.slice(1);
    if (!ids.length) return log('Give the ids of the questions to reject.');
    const { database } = await openDatabase();
    try {
      log(`Rejected ${await setQuestionStatus(database, { status: 'rejected', ids, note: values.note ?? null })} questions.`);
    } finally {
      await database.close();
    }
  },

  async build({ values }) {
    const { database, target } = await openDatabase();
    try {
      const result = await buildQuizzes({ database }, { topic: values.topic, size: Number(values.size ?? 10), minSize: Number(values['min-size'] ?? 5) });
      log(`Target: ${target}\nBuilt ${result.created.length} quizzes with ${result.created.reduce((sum, quiz) => sum + quiz.questions.length, 0)} questions` +
        (result.waiting ? `; ${result.waiting} approved questions wait for more before they make a full quiz.` : '.'));
      for (const quiz of result.created) log(`  ${quiz.id}  ${quiz.questions.length} questions`);
    } finally {
      await database.close();
    }
  },

  async coverage() {
    const { database } = await openDatabase();
    try {
      log(JSON.stringify(await coverage(database), null, 2));
    } finally {
      await database.close();
    }
  },

  async status({ values }) {
    const { database, target } = await openDatabase();
    try {
      log(`Target: ${target}\n` + formatStatus(await bankStatus(database)));
    } finally {
      await database.close();
    }
  },
};

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    source: { type: 'string', multiple: true, short: 's' },
    priority: { type: 'string', short: 'p' },
    force: { type: 'boolean', short: 'f' },
    'chunk-words': { type: 'string' },
    density: { type: 'string' },
    limit: { type: 'string' },
    'chapter-limit': { type: 'string' },
    'verify-limit': { type: 'string' },
    publish: { type: 'boolean' },
    concurrency: { type: 'string' },
    all: { type: 'boolean', short: 'a' },
    approve: { type: 'boolean' },
    topic: { type: 'string', short: 't' },
    size: { type: 'string' },
    'min-size': { type: 'string' },
    verified: { type: 'boolean', short: 'v' },
    note: { type: 'string', short: 'n' },
  },
});
const command = commands[positionals[0]];
if (!command) {
  console.error(usage);
  process.exitCode = 1;
} else {
  await command({ values, positionals }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
