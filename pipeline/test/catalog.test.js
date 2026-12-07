import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseNcertCatalog, parseNcertExemplars } from '../src/ncert-catalog.mjs';
import { readNcertCatalog, readNcertExemplars, readSelection, readTaxonomy } from '../src/catalog.mjs';
import { buildChunks, detectTitle, printedNumber, tidyTitle } from '../src/extract.mjs';
import { paragraphs, readingOrder } from '../src/pdftext.mjs';
import { validateQuestion } from '../src/validate.mjs';
import { bookDensity, questionFloor } from '../src/generate.mjs';
import { subjects as starterSubjects, topics as starterTopics } from '../../backend/src/catalog.js';

// A cut-down copy of the script on ncert.nic.in/textbook.php.
const indexPage = `
function change()
{
else if (document.test.tclass.value==11)
{
	document.test.tsubject.options[1].text="Political Science";
	document.test.tsubject.options[2].text="History";
}
	else if (document.test.tclass.value==12)
{
	document.test.tsubject.options[1].text="History";
}
function change1(sind)
{
	else if((document.test.tclass.value==11) && (document.test.tsubject.options[sind].text=="Political Science"))
	{
		document.test.tbook.options[1].text="India Constitution at Work";
		document.test.tbook.options[1].value="textbook.php?keps2=0-10"
		//document.test.tbook.options[2].text="Retired Book";
		//document.test.tbook.options[2].value="textbook.php?keps9=0-9"
		document.test.tbook.options[3].text="Bharat ka Samvidhan";
		document.test.tbook.options[3].value="textbook.php?khps2=0-10"
	}
	else if((document.test.tclass.value==12) && (document.test.tsubject.options[sind].text=="History"))
	{
		document.test.tbook.options[1].text="Themes in Indian History-I";
		document.test.tbook.options[1].value="textbook.php?lehs1=0-4"
	}
}
function openSelectedBook() {
`;

test('the NCERT index is read into a textbook catalogue', () => {
  const books = parseNcertCatalog(indexPage);
  // English editions come before translations, a book NCERT has commented out is not listed.
  assert.deepEqual(books, [
    { class: 11, subject: 'Political Science', language: 'en', code: 'keps2', title: 'India Constitution at Work', chapters: 10 },
    { class: 11, subject: 'Political Science', language: 'hi', code: 'khps2', title: 'Bharat ka Samvidhan', chapters: 10 },
    { class: 12, subject: 'History', language: 'en', code: 'lehs1', title: 'Themes in Indian History-I', chapters: 4 },
  ]);
  assert.deepEqual(parseNcertCatalog(indexPage, [12]).map(book => book.code), ['lehs1']);
  assert.throws(() => parseNcertCatalog('<html>redesigned</html>'), /changed/);
});

// A cut-down copy of the exemplar-problems page: a tab per class, an <h4> per subject, a link per chapter.
const exemplarPage = `
<div class="tab-pane fade show active" id="pills-classvi" role="tabpanel">
  <h4>Mathematics </h4>
  <ul>
    <li><a href="pdf/publication/exemplarproblem/classVI/Mathematics/feep101.pdf" target="_blank">Unit 1 (Number System)</a></li>
    <li><a href="pdf/publication/exemplarproblem/classVI/Mathematics/feep102.pdf" target="_blank">Unit 2 (Geometry)</a></li>
  </ul>
  <h4>Science</h4>
  <ul>
    <li><a href="pdf/publication/exemplarproblem/classVI/science/feep201.pdf" target="_blank">Unit 1</a></li>
    <li><a href="pdf/publication/exemplarproblem/classVI/science/feep216.pdf" target="_blank">Unit 16</a></li>
    <li><a href="pdf/publication/exemplarproblem/classVI/science(hindi)/hhep201.pdf" target="_blank">उत्तरमाला</a></li>
  </ul>
</div>
<div class="tab-pane fade" id="pills-classvii" role="tabpanel">
  <h4>Science</h4>
  <ul>
    <li><a href="pdf/publication/exemplarproblem/classVII/Science/geep101.pdf" target="_blank">Unit 1</a></li>
    <li><a href="pdf/publication/exemplarproblem/classVII/Science/geep1an.pdf" target="_blank">Answer</a></li>
  </ul>
</div>
<div class="tab-pane fade" id="pills-classviii" role="tabpanel"></div>`;

