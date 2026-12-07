#!/usr/bin/env node
// Loads the imported question pools — UPSC Prelims papers, KSG's 10,000 PT Questions and the NCERT
// exemplar MCQs — into the app's database, using the same question shape and dedupe hashes as the
// pipeline. Run from `pipeline/imports`:
//
//   node load.mjs --db ../../backend/data/quiz.sqlite [--out out]
//
// Every question keeps its provenance: the source row, `paper` (which paper it came from),
// `paper_year`, and a human-readable `locator`. Afterwards the questions are packed into quizzes by
// topic, the same way the generation pipeline does it.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { createDatabase } from '../../backend/src/database.js';
import { seedStarter } from '../../backend/src/content.js';
import { fingerprint } from '../../backend/src/wording.js';
import { buildQuizzes } from '../src/build.mjs';
import { readTaxonomy } from '../src/catalog.mjs';

const argument = name => {
  const index = process.argv.indexOf(`--${name}`);
  return index > 0 ? process.argv[index + 1] : undefined;
};
const dbPath = argument('db') ?? '../../backend/data/quiz.sqlite';
const out = argument('out') ?? 'out';

// Every topic the bank knows, with the words that point at it. The first subject that matches a
// topic wins; a question that matches nothing is left out of the bank rather than misfiled.
const rules = [
  ['parliament', /lok sabha|rajya sabha|parliament|parliamentary|speaker|zero hour|question hour|private member|legislative council|ordinance|\bbill\b|session of/i],
  ['constitution', /constitution|constitutional|fundamental right|directive principle|preamble|amendment|\barticle \d|schedule of the constitution|basic structure/i],
  ['judiciary', /supreme court|high court|judiciary|judicial|judge|writ|public interest litigation|\bpil\b|tribunal|judicial review/i],
  ['elections', /election commission|electoral|\bvoter|constituency|by-election|anti-defection|political party|election symbol|nota/i],
  ['federalism', /federal|centre-state|union territory|inter-state|seventh schedule|governor of|concurrent list|state legislature/i],
  ['local-government', /panchayat|municipal|local government|gram sabha|urban local body|73rd|74th amendment/i],
  ['executive', /president of india|prime minister|council of ministers|union cabinet|governor|bureaucrac|secretary|administrative reform/i],
  ['democracy-and-rights', /democracy|human rights?|fundamental duties|right to (equality|freedom|life)|citizenship|secular|social justice/i],
  ['world-politics', /united nations|unsc|unesco|unicef|\bwho\b|world bank|imf|wto|saarc|brics|g-?20|asean|european union|treaty|convention on|refugee|un peacekeeping/i],
  ['politics-since-independence', /princely state|integration of|linguistic reorganisation|emergency of 1975|coalition government|indian national congress|nehru|gandhi|patel/i],
  ['political-theory', /political theory|ideology|socialism|liberalism|marxism|marxist|justice|liberty|nationalism/i],

  ['physical-geography', /mountain|plateau|\briver|delta|glacier|volcano|earthquake|monsoon|erosion|latitude|longitude|atmosphere|ocean current|tectonic|rock formation/i],
  ['climate', /climate of|rainfall|temperature|cyclone|el ni[nñ]o|la ni[nñ]a|jet stream|weather|humidity|westerlies/i],
  ['globes-and-maps', /\bmap\b|projection|\bscale\b|remote sensing|satellite image|\bgps\b|geographic information|contour/i],
  ['indian-geography', /himalaya|ganga|brahmaputra|deccan|western ghats|eastern ghats|thar|sundarban|andaman|lakshadweep|indian state|northeast india/i],
  ['world-geography', /africa|europe|asia|south america|north america|australia|continent|sahel|amazon|sahara|siberia|mediterranean/i],
  ['human-geography', /population|urbanisation|migration|settlement|demographic|literacy|population density|fertility rate/i],

  ['ancient-india', /harappan|indus valley|vedic|maurya|gupta empire|ashoka|buddha|buddhis|jain|sangam|chalukya|pallava|ancient india|upanishad|mahajanapada/i],
  ['medieval-india', /mughal|delhi sultanate|sultanate|akbar|chola|vijayanagara|bhakti|sufi|maratha|medieval|shivaji|sher shah/i],
  ['modern-india', /east india company|british rule|colonial|revolt of 1857|viceroy|governor-general|social reform|raja ram mohan|tipu sultan|princely/i],
  ['national-movement', /non-cooperation|civil disobedience|quit india|swadeshi|swaraj|freedom movement|indian national congress|partition of india|jinnah|salt march|khilafat/i],
  ['world-history', /french revolution|world war|industrial revolution|russian revolution|renaissance|cold war|hitler|napoleon|magna carta/i],

  ['money-and-banking', /\bbank|reserve bank|\brbi\b|monetary policy|repo rate|\bcrr\b|\bnpa\b|insurance|stock market|sebi|mutual fund|bond market|digital payment|upi/i],
  ['inflation', /inflation|\bcpi\b|\bwpi\b|price index|deflation|cost of living/i],
  ['public-finance', /budget|fiscal|taxation|\btax\b|\bgst\b|subsid|revenue expenditure|fiscal deficit|public debt|finance commission/i],
  ['national-income', /national income|\bgdp\b|\bgnp\b|per capita|economic growth|national accounting/i],
  ['development-and-poverty', /poverty|human development|\bhdi\b|inequality|unemployment|mgnrega|welfare scheme|food security|hunger/i],
  ['agriculture-and-rural-development', /agricultur|farmer|\bcrop|irrigation|\bmsp\b|fertiliser|rural development|livestock|horticulture|kisan/i],
  ['industry-and-infrastructure', /manufactur|industrial policy|infrastructure|\bport\b|railway|highway|\bmsme\b|special economic zone|power sector|discom/i],
  ['trade-and-globalisation', /foreign trade|export|import|\bfdi\b|globalisation|tariff|balance of payments|current account|free trade/i],
  ['economic-basics', /demand and supply|elasticity|\bmarket\b|price mechanism|utility|production function|opportunity cost/i],
  ['microeconomics', /consumer behaviour|producer|monopoly|perfect competition|market structure|cost curve/i],
  ['macroeconomics', /aggregate demand|business cycle|macroeconomic|monetary economics/i],

  ['ecology', /ecosystem|food chain|trophic|biome|habitat|ecological pyramid|symbiosis|carrying capacity/i],
  ['biodiversity', /biodiversity|species|extinct|endangered|wildlife|sanctuary|national park|biosphere reserve|migratory|ramsar/i],
  ['pollution', /pollut|waste|plastic|air quality|sewage|e-waste|noise|effluent|particulate/i],
  ['climate-change', /climate change|global warming|greenhouse|emission|carbon footprint|paris agreement|unfccc|\bcop\d|net zero/i],
  ['natural-resources', /natural resource|mineral|forest|groundwater|renewable energy|solar energy|wind energy|soil health|water resource/i],
  ['environmental-governance', /environment protection act|pollution control board|national green tribunal|\bngt\b|environmental impact|forest rights|wildlife protection act/i],
  ['sustainable-development', /sustainable|sustainable development|\bsdg\b|circular economy|green economy|recycle|reuse|reduce/i],

  ['human-biology', /human body|heart|blood|digest|respirat|nervous system|kidney|liver|muscle|bone|hormone|brain|excret|circulat/i],
  ['cell-genetics-evolution', /\bcell\b|\bdna\b|gene|chromosome|evolution|natural selection|heredity|mitosis|meiosis|genetic/i],
  ['plant-life', /plant|leaf|root|stem|flower|seed|photosynthesis|pollination|transpiration|germination/i],
  ['health-and-disease', /disease|vitamin|nutrition|deficiency|vaccine|immun|health|diet|malnutrition|pathogen/i],
  ['living-world', /organism|animal|insect|bird|fish|amphibian|reptile|mammal|classification|taxonomy|bacteria|virus|fungi|protozoa/i],
  ['physics', /force|motion|energy|light|sound|electricity|magnet|gravity|pressure|heat|optics|lens|mirror|friction|density/i],
  ['chemistry', /chemical|reaction|acid|base|salt|metal|compound|atom|molecule|periodic|oxidation|solution|gas|element|mixture/i],
  ['astronomy', /solar system|planet|star|galaxy|moon|eclipse|asteroid|comet|universe|space mission|satellite launch/i],

  ['architecture', /temple|architecture|stupa|mosque|fort|palace|pillar|dome|tomb|rock-cut/i],
  ['sculpture-and-painting', /sculpture|painting|bronze|statue|mural|portrait|iconograph/i],
  ['performing-arts', /dance|music|raga|instrument|theatre|drama|bharatanatyam|odissi|kathak|folk art/i],
  ['crafts-and-textiles', /textile|handloom|weaving|pottery|craft|silk|embroidery|metalwork|tie and dye/i],
  ['knowledge-traditions', /philosophy|literature|sanskrit|veda|upanishad|ayurveda|manuscript|classical language/i],
];

