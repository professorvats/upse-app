import { normalizeWording } from '../../backend/src/wording.js';

// Everything a question must satisfy before it may enter the bank. `problems` lists the reasons it
// does not; an empty list means the question is well-formed and grounded in its source.
export const limits = { prompt: 700, context: 1500, option: 220, explanation: 1000, excerpt: 400 };

const key = '[a-z0-9][a-z0-9-]{0,39}';
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;
const difficulties = ['easy', 'medium', 'hard'];

export function validateQuestion(question, { allowedTopics = [], sourceText = null, optionCount = 4 } = {}) {
  const problems = [];
  const fail = code => problems.push(code);
  const context = typeof question.context === 'string' ? question.context.trim() : '';
  const prompt = typeof question.prompt === 'string' ? question.prompt.trim() : '';
  const options = Array.isArray(question.options) ? question.options.map(option => String(option ?? '').trim()) : [];
  const explanation = typeof question.explanation === 'string' ? question.explanation.trim() : '';
  const difficulty = question.difficulty ?? 'medium';
  const topic = question.topic ?? null;

  if (typeof question.key !== 'string' || !new RegExp(`^${key}$`).test(question.key)) fail('key-missing-or-invalid');
  if (prompt.length < 15) fail('prompt-too-short');
  if (prompt.length > limits.prompt) fail('prompt-too-long');
  if (context.length > limits.context) fail('context-too-long');
  // A stem that points at "the text" leaves a player who never sees the text unable to answer.
  if (!context && /\b(the (passage|text|chapter|paragraph|extract)|this (passage|chapter)|as per the (text|chapter|passage))\b/i.test(prompt)) {
    fail('prompt-refers-to-missing-context');
  }
  if (options.length !== optionCount) fail(optionCount === 4 ? 'needs-four-options' : 'wrong-option-count');
  if (options.some(option => !option)) fail('option-empty');
  if (options.some(option => option.length > limits.option)) fail('option-too-long');
  const distinct = new Set(options.map(normalizeWording));
  if (distinct.size !== options.length) fail('option-repeated');
  if (options.some(option => /^(all|none) (of )?the above\b/i.test(option))) fail('option-all-or-none');
  if (!Number.isInteger(question.answer) || !options[question.answer]) {
    fail('answer-outside-options');
  } else {
    // The key must be unmistakable: no other option may restate it in more or fewer words.
    const right = normalizeWording(options[question.answer]);
    const restates = text => {
      const [short, long] = [right, normalizeWording(text)].sort((a, b) => a.length - b.length);
      // Two options that are the same words are already reported as a repeat.
      return long !== short && long.includes(short) && short.split(' ').length >= 2;
    };
    if (options.some((option, index) => index !== question.answer && restates(option))) fail('answer-ambiguous');
  }
  if (explanation.length < 20) fail('explanation-too-short');
  if (explanation.length > limits.explanation) fail('explanation-too-long');
  if (!difficulties.includes(difficulty)) fail('difficulty-invalid');
  if (topic !== null && !allowedTopics.includes(topic)) fail('topic-not-allowed');
  const tags = question.tags ?? [];
  if (!Array.isArray(tags) || tags.length > 8 || tags.some(tag => typeof tag !== 'string' || !new RegExp(`^${key}$`).test(tag))) {
    fail('tags-invalid');
  }
  const locator = question.locator ?? null;
  if (locator !== null && (typeof locator !== 'string' || locator.length > 120)) fail('locator-invalid');

  // The evidence must be quoted from the source the question was written from.
  let excerpt = null;
  if (sourceText !== null) {
    const quoted = typeof question.excerpt === 'string' ? question.excerpt.trim() : '';
    if (!quoted) fail('excerpt-missing');
    else if (quoted.length > limits.excerpt) fail('excerpt-too-long');
    else if (!normalizeWording(sourceText).includes(normalizeWording(quoted))) fail('excerpt-not-in-source');
    if (quoted) excerpt = quoted;
  } else if (typeof question.excerpt === 'string' && question.excerpt.trim()) {
    excerpt = question.excerpt.trim().slice(0, limits.excerpt);
  }

  return {
    problems,
    question: { context, prompt, options, answer: question.answer, explanation, difficulty, topic, tags, locator, excerpt },
  };
}
