import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDatabase } from '../../backend/src/database.js';
import { seedContent } from '../../backend/src/content.js';

const pipeline = fileURLToPath(new URL('..', import.meta.url));

// A pipeline/.env file (see .env.example) may set the model keys, and nothing else: which database
// the pipeline writes to is decided by the environment alone, never by a file.
const modelKeys = ['LLM_BASE_URL', 'LLM_API_KEY', 'LLM_MODEL', 'LLM_VERIFY_BASE_URL', 'LLM_VERIFY_API_KEY', 'LLM_VERIFY_MODEL'];
const envFile = resolve(pipeline, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const [key, value] = line.split(/=(.*)/s).map(part => part?.trim());
    if (modelKeys.includes(key) && value && process.env[key] === undefined) process.env[key] = value;
  }
}

export const paths = {
  catalog: resolve(pipeline, 'catalog'),
  // Downloaded books and their text stay on this machine; they are not committed.
  cache: resolve(pipeline, '.cache'),
  // Generated candidates are committed, so the bank can be rebuilt and reviewed from the repository.
  out: resolve(pipeline, 'out'),
};

// The pipeline writes to the API's own database: a SQLite file by default, or PostgreSQL when
// DATABASE_URL is set. No file may choose the database, so the hosted one is never hit by accident.
export async function openDatabase() {
  const databaseUrl = process.env.DATABASE_URL?.trim() || undefined;
  const url = databaseUrl && new URL(databaseUrl);
  const filename = url ? undefined : resolve(process.env.DB_PATH ?? resolve(pipeline, '../backend/data/quiz.sqlite'));
  if (filename) mkdirSync(dirname(filename), { recursive: true });
  const database = createDatabase({ filename, databaseUrl, onError: error => console.error('Database connection closed:', error.code) });
  await database.init(seedContent);
  return { database, target: url ? `PostgreSQL ${url.hostname}${url.pathname}` : `SQLite ${filename}` };
}
