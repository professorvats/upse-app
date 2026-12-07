// Telegram deploys JS modules only from tgcloud/. Copy the server-owned content there at build time.
import { mkdir, copyFile } from 'node:fs/promises';
const target = new URL('../tgcloud/lib/bank/', import.meta.url);
await mkdir(target, { recursive: true });
for (const file of ['quizzes.js', 'catalog.js', 'practice-bank.js', 'school-maths.js', 'curriculum-bank.js']) {
  await copyFile(new URL('../../backend/src/' + file, import.meta.url), new URL(file, target));
}
