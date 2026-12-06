import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fingerprint, nearDuplicateThreshold, normalizeWording, tokenSimilarity, wordingTokens } from '../src/wording.js';

const question = (prompt, options, answer, context = '') => fingerprint({ context, prompt, options, answer });

test('wording normalisation ignores typography that does not change the wording', () => {
  const plain = 'In which year was the Quit India Movement launched?';
  for (const variant of [
    plain, plain.toUpperCase(), plain.replace('India', 'india'),
    'In which year was the Quit India Movement launched',              // no question mark
    '  In   which  year was the Quit  India Movement   launched?  ',   // spacing
    'In which year was the “Quit India” Movement launched?',           // curly quotes
    'In\u00A0which year was the Quit\u2009India Movement launched?',   // unicode spaces
    'In which year was the Quit­ India Movement launched?',            // soft hyphen
    'Ｉｎ which year was the Quit India Movement launched?',           // full-width letters
  ]) {
    assert.equal(normalizeWording(variant), normalizeWording(plain));
  }
});

test('wording normalisation keeps every difference a reader would notice', () => {
  const base = normalizeWording('Who chairs the Rajya Sabha?');
  for (const different of [
    'Who is the chairman of the Rajya Sabha?',       // paraphrase
    'Who chairs the Lok Sabha?',                     // another fact
    'Who chairs the Rajya Sabhas?',                  // another word
    'Who chairs the Rajya Sabhas',                   // trailing typo
  ]) {
    assert.notEqual(normalizeWording(different), base, different);
  }
  assert.equal(normalizeWording('It costs 1,000 rupees.'), normalizeWording('it costs 1000 rupees'));
  assert.notEqual(normalizeWording('Rs. 1,000'), normalizeWording('Rs. 10,000'));
});

test('the wording hash rejects an exact repeat, including reordered options and retyped punctuation', () => {
  const first = question('Which body makes laws for the whole country?',
    ['Parliament', 'Supreme Court', 'Election Commission', 'Planning Commission'], 0);
  const same = question('Which body makes laws for the whole country',
    ['Planning Commission', 'Parliament', 'Supreme Court', 'Election Commission'], 1);
  assert.equal(same.wordingHash, first.wordingHash);
  const retyped = question('WHICH BODY MAKES LAWS FOR THE WHOLE COUNTRY?',
    ['Election Commission', 'Planning Commission', 'Parliament', 'Supreme Court'], 2);
  assert.equal(retyped.wordingHash, first.wordingHash);
});

test('a paraphrase or a changed distractor set is a different wording', () => {
  const first = question('Who chairs the Rajya Sabha ex officio?',
    ['The President', 'The Vice-President', 'The Prime Minister', 'The Speaker'], 1);
  assert.notEqual(question('Who is the ex officio Chairman of the Council of States?',
    ['The President', 'The Vice-President', 'The Prime Minister', 'The Speaker'], 1).wordingHash, first.wordingHash);
  assert.notEqual(question('Who chairs the Rajya Sabha ex officio?',
    ['The President', 'The Vice-President', 'The Speaker', 'The Deputy Chairman'], 1).wordingHash, first.wordingHash);
});

test('the answer hash catches the same stem and answer when only the distractors change', () => {
  const first = question('In which year was the Quit India Movement launched?', ['1940', '1941', '1942', '1943'], 2);
  const rewordedDistractors = question('In which year was the Quit India Movement launched?', ['1919', '1920', '1942', '1930'], 2);
  assert.notEqual(rewordedDistractors.wordingHash, first.wordingHash);
  assert.equal(rewordedDistractors.answerHash, first.answerHash);
  const wrongKey = question('In which year was the Quit India Movement launched?', ['1940', '1941', '1942', '1943'], 1);
  assert.notEqual(wrongKey.answerHash, first.answerHash);
});

test('a shared context is part of the wording, so generic stems stay distinct', () => {
  const statements = number => `Consider the following statements:\n${number}. The President is elected directly.\n2. The President is elected indirectly.`;
  const first = question('Which of the statements is correct?', ['1 only', '2 only'], 1, statements(1));
  const other = question('Which of the statements is correct?', ['1 only', '2 only'], 0, statements('1. The Rajya Sabha can be dissolved'));
  assert.notEqual(other.wordingHash, first.wordingHash);
  assert.equal(question('Which of the statements is correct?', ['2 only', '1 only'], 0).wordingHash,
    question('Which of the statements is correct?', ['1 only', '2 only'], 1).wordingHash);
});

test('a fingerprint needs an answer that points at an option', () => {
  assert.throws(() => question('Why?', ['a', 'b'], 2), RangeError);
  assert.throws(() => question('Why?', ['a', 'b'], -1), RangeError);
});

test('token similarity separates near-identical wording from a real paraphrase', () => {
  const original = wordingTokens('Who chairs the Rajya Sabha ex officio?');
  const near = text => tokenSimilarity(original, wordingTokens(text));
  assert.equal(near('Who chairs the Rajya sabha ex officio ?'), 1);
  // A light edit keeps almost every word of meaning, so it is worth a reviewer's glance.
  assert.ok(near('Who is the ex officio chairman of the Rajya Sabha?') >= nearDuplicateThreshold);
  // The same fact asked in another way shares almost nothing with the original.
  assert.ok(near('Which officer of the Indian Parliament presides over the upper house?') < 0.3);
  assert.ok(near('Which house of Parliament is chaired by the Vice-President of India?') < 0.3);
  assert.equal(tokenSimilarity(new Set(), original), 0);
});

test('boilerplate alone never makes two questions look alike', () => {
  const stem = 'Which of the statements given above is/are correct? ';
  const a = wordingTokens(stem + 'The President is elected directly by the citizens of India.');
  const b = wordingTokens(stem + 'The Finance Commission is constituted by the President every fifth year.');
  assert.ok(tokenSimilarity(a, b) < 0.2);
});
