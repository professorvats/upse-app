// Run collection, review, replacement and packaging against the selected application database.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { approvedPool } from '../../backend/src/content.js';
import { buildQuizzes } from '../src/build.mjs';
import { openDatabase } from '../src/config.mjs';
import { batchTag, target } from './competitive-bank.mjs';

const { values } = parseArgs({ options: { cached: { type: 'boolean' }, plan: { type: 'boolean' } } });
function run(file, ...args) {
  const command = file.endsWith('.py') ? 'python3' : process.execPath;
  const child = spawnSync(command, [join(import.meta.dirname, file), ...args], { stdio: 'inherit' });
  if (child.error) throw child.error;
  if (child.status !== 0)
    throw Error(file + ' stopped before completion. The next run resumes from saved records.');
}

if (!values.cached) {
  for (const name of ['examveda', 'gktoday', 'daily_gk', 'testbook']) run('collect_' + name + '.py');
}
if (values.plan) {
  run('competitive-bank.mjs', '--plan');
} else {
  run('competitive-bank.mjs');
  run('sample_competitive_keys.mjs');
  const { database } = await openDatabase();
  try {
    while (true) {
      const summary = await database.get(
        `SELECT COUNT(*) AS n, COUNT(difficulty) AS rated ${approvedPool} AND tags LIKE ?`,
        '%' + batchTag + '%',
      );
      if (Number(summary.n) === target && Number(summary.rated) === target) break;
      if (Number(summary.rated) < Number(summary.n))
        run('rate_school_bank.mjs', '--competitive', '--workers', '4');
      run('competitive-bank.mjs');
      const filled = await database.get(
        `SELECT COUNT(*) AS n ${approvedPool} AND tags LIKE ?`,
        '%' + batchTag + '%',
      );
      if (Number(filled.n) < target)
        throw Error(
          'Publisher candidates exhausted before the playable target. Collect additional source pages and resume.',
        );
    }
    run('audit_competitive_bank.mjs');
    const result = await buildQuizzes({ database });
    console.log('Built', result.created.length, 'new topic sets.');
  } finally {
    await database.close();
  }
}