test('the exemplar page is read into a catalogue of question books', () => {
  const books = parseNcertExemplars(exemplarPage);
  // Chapters are counted from the highest number, the answer keys and the Hindi editions are left out.
  assert.deepEqual(books, [
    { class: 6, subject: 'Mathematics', language: 'en', code: 'feep1', title: 'Mathematics Exemplar Problems', chapters: 2,
      urlPrefix: 'pdf/publication/exemplarproblem/classVI/Mathematics/feep1' },
    { class: 6, subject: 'Science', language: 'en', code: 'feep2', title: 'Science Exemplar Problems', chapters: 16,
      urlPrefix: 'pdf/publication/exemplarproblem/classVI/science/feep2' },
    { class: 7, subject: 'Science', language: 'en', code: 'geep1', title: 'Science Exemplar Problems', chapters: 1,
      urlPrefix: 'pdf/publication/exemplarproblem/classVII/Science/geep1' },
  ]);
  assert.deepEqual(parseNcertExemplars(exemplarPage, [7]).map(book => book.code), ['geep1']);
  assert.throws(() => parseNcertExemplars('<html>redesigned</html>'), /changed/);
});

test('the checked-in catalogue and the selection agree with each other and with the taxonomy', () => {
  const taxonomy = readTaxonomy();
  const catalogue = readNcertCatalog();
  assert.equal(new Set(taxonomy.subjects.map(subject => subject.id)).size, taxonomy.subjects.length);
  assert.equal(new Set(taxonomy.topics.map(topic => topic.id)).size, taxonomy.topics.length);
  for (const book of catalogue.books) {
    assert.ok(book.class >= 6 && book.class <= 12);
    assert.ok(book.chapters >= 1);
    assert.match(book.code, /^[a-z]{4}\d$/);
  }
  const books = readSelection({ taxonomy, ncert: catalogue });
  assert.ok(books.length >= 30);
  const exemplarPrefix = new Map(readNcertExemplars().filter(book => book.language === 'en').map(book => [book.code, book.urlPrefix]));
  for (const book of books) {
    // An exemplar's chapters sit under their own path, a textbook's under /textbook/pdf/.
    if (book.license) {
      assert.ok(book.chapters.every(chapter => book.chapterUrl(chapter.number) === chapter.url));
    } else {
      assert.equal(book.chapterUrl(3), book.kind === 'exemplar'
        ? `https://ncert.nic.in/${exemplarPrefix.get(book.code)}03.pdf`
        : `https://ncert.nic.in/textbook/pdf/${book.code}03.pdf`);
    }
    assert.ok(book.priority === 'core' || book.priority === 'foundation' || book.priority === 'optional');
    for (const chapter of book.chapters) assert.ok(book.topics.includes(chapter.topic) || chapter.topic === null);
  }
  // A book NCERT no longer lists, a topic outside the taxonomy, or an unknown exemplar is refused rather than guessed.
  const selection = { books: [{ id: 'gone', code: 'zzzz9', topics: [] }, { id: 'bad-topic', code: 'keps2', topics: ['not-a-topic'] }] };
  assert.throws(() => readSelection({ taxonomy, ncert: catalogue, selection }), /does not list/);
  assert.throws(() => readSelection({ taxonomy, ncert: catalogue, selection: { books: [selection.books[1]] } }), /not in taxonomy/);
  assert.throws(() => readSelection({ taxonomy, ncert: catalogue, selection: { books: [{ id: 'x', code: 'zzzz9', kind: 'exemplar' }] } }), /exemplar book/);
});

