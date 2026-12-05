import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

export function createDatabase({ filename, databaseUrl, onError }) {
  if (!databaseUrl) {
    const db = new DatabaseSync(filename, { timeout: 5000 });
    const statements = new Map();
    let tail = Promise.resolve();

    function prepare(sql) {
      if (!statements.has(sql)) statements.set(sql, db.prepare(sql));
      return statements.get(sql);
    }

    const queries = {
      rowLock: '',
      get: async (sql, ...params) => prepare(sql).get(...params),
      all: async (sql, ...params) => prepare(sql).all(...params),
      run: async (sql, ...params) => prepare(sql).run(...params).changes,
    };
    return {
      init() {
        db.exec('PRAGMA journal_mode = WAL;');
        db.exec(schema.replace('deadline_at BIGINT', 'deadline_at INTEGER').replaceAll('\n);', '\n) STRICT;'));
      },
      transaction(mode, work) {
        const result = tail.then(async () => {
          db.exec(mode === 'write' ? 'BEGIN IMMEDIATE' : 'BEGIN');
          try {
            const value = await work(queries);
            db.exec('COMMIT');
            return value;
          } catch (error) {
            db.exec('ROLLBACK');
            throw error;
          }
        });
        tail = result.catch(() => {});
        return result;
      },
      async close() {
        await tail;
        db.close();
      },
    };
  }

  const pool = new pg.Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    max: 10,
  });
  pool.on('error', onError);

  return {
    async init() {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(63210174)');
        await client.query(schema);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
    async transaction(mode, work) {
      const client = await pool.connect();
      function query(sql, params) {
        let index = 0;
        return client.query(sql.replace(/\?/g, () => '$' + ++index), params);
      }
      try {
        await client.query(mode === 'write' ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const result = await work({
          rowLock: mode === 'write' ? ' FOR UPDATE' : '',
          get: async (sql, ...params) => (await query(sql, params)).rows[0],
          all: async (sql, ...params) => (await query(sql, params)).rows,
          run: async (sql, ...params) => (await query(sql, params)).rowCount,
        });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}
