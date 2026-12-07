import { randomUUID } from 'node:crypto';

// Every import and build leaves one row behind, so the history of the bank can be read later.
// `db` is a connection inside an open transaction.
export function recordRun(db, { stage, label, model = null, stats, startedAt, finishedAt }) {
  return db.run('INSERT INTO pipeline_runs (id, stage, label, model, stats, started_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    randomUUID(), stage, label, model, JSON.stringify(stats), startedAt, finishedAt);
}
