import { load } from 'cheerio';
import { setTimeout as delay } from 'node:timers/promises';
import { fingerprint, normalizeWording } from '../../backend/src/wording.js';
import { getText } from './http.mjs';
import { questionId } from './import.mjs';
import { readTaxonomy } from './catalog.mjs';
import { recordRun } from './runs.mjs';
import { syncCatalog } from './sync.mjs';
import { validateQuestion } from './validate.mjs';

const options = ['True', 'False'];
const usgsPolicy = 'https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits';
const opentdbLicense = 'https://creativecommons.org/licenses/by-sa/4.0/';
const usgsBase = 'https://water.usgs.gov/edu/';

export const webSources = {
  'usgs-groundwater-quiz': {
    publisher: 'U.S. Geological Survey', title: 'Groundwater True/False Quiz',
    url: 'https://www.usgs.gov/water-science-school/science/groundwater-truefalse-quiz',
    license: 'Public domain (U.S.)', licenseUrl: usgsPolicy, topic: 'natural-resources',
    publisherKey: true, fetch: async get => groundwaterQuestions(await get(usgsBase + 'activity-tf-groundwater.php')),
  },
  'usgs-water-properties-quiz': {
    publisher: 'U.S. Geological Survey', title: 'Water Properties True/False Quiz',
    url: 'https://www.usgs.gov/water-science-school/science/water-properties-truefalse-quiz',
    license: 'Public domain (U.S.)', licenseUrl: usgsPolicy, topic: 'chemistry',
    publisherKey: true, fetch: waterPropertiesQuestions,
  },
  'opentdb-geography': triviaSource('Geography', 22, 'world-geography'),
  'opentdb-history': triviaSource('History', 23, 'world-history'),
};

function triviaSource(category, number, topic) {
  return {
    publisher: 'Open Trivia Database contributors', title: 'Open Trivia Database: ' + category,
    url: 'https://opentdb.com/browse.php?query=&type=category&category=' + number,
    license: 'CC BY-SA 4.0', licenseUrl: opentdbLicense, topic, publisherKey: false,
    async fetch(get, limit) {
      const url = `https://opentdb.com/api.php?amount=${limit}&category=${number}&type=multiple&encode=base64`;
      try {
        return triviaQuestions(await get(url), category);
      } catch (error) {
        if (error.statusCode !== 429) throw error;
        await delay(6_000);
        return triviaQuestions(await get(url), category);
      }
    },
  };
}

function plainText(value) {
  const $ = load(value, {}, false);
  $('br').replaceWith(' ');
  return $.root().text().replace(/\s+/g, ' ').trim();
}

export function groundwaterQuestions(html) {
  const $ = load(html);
  return $('table.tableblue').toArray().flatMap(table => {
    const numbered = /^\((\d+)\)\s*(.+)$/.exec(plainText($(table).find('caption').html() ?? ''));
    const cells = $(table).find('tbody tr').first().find('td');
    const key = cells.eq(1).text().trim().toLowerCase();
    if (!numbered || cells.length < 3 || !['true', 'false'].includes(key)) return [];
    return [{ key: numbered[1], prompt: numbered[2], options, answer: key === 'true' ? 0 : 1,
      explanation: plainText(cells.eq(2).find('p').first().html() ?? '') }];
  });
}