test('the starter subjects and topics keep their ids and titles in the taxonomy', () => {
  const taxonomy = readTaxonomy();
  for (const subject of starterSubjects) {
    assert.equal(taxonomy.subjects.find(item => item.id === subject.id)?.title, subject.title);
  }
  for (const topic of starterTopics) {
    const found = taxonomy.topics.find(item => item.id === topic.id);
    assert.equal(found?.title, topic.title);
    assert.equal(found?.subjectId, topic.subjectId);
    assert.ok(found.starter);
  }
});

test('a two-column page reads down the left column, then down the right, around headings', () => {
  const line = (y, x0, text, size = 10) => ({ y, x0, x1: x0 + text.length * 4.5, size, text });
  const gutter = [280, 300];
  const page = [
    line(700, 60, 'Full-width heading across both columns', 20),
    line(650, 60, 'Left first'), line(650, 310, 'Right first'),
    line(630, 60, 'Left second'), line(630, 310, 'Right second'),
    line(610, 60, 'Left third'), line(610, 310, 'Right third'),
  ];
  assert.deepEqual(readingOrder(page, gutter, 800).map(item => item.text), [
    'Full-width heading across both columns', 'Left first', 'Left second', 'Left third', 'Right first', 'Right second', 'Right third',
  ]);
  // A page that is not in two columns keeps its top-to-bottom order.
  assert.deepEqual(readingOrder(page, null, 800).map(item => item.text), [
    'Full-width heading across both columns', 'Left first', 'Right first', 'Left second', 'Right second', 'Left third', 'Right third',
  ]);
});

test('lines are joined into paragraphs, and a word broken at a line end is made whole', () => {
  const line = (y, text, x0 = 60) => ({ y, x0, x1: 500, size: 10, text });
  const lines = [
    line(300, 'Geography is the description of the'),
    line(288, 'earth. The term geography was coined by'),
    line(276, 'Eratosthenese. The word has been derived from knowl-'),
    line(264, 'edge and graphos.'),
    line(200, 'This line comes after a larger gap.'),
    line(96, '• a list item that continues'),
    line(114, 'on the next line with a hanging indent'),
  ];
  assert.deepEqual(paragraphs(lines), [
    'Geography is the description of the earth. The term geography was coined by Eratosthenese. The word has been derived from knowledge and graphos.',
    'This line comes after a larger gap.',
    '• a list item that continues on the next line with a hanging indent',
  ]);
});

