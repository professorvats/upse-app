import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import pg from 'pg';
import { buildApp } from '../src/app.js';

const connectionString = process.env.TEST_DATABASE_URL;

test('PostgreSQL imports an active ranked room and records one score from concurrent answers', {
  skip: !connectionString,
}, async t => {
  const directory = mkdtempSync(join(tmpdir(), 'upsc-pg-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, 'source.sqlite');
  const schema = 'upsc_test_' + randomUUID().replaceAll('-', '');
  const admin = new pg.Client({ connectionString });
  await admin.connect();
  t.after(async () => {
    try {
      await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
    } finally {
      await admin.end();
    }
  });
  await admin.query('CREATE SCHEMA ' + schema);
  const scopedUrl = new URL(connectionString);
  scopedUrl.searchParams.set('options', '-c search_path=' + schema);
  const databaseUrl = scopedUrl.toString();

  async function request(app, method, url, { body, token, status = 200 } = {}) {
    const headers = token ? { authorization: 'Bearer ' + token } : {};
    const response = await app.inject({ method, url: '/api/v1' + url, headers, payload: body });
    assert.equal(response.statusCode, status, response.body);
    return response.json();
  }

  const sqlite = buildApp({ filename });
  let profile;
  let room;
  try {
    profile = await request(sqlite, 'POST', '/profiles', { body: { name: 'Migration test' }, status: 201 });
    room = await request(sqlite, 'POST', '/rooms', {
      body: { quizId: 'indian-polity', name: 'Migration test', mode: 'solo', profileToken: profile.token },
      status: 201,
    });
    await request(sqlite, 'POST', '/rooms/' + room.room.code + '/start', { token: room.token });
  } finally {
    await sqlite.close();
  }

  const output = execFileSync(process.execPath, [
    fileURLToPath(new URL('../src/migrate-sqlite.js', import.meta.url)), filename,
  ], { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: 'utf8' });
  const counts = JSON.parse(output);
  const source = new DatabaseSync(filename, { readOnly: true });
  try {
    const tables = source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
    for (const { name } of tables) {
      assert.equal(counts[name], source.prepare(`SELECT COUNT(*) AS count FROM "${name}"`).get().count, name);
    }
  } finally {
    source.close();
  }

  const postgres = buildApp({ databaseUrl });
  try {
    const path = '/rooms/' + room.room.code;
    const token = room.token;
    const state = await request(postgres, 'GET', path, { token });
    assert.equal(state.question.id, 'polity-1');
    assert.equal(typeof state.deadlineAt, 'number');
    const doubleSubmit = await Promise.all(['3', '2'].map(optionId => postgres.inject({
      method: 'POST',
      url: '/api/v1' + path + '/answers',
      headers: { authorization: 'Bearer ' + token },
      payload: { questionId: 'polity-1', optionId },
    })));
    assert.deepEqual(doubleSubmit.map(reply => reply.statusCode).sort(), [200, 409]);
    const firstScore = doubleSubmit.find(reply => reply.statusCode === 200).json().players[0].score;
    let next = await request(postgres, 'POST', path + '/advance', { token, body: { questionId: 'polity-1' } });
    for (const optionId of ['1', '4', '2']) {
      const questionId = next.question.id;
      await request(postgres, 'POST', path + '/answers', { token, body: { questionId, optionId } });
      next = await request(postgres, 'POST', path + '/advance', { token, body: { questionId } });
    }
    assert.deepEqual(next.result, { score: 3 + firstScore, maxScore: 4, answeredCount: 4 });
    const { entries } = await request(postgres, 'GET', '/leaderboard?subjectId=polity');
    assert.deepEqual(entries, [{
      rank: 1, playerId: profile.profile.id, name: 'Migration test', score: 3 + firstScore, quizzesCompleted: 1,
    }]);
  } finally {
    await postgres.close();
  }
});