const taxonomy = readTaxonomy();
const topicSubject = new Map(taxonomy.topics.map(topic => [topic.id, topic.subjectId]));
const topicTitle = new Map(taxonomy.topics.map(topic => [topic.id, topic.title]));
const classify = text => rules.find(([, pattern]) => pattern.test(text))?.[0] ?? null;

const id = key => 'i' + createHash('sha1').update(key).digest('hex').slice(0, 15);
const words = text => text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
const jaccard = (a, b) => {
  const left = new Set(a);
  const right = new Set(b);
  const shared = [...left].filter(word => right.has(word)).length;
  return shared / (left.size + right.size - shared);
};
const significant = text => words(text).filter(word => word.length > 3 && !['which', 'following', 'correct', 'statement', 'statements', 'given', 'above', 'about'].includes(word));

const read = name => JSON.parse(readFileSync(join(out, name), 'utf8'));

// A KSG question whose options still carry a second `(a)`-`(d)` block printed inside them came out of
// the PDF merged with the codes list; its key then points at the wrong text, so it is left out.
const ksg = read('ksg.json').filter(question => question.answer && question.options.every(Boolean) &&
  question.options.length === 4 && question.prompt.length >= 15 && new Set(question.options).size === 4 &&
  // A lowered first letter means the scan began mid-sentence: the start of the question is lost.
  /^[A-Z0-9“‘(]/.test(question.prompt) &&
  !question.options.some(option => /\([a-d]\)|select the correct/i.test(option)));
const upsc = [];
for (const year of [2016, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]) {
  try {
    upsc.push(...read(`upsc-${year}.json`));
  } catch {
    // A year whose OCR produced nothing usable stays out; the run reports the counts it did load.
  }
}
const exemplars = read('exemplars.json');

// The official papers carry no accessible answer key, so each OCR'd question borrows the key from the
// year-tagged copy of the same question in KSG's book, matched on stem and options.
function matchKeys() {
  const pool = ksg.filter(question => question.paperYear && question.answer);
  const keyed = new Set();
  let matched = 0;
  for (const question of upsc) {
    const stem = significant(question.prompt);
    const options = question.options.map(text => words(text).sort().join(' '));
    let best = null;
    let bestScore = 0;
    for (const candidate of pool) {
      if (Math.abs(candidate.options.length - options.length) > 0) continue;
      const stemScore = jaccard(stem, significant(candidate.prompt));
      if (stemScore < 0.55) continue;
      const optionScore = jaccard(options.sort().join(' ').split(' '), candidate.options.map(text => words(text).sort().join(' ')).join(' ').split(' '));
      const score = stemScore * 0.7 + optionScore * 0.3;
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    if (best && bestScore >= 0.68) {
      question.answer = best.answer;
      keyed.add(question.locator);
      matched += 1;
    }
  }
  return { matched, keyed };
}

// The three pools share one shape: prompt, four options, an answer index, and where it came from.
function pool() {
  const rows = [];
  const unmatched = { upsc: 0, ksg: 0, exemplar: 0, duplicate: 0 };
  const push = (text, row) => {
    // The parsers keep the printed letter; the bank stores the option's index.
    if (typeof text.answer === 'string') text = { ...text, answer: 'abcd'.indexOf(text.answer.toLowerCase()) };
    if (!(text.answer >= 0 && text.answer < 4)) {
      unmatched.duplicate += 1;
      return;
    }
    // The exemplars already know their chapter's topic from the catalog, so that is a reliable fallback.
    const topicId = classify(`${text.prompt} ${text.options.join(' ')}`) ??
      (row.source_id.startsWith('ncert-exemplar') ? text.topic : null);
    if (!topicId) {
      if (row.source_id === 'upsc-cse-prelims-gs1') unmatched.upsc += 1;
      else if (row.source_id === 'ncert-exemplar') unmatched.exemplar += 1;
      else unmatched.ksg += 1;
      return;
    }
    const { wordingHash, answerHash } = fingerprint({ prompt: text.prompt, options: text.options, answer: text.answer });
    rows.push({ ...row, wording_hash: wordingHash, answer_hash: answerHash, options: JSON.stringify(text.options),
      prompt: text.prompt, answer: text.answer, subject_id: topicSubject.get(topicId), topic_id: topicId });
  };

  for (const question of upsc) {
    if (question.answer === null || !question.options.every(Boolean)) {
      unmatched.upsc += 1;
      continue;
    }
    push(question, {
      id: id(`upsc|${question.locator}`), source_id: 'upsc-cse-prelims-gs1', origin_key: question.locator,
      paper: question.paper, paper_year: question.paperYear, locator: question.locator,
      explanation: `UPSC Civil Services Prelims GS Paper I ${question.paperYear}, Q${question.number}. Answer key matched from the year-tagged copy in KSG's 10,000 PT Questions; UPSC's own key is not published in an accessible file.`,
      tags: JSON.stringify(['upsc', 'pyq', String(question.paperYear), 'gs-paper-1']),
    });
  }
  for (const question of exemplars) {
    if (!question.answer) {
      unmatched.exemplar += 1;
      continue;
    }
    push(question, {
      id: id(`exemplar|${question.locator}`), source_id: question.book, origin_key: question.locator,
      paper: null, paper_year: null, locator: question.locator,
      explanation: `NCERT Exemplar Problems, class ${question.klass} ${question.subject}, chapter ${question.chapter}: ${question.chapterTitle}, multiple-choice question ${question.number}; answer from NCERT's answer key.`,
      tags: JSON.stringify(['ncert', 'exemplar', `class-${question.klass}`, question.subject]),
    });
  }
  for (const question of ksg) {
    const paper = question.paperYear ? 'UPSC CSE Prelims GS Paper I' : null;
    push(question, {
      id: id(`ksg|${question.locator}`), source_id: 'ksg-10000-pt-questions', origin_key: question.locator,
      paper, paper_year: question.paperYear, locator: question.locator,
      explanation: question.paperYear
        ? `KSG India, 10,000 PT Questions, ${question.locator}; the book marks it as a UPSC CSE Prelims ${question.paperYear} question (${question.paper}).`
        : `KSG India, 10,000 PT Questions, ${question.locator}; a practice question written by KSG, not a previous-year paper.`,
      tags: JSON.stringify(['ksg', `set-${question.set}`, ...(question.paperYear ? ['pyq', String(question.paperYear)] : [])]),
    });
  }
  return { rows, unmatched };
}

const database = createDatabase({ filename: dbPath, onError: error => console.error(error) });
await database.init(seedStarter);
if (process.argv.includes('--reset')) {
  // The loader is idempotent question by question, but a parser fix can leave bad rows behind, so a
  // reset drops the imported questions and the quizzes built from them before loading afresh.
  await database.transaction('write', async db => {
    await db.run(`DELETE FROM quiz_questions WHERE quiz_id IN (SELECT id FROM quizzes WHERE origin = 'built')`);
    await db.run(`DELETE FROM quizzes WHERE origin = 'built'`);
    await db.run(`DELETE FROM questions WHERE origin = 'imported'`);
  });
}
const { matched } = matchKeys();
const { rows, unmatched } = pool();
const now = Date.now();

const sources = [
  ['ksg-10000-pt-questions', 'other', '10,000 PT Questions', 'KSG India', null, null, null,
    'Publisher free PDF from ksgindia.in; no reuse licence stated.',
    'https://www.ksgindia.com', 'reference', 'Practice questions and year-tagged previous-year questions; imported at the owner\'s request.'],
  ['upsc-cse-prelims-gs1', 'pyq', 'UPSC Civil Services Prelims GS Paper I (2016-2026)', 'Union Public Service Commission', null, null, null,
    'UPSC website content; no reuse terms stated.', 'https://upsc.gov.in/exam-documents/question-papers', 'reference',
    'English pages OCR\'d and imported; Hindi pages skipped; answer keys matched from KSG.'],
];
for (const book of new Set(rows.filter(row => row.source_id.startsWith('ncert-exemplar')).map(row => row.source_id))) {
  const [, klass, subject] = book.match(/class-(\d+)-(\w+)/);
  sources.push([book, 'exemplar', `NCERT Exemplar Problems: class ${klass} ${subject}`, 'NCERT', null, Number(klass), null,
    'NCERT copyright, all rights reserved.', 'https://ncert.nic.in/exemplar-problems.php', 'reference',
    'Multiple-choice questions with NCERT\'s own answer key.']);
}

await database.transaction('write', async db => {
  for (const [sourceId, kind, title, publisher, code, klass, year, license, url, reuse, notes] of sources) {
    await db.run(`INSERT INTO sources (id, kind, title, publisher, code, class_level, year, license, license_url, reuse, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      sourceId, kind, title, publisher, code, klass, year, license, url, reuse, notes, now);
  }
  for (let offset = 0; offset < rows.length; offset += 200) {
    const batch = rows.slice(offset, offset + 200);
    await db.run(`INSERT INTO questions (id, wording_hash, answer_hash, context, prompt, options, answer, explanation,
      subject_id, topic_id, difficulty, tags, language, source_id, chapter_id, paper, paper_year, origin, origin_key,
      locator, excerpt, near_duplicate_of, verification, status, review_note, created_at, updated_at)
      VALUES ${batch.map(() => '(?, ?, ?, \'\', ?, ?, ?, ?, ?, ?, NULL, ?, \'en\', ?, NULL, ?, ?, \'imported\', ?, ?, NULL, NULL, NULL, \'approved\', NULL, ?, ?)').join(', ')}
      ON CONFLICT DO NOTHING`,
      ...batch.flatMap(row => [row.id, row.wording_hash, row.answer_hash, row.prompt, row.options, row.answer,
        row.explanation, row.subject_id, row.topic_id, row.tags, row.source_id, row.paper, row.paper_year,
        row.origin_key, row.locator, now, now]));
  }
});

const counts = await database.transaction('read', db => db.all(`SELECT source_id, paper, paper_year,
  CAST(COUNT(*) AS INTEGER) AS questions FROM questions WHERE origin = 'imported'
  GROUP BY source_id, paper, paper_year ORDER BY source_id, paper_year`));
const built = await buildQuizzes({ database }, { size: 10, minSize: 5 });
const totals = await database.transaction('read', db => db.get(`SELECT CAST(COUNT(*) AS INTEGER) AS questions,
  CAST(SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS INTEGER) AS approved FROM questions`));
const quizzes = await database.transaction('read', db => db.get(`SELECT CAST(COUNT(*) AS INTEGER) AS quizzes,
  CAST(SUM((SELECT COUNT(*) FROM quiz_questions qq WHERE qq.quiz_id = q.id)) AS INTEGER) AS questions FROM quizzes q`));

console.log(JSON.stringify({ upscKeyed: matched, unmatched,
  built: { quizzes: built.created.length, waiting: built.waiting }, counts, totals, quizzes }, null, 2));
await database.close();