test('a chapter is titled from its "Chapter N" head, its other running heads, or its opening page', () => {
  const line = (text, size, y = 500, x0 = 70) => ({ text, size, y, x0 });
  const heads = list => list.map(([text, count, numbered]) => ({ text, count, numbered: Boolean(numbered) }));
  const page = (number, lines, list) => ({ number, lines, heads: heads(list) });
  const body = (size, start = 300, count = 6) => Array.from({ length: count }, (_, index) => line('A line of the running text.', size, start - index * 14));

  // "Chapter 3 — Health: The Ultimate Treasure 29": the page number goes, a neighbour's "Chapter N" head is not taken.
  const health = [page(1, body(12), [['Reprint 2026-27', 18], ['Chapter 3 — Health: The Ultimate Treasure 29', 9, true], ['Curiosity —', 6]])];
  assert.equal(detectTitle(health, 'Curiosity', { number: 3, subject: 'Science' }), 'Health: The Ultimate Treasure');
  assert.equal(detectTitle(health, 'Curiosity', { number: 4, subject: 'Science' }), null);

  // NCERT prints the book's title as one running head and the chapter's as the other.
  const both = [page(1, [], [['INDIA CONSTITUTION AT WORK', 12], ['ELECTION AND REPRESENTATION', 12]])];
  assert.equal(detectTitle(both, 'India Constitution at Work'), 'Election and Representation');
  // Spelt wrong on the page ("sinc"), it is still the book's; the other head is the chapter's.
  const misspelt = [page(2, [], [['Politics in India sinc Independence', 7], ['Era of One-party Dominance', 5]])];
  assert.equal(detectTitle(misspelt, 'Politics in India since Independence', { number: 2 }), 'Era of One-party Dominance');
  // The subject ("Geography") is not a chapter; "Geography as a Discipline" is.
  const discipline = [page(1, [], [['GEOGRAPHY AS A DISCIPLINE', 5], ['FUNDAMENTALS OF PHYSICAL GEOGRAPHY', 4]])];
  assert.equal(detectTitle(discipline, 'Fundamental of Physical Geography', { number: 1, subject: 'Geography' }), 'Geography as a Discipline');
  // A head with the page number after it; a title too long for one head is printed on two.
  const folio = [page(5, [], [['Reprint 2026-27', 11], ['MINERALS AND ROCKS 43', 6, true]])];
  assert.equal(detectTitle(folio, 'Fundamental of Physical Geography', { number: 5 }), 'Minerals and Rocks');
  const two = [page(9, [], [['Curiosity | Textbook of Science | Grade 6', 20], ['Methods of Separation', 9, true], ['in Everyday Life', 8, true]])];
  assert.equal(detectTitle(two, 'Curiosity', { number: 9, subject: 'Science' }), 'Methods of Separation in Everyday Life');

  // The newer books print the name of a section of the book over several chapters; the opening page names the chapter.
  const opener = [line('New Beginnings:', 30, 700, 86), line('Cities and States', 30, 660, 86), line('Big', 23, 620, 112), line('Questions', 18, 580, 104), ...body(12)];
  const section = [page(4, opener, [['Tapestry of the Past', 7]])];
  assert.equal(detectTitle(section, 'Exploring Society India and Beyond Part-I', { number: 4 }), 'Tapestry of the Past');
  assert.equal(detectTitle(section, 'Exploring Society India and Beyond Part-I', { number: 4, themes: ['Tapestry of the Past'] }), 'New Beginnings: Cities and States');
  // Under "Chapter N" the title need not be in display type; a head that is the end of a title is left for it.
  const marked = [page(1, [line('Chapter 3', 18, 760, 93), line('Atmosphere and', 28, 720, 93), line('Climate', 28, 685, 93), ...body(11, 600)], [['Grade 9 – Part 1', 7], ['and Climate', 8]])];
  assert.equal(detectTitle(marked, 'Understanding Society India and Beyond PART-I', { number: 3, subject: 'Social Science' }), 'Atmosphere and Climate');
  // Without that line only display type counts, and the page's furniture is not a title.
  const display = [page(1, [line('Power-sharing', 65, 700), line('Overview', 18, 600), ...body(14)], [['Exercises', 3]])];
  assert.equal(detectTitle(display, 'Democratic Politics II'), 'Power-sharing');
  assert.equal(detectTitle([page(1, [line('NOTES FOR THE TEACHER', 24, 700), ...body(14)], [])], 'Understanding Economic Development'), null);
  assert.equal(detectTitle([{ number: 1, lines: [], heads: [] }]), null);

  // The number the opening pages carry: "Chapter 11" in display type, and nothing weaker.
  assert.equal(printedNumber([page(1, [line('Chapter 11', 30, 700), line('11.1 What is photosynthesis', 12, 500), ...body(11)], [])]), 11);
  assert.equal(printedNumber([page(1, [line('Chapter 3', 18, 700), line('6.1 A table', 12, 500), line('6.2 Another', 11, 400)], [])]), 3);
  assert.equal(printedNumber([page(1, [line('as you read in Chapter 7', 11, 500), line('5.1 A figure', 12, 400)], [])]), null);
  assert.equal(printedNumber([page(1, body(11), [])]), null);

  assert.equal(tidyTitle('THE MAKING OF A GLOBAL WORLD'), 'The Making of a Global World');
  assert.equal(tidyTitle('Rights in the Indian Constitution'), 'Rights in the Indian Constitution');
  assert.equal(tidyTitle('DEVELOPMENTDEVELOPMENTDEVELOPMENT'), 'Development');
  assert.equal(tidyTitle('POST-MAURYAN TRENDS'), 'Post-Mauryan Trends');
  // Small capitals that the PDF decoded letter by letter, and a title set in lower case.
  assert.equal(tidyTitle('the MughAl School of MInIAture PAIntIng'), 'The Mughal School of Miniature Painting');
  assert.equal(tidyTitle('chemistry and metallurgy in india'), 'Chemistry and Metallurgy in India');
});