export async function waterPropertiesQuestions(get) {
  const page = await get(usgsBase + 'activity-tf-properties.html');
  const bundles = [...new Set(page.match(/js\/chunk-[a-f\d]+\.[a-f\d]+\.js/g))];
  for (const name of bundles) {
    const script = await get(new URL(name, usgsBase).href);
    // Extract the question payload as data. Website JavaScript is never executed.
    for (const [, encoded] of script.matchAll(/JSON\.parse\('((?:[^'\\]|\\.)*)'\)/g)) {
      if (!encoded.startsWith('[{"Question"')) continue;
      const rows = JSON.parse(encoded.replace(/\\(['\\])/g, '$1'));
      if (!Array.isArray(rows) || !rows.every(row => typeof row.Question === 'string' && typeof row.Answer === 'boolean')) {
        throw new Error('USGS water properties quiz has an unexpected question format.');
      }
      return rows.map((row, index) => ({ key: String(index + 1), prompt: plainText(row.Question),
        options, answer: row.Answer ? 0 : 1, explanation: plainText(row.Explanation ?? '') }));
    }
  }
  throw new Error('USGS water properties quiz has no readable question payload.');
}

export function triviaQuestions(body, category) {
  const result = JSON.parse(body);
  if (result.response_code !== 0 || !Array.isArray(result.results)) {
    const error = new Error(`Open Trivia Database returned code ${Number(result.response_code)}.`);
    if (result.response_code === 5) error.statusCode = 429;
    throw error;
  }
  const decode = encoded => Buffer.from(encoded, 'base64').toString('utf8');
  return result.results.map(row => {
    if (decode(row.type) !== 'multiple' || decode(row.category) !== category || row.incorrect_answers.length !== 3) {
      throw new Error('Unexpected Open Trivia Database question format.');
    }
    const prompt = decode(row.question);
    const correct = decode(row.correct_answer);
    const choices = [correct, ...row.incorrect_answers.map(decode)].sort();
    return { key: questionId('opentdb', normalizeWording(prompt)), prompt, options: choices, answer: choices.indexOf(correct),
      explanation: 'Answer from the Open Trivia Database key. Answer choices are reordered.', difficulty: decode(row.difficulty) };
  });
}

export async function importWebQuestions(database, { sources = Object.keys(webSources), limit = 20, publish = false,
  retrieve = url => getText(url, { timeout: 20_000, headers: { 'user-agent': 'QuizBattle-Content-Pipeline/1.0' } }),
  log = () => {}, now = Date.now } = {}) {
  if (sources.some(id => !Object.hasOwn(webSources, id))) throw new Error('Unknown published quiz source.');
  await syncCatalog(database, { books: [] });
  const topics = new Map(readTaxonomy().topics.map(topic => [topic.id, topic.subjectId]));
  const stats = [];
  let lastTriviaResponse = null;
  for (const id of new Set(sources)) {
    try {
      const source = webSources[id];
      if (!source.publisherKey && lastTriviaResponse !== null) await delay(Math.max(0, 5_100 - (Date.now() - lastTriviaResponse)));
      const startedAt = now();
      const items = (await source.fetch(retrieve, limit).finally(() => {
        if (!source.publisherKey) lastTriviaResponse = Date.now();
      })).slice(0, limit);
      if (!items.length) throw new Error('The source returned no questions.');
      const outcome = await saveBatch(database, { id, source, items, subjectId: topics.get(source.topic), publish, startedAt, now });
      stats.push(outcome);
      log(`${id}: ${outcome.approved} approved, ${outcome.drafts} drafts, ${outcome.skipped} skipped`);
    } catch (error) {
      stats.push({ id, error: error.message });
      log(`${id}: ${error.message}`);
    }
  }
  return stats;
}

async function saveBatch(database, { id, source, items, subjectId, publish, startedAt, now }) {
  const time = now();
  return database.transaction('write', async db => {
    await db.run(`INSERT INTO sources (id, kind, title, publisher, subject_id, url, license, license_url, reuse, created_at)
      VALUES (?, 'dataset', ?, ?, ?, ?, ?, ?, 'reuse', ?) ON CONFLICT DO NOTHING`,
    id, source.title, source.publisher, subjectId, source.url, source.license, source.licenseUrl, time);
    const stored = await db.get('SELECT reuse, license, license_url FROM sources WHERE id = ?', id);
    if (stored.reuse !== 'reuse' || stored.license !== source.license || stored.license_url !== source.licenseUrl) {
      throw new Error('This source does not have the required reuse permission in the bank.');
    }
    const result = { id, approved: 0, drafts: 0, skipped: 0 };
    for (const item of items) {
      const { question, problems } = validateQuestion(item, { optionCount: source.publisherKey ? 2 : 4 });
      if (problems.length) { result.skipped++; continue; }
      const { wordingHash, answerHash } = fingerprint(question);
      const quizStatus = publish && source.publisherKey ? 'approved' : 'draft';
      const questionKey = questionId(id, item.key);
      const added = await db.run(`INSERT INTO questions (id, wording_hash, answer_hash, context, prompt, options,
        answer, explanation, subject_id, topic_id, difficulty, tags, source_id, origin, origin_key, locator,
        status, created_at, updated_at)
        VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, '[]', ?, 'imported', ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      questionKey, wordingHash, answerHash, question.prompt, JSON.stringify(question.options), question.answer,
      question.explanation, subjectId, source.topic, question.difficulty, id, item.key,
      source.publisherKey ? 'Question ' + item.key : null, quizStatus, time, time);
      const promoted = !added && quizStatus === 'approved' && await db.run(
        "UPDATE questions SET status = 'approved', updated_at = ? WHERE id = ? AND status = 'draft' AND wording_hash = ? AND answer_hash = ?",
        time, questionKey, wordingHash, answerHash);
      if (promoted || (added && quizStatus === 'approved')) result.approved++;
      else if (added) result.drafts++;
      else result.skipped++;
    }
    await recordRun(db, { stage: 'import', label: id, startedAt, finishedAt: time, stats: result });
    return result;
  });
}
