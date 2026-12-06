import { createHash } from 'node:crypto';

const stopWords = new Set(('a an the of in on at to for from by with and or is are was were be been being which who whom whose what when where why how ' +
  'this that these those it its as into than then there their they them not no above following given statement statements correct incorrect').split(' '));

// Two questions count as "the same wording" when this makes their text identical.
// It is deliberately typographic only: paraphrases stay different, as they should.
export function normalizeWording(text) {
  return String(text)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‘’‛′`]/g, "'")
    .replace(/[“”‟″]/g, '"')
    .replace(/[‐‑‒–—―−]/g, '-')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const sha256 = text => createHash('sha256').update(text).digest('hex');

/** The two duplicate keys of a question. `answer` is the index of the correct option. */
export function fingerprint({ context = '', prompt, options, answer }) {
  if (!Number.isInteger(answer) || !options[answer]) throw new RangeError('The answer must point at an option.');
  const stem = [context, prompt].map(normalizeWording).join('\u241F');
  const choices = options.map(normalizeWording);
  return {
    // The same stem with the same set of options, in any order.
    wordingHash: sha256(stem + '\u241F' + [...choices].sort().join('\u241F')),
    // The same stem with the same correct option, whatever the distractors are.
    answerHash: sha256(stem + '\u241F' + choices[answer]),
  };
}

// The words that carry the meaning, for spotting questions that are near-identical in wording.
export function wordingTokens(text) {
  return new Set(normalizeWording(text).split(' ').filter(word => word && !stopWords.has(word)));
}

/** At or above this similarity, a question is flagged as near-identical to an existing one. It is a
 *  review hint only: two questions that share this much wording are allowed, as long as they differ. */
export const nearDuplicateThreshold = 0.65;

/** Jaccard similarity of two token sets, from 0 (nothing shared) to 1 (the same words). */
export function tokenSimilarity(a, b) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  return shared / (a.size + b.size - shared);
}