test('paragraphs are grouped into chunks around the target size without splitting a paragraph', () => {
  const paragraph = (page, words) => ({ page, text: Array(words).fill('word').join(' ') });
  const chunks = buildChunks([paragraph(1, 300), paragraph(2, 300), paragraph(3, 300), paragraph(4, 10)], { target: 600 });
  assert.deepEqual(chunks.map(chunk => [chunk.words, chunk.pages]), [[600, [1, 2]], [310, [3, 4]]]);
  assert.equal(chunks[0].index, 1);
  // A single paragraph longer than the maximum is cut at sentence ends.
  const long = buildChunks([{ page: 5, text: ('One two three four five. '.repeat(300)).trim() }], { target: 50, max: 60 });
  assert.ok(long.length > 5 && long.every(chunk => chunk.words <= 60 && chunk.paragraphs[0].text.trim().endsWith('.')));
});

test('a book with a question target spreads it over its words, never denser than the floor', () => {
  assert.equal(bookDensity(100000, null, 140), 140);
  assert.equal(bookDensity(800000, 4000), 200);
  // A short book cannot carry a large target: the floor wins, and the plan reports the shortfall.
  assert.equal(bookDensity(130, 4000), questionFloor);
});

test('a question is checked for shape, answer, topic and evidence', () => {
  const sourceText = 'The Vice-President of India is the ex officio Chairman of the Rajya Sabha. The Deputy Chairman is elected from among its members.';
  const good = {
    key: 'q1', context: '', prompt: 'Who chairs the Rajya Sabha by virtue of office?',
    options: ['The President', 'The Vice-President', 'The Prime Minister', 'The Speaker'], answer: 1,
    explanation: 'The Constitution makes the Vice-President the ex officio Chairman of the Rajya Sabha.',
    difficulty: 'easy', topic: 'parliament', tags: ['rajya-sabha'], locator: 'p. 4',
    excerpt: 'The Vice-President of India is the ex officio Chairman of the Rajya Sabha.',
  };
  const check = (question, options = {}) => validateQuestion(question, { allowedTopics: ['parliament', 'executive'], sourceText, ...options }).problems;
  assert.deepEqual(check(good), []);
  const broken = { ...good, prompt: 'Why?', options: ['a', 'b', 'c'], answer: 5, explanation: 'x', topic: 'nope', tags: [7], excerpt: 'This sentence is not in the source.' };
  assert.deepEqual(check(broken), ['prompt-too-short', 'needs-four-options', 'answer-outside-options', 'explanation-too-short', 'topic-not-allowed',
    'tags-invalid', 'excerpt-not-in-source']);
  assert.deepEqual(check({ ...good, options: ['Article 32', 'Article 32 of the Constitution', 'Article 19', 'Article 21'], answer: 0 }), ['answer-ambiguous']);
  assert.deepEqual(check({ ...good, options: ['All of the above', 'b', 'c', 'd'], answer: 0 }), ['option-all-or-none']);
  assert.deepEqual(check({ ...good, options: ['Lok Sabha', 'Lok sabha', 'c', 'd'], answer: 0 }), ['option-repeated']);
  assert.deepEqual(check({ ...good, key: 'Bad Key' }), ['key-missing-or-invalid']);
  assert.deepEqual(check({ ...good, context: '', prompt: 'According to the passage, who chairs the Rajya Sabha by virtue of office?' }), ['prompt-refers-to-missing-context']);
  assert.deepEqual(check({ ...good, excerpt: undefined }), ['excerpt-missing']);
  // Without the source text on this machine there is nothing to check the evidence against.
  assert.deepEqual(check({ ...good, excerpt: 'anything' }, { sourceText: null }), []);
  assert.equal(validateQuestion(good, { allowedTopics: ['parliament'], sourceText }).question.topic, 'parliament');
});
