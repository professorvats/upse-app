import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildApp } from './app.js';

const databaseUrl = process.env.DATABASE_URL?.trim();
const filename = databaseUrl ? undefined : resolve(process.env.DB_PATH || 'data/quiz.sqlite');
if (filename) mkdirSync(dirname(filename), { recursive: true });

const app = buildApp({
  filename,
  databaseUrl,
  origins: process.env.FRONTEND_ORIGINS?.split(',').map(origin => origin.trim()).filter(Boolean),
  logger: true,
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    app.close().catch(error => {
      app.log.error(error);
      process.exitCode = 1;
    });
  });
}

try {
  await app.listen({ port: Number(process.env.PORT || 3000), host: process.env.HOST || '127.0.0.1' });
  app.log.info({ database: databaseUrl ? 'postgresql' : 'sqlite' }, 'Database ready');
} catch (error) {
  app.log.error(error);
  await app.close();
  process.exitCode = 1;
}
