import { recordRun } from './runs.mjs';

// The second opinion never sees the key or the explanation: it answers the question blind, and the
// answer is compared with the key. A question is "verified" when the two agree.
const instruction = 'You answer multiple-choice questions on India’s school textbooks from knowledge alone.' +
  ' Reply with JSON only, exactly of this form: {"answer": <index of the correct option, counting from 0>, "confidence": "high" | "medium" | "low"}';

/** Asks a model to answer draft questions blind, and records whether it agrees with each key. */
export async function verifyQuestions(ctx, { llm, source, limit = 500, concurrency = 4, log = () => {}, now = Date.now }) {
  const startedAt = now();
  const rows = await ctx.database.transaction('read', db => db.all(`SELECT id, context, prompt, options, answer FROM questions
    WHERE status = 'draft' AND verification IS NULL ${source ? 'AND source_id = ?' : ''} ORDER BY id LIMIT ?`,
  ...(source ? [source] : []), limit));
  const queue = [...rows];
  const failures = [];
  let agreed = 0;
  let checked = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    for (let row = queue.shift(); row; row = queue.shift()) {
      const options = JSON.parse(row.options);
      const question = [row.context, row.prompt, options.map((option, index) => `${'ABCD'[index]}. ${option}`).join('\n')].filter(Boolean).join('\n\n');
      try {
        const reply = await llm.json([{ role: 'system', content: instruction }, { role: 'user', content: question }], { temperature: 0, maxTokens: 60 });
        const answer = Number(reply?.answer);
        if (!Number.isInteger(answer)) throw new Error('The model gave no answer.');
        const matches = answer === row.answer;
        agreed += matches ? 1 : 0;
        checked += 1;
        await ctx.database.transaction('write', db => db.run('UPDATE questions SET verification = ?, updated_at = ? WHERE id = ?',
          JSON.stringify({ method: 'blind-answer', model: llm.model, answer, agreed: matches, confidence: reply.confidence ?? null, at: now() }),
          now(), row.id));
      } catch (error) {
        failures.push(`${row.id}: ${error.message}`);
        log(`FAILED ${row.id}: ${error.message}`);
      }
    }
  }));
  await ctx.database.transaction('write', db => recordRun(db, {
    stage: 'verify', label: `${checked} questions`, model: llm.model, startedAt, finishedAt: now(),
    stats: { checked, agreed, failed: failures.length },
  }));
  return { checked, agreed, failures };
}
