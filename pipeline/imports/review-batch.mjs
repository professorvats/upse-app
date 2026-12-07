import { setTimeout as delay } from 'node:timers/promises';

// The public provider shares one quota across workers. Defer calls until its retry window opens.
let resumeAfter = 0;
export async function reviewBatch(llm, messages, settings) {
  for (let attempt = 0; ; attempt++) {
    while (resumeAfter > Date.now()) await delay(Math.min(resumeAfter - Date.now(), 60000));
    try {
      return await llm.json(messages, settings);
    } catch (error) {
      if (error.status !== 429) {
        const temporary =
          error.message === 'fetch failed' ||
          error.name === 'TimeoutError' ||
          [502, 503, 504].includes(error.status);
        if (!temporary || attempt >= 3) throw error;
        await delay(1000 * 2 ** attempt);
        continue;
      }
      if (attempt >= 5) throw error;
      const backoff =
        Number.isFinite(error.retryMs) && error.retryMs > 0 ? error.retryMs : 30000 * (attempt + 1);
      resumeAfter = Math.max(resumeAfter, Date.now() + backoff + Math.random() * 1500);
    }
  }
}
