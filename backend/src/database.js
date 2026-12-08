import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

// Case matters in scientific notation. Reject only choices that are identical after trimming.
const eligibleBank = `status='approved'
  AND (origin <> 'imported' OR lower(context || ' ' || prompt) NOT LIKE '%fig. %')`;
const distinctChoices = options =>
  `NOT EXISTS (SELECT 1 FROM ${options} GROUP BY trim(value) HAVING COUNT(*) > 1)`;
const eligibleQuestionsQuery = choices => `SELECT q.* FROM questions q WHERE ${eligibleBank} AND ${choices}`;
const postgresChoices = 'quiz_distinct_options(options)';

// Columns added after the first release. `CREATE TABLE IF NOT EXISTS` leaves an existing table alone,
// so each is added by hand; both engines allow the same ALTER once the column is missing.
const columns = [['paper', 'TEXT'], ['paper_year', 'INTEGER']];
const paperIndex = 'CREATE INDEX IF NOT EXISTS questions_paper ON questions(paper, paper_year)';

// `init` creates the schema and, in the same transaction, lets `seed` fill in the content that must
// always exist. Every later `transaction` hands `work` one connection with `?` placeholders.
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
      jsonTextList: 'SELECT value FROM json_each(?)',
      get: async (sql, ...params) => prepare(sql).get(...params),
      all: async (sql, ...params) => prepare(sql).all(...params),
      run: async (sql, ...params) => prepare(sql).run(...params).changes,
    };
    const api = {
      get: (sql, ...params) => api.transaction('read', db => db.get(sql, ...params)),
      async init(seed) {
        db.exec('PRAGMA journal_mode = WAL;');
        db.exec(schema.replaceAll('BIGINT', 'INTEGER').replaceAll('\n);', '\n) STRICT;'));
        const present = new Set(db.prepare('PRAGMA table_info(questions)').all().map(column => column.name));
        for (const [name, type] of columns) {
          if (!present.has(name)) db.exec(`ALTER TABLE questions ADD COLUMN ${name} ${type}`);
        }
        db.exec(paperIndex);
        db.exec('CREATE VIEW IF NOT EXISTS eligible_questions AS ' + eligibleQuestionsQuery(distinctChoices('json_each(q.options)')));
        if (seed) await api.transaction('write', seed);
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
    return api;
  }

  const pool = new pg.Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    max: 10,
  });
  pool.on('error', onError);

  // PostgreSQL numbers its placeholders, so the same SQL text serves both engines.
  function queriesFor(client) {
    function query(sql, params) {
      let index = 0;
      return client.query(sql.replace(/\?/g, () => '$' + ++index), params);
    }
    return rowLock => ({
      rowLock,
      jsonTextList: 'SELECT json_array_elements_text(CAST(? AS JSON))',
      get: async (sql, ...params) => (await query(sql, params)).rows[0],
      all: async (sql, ...params) => (await query(sql, params)).rows,
      run: async (sql, ...params) => (await query(sql, params)).rowCount,
    });
  }

  return {
    get: queriesFor(pool)('').get,
    async init(seed) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(63210174)');
        await client.query(schema);
        for (const [name, type] of columns) {
          await client.query(`ALTER TABLE questions ADD COLUMN IF NOT EXISTS ${name} ${type}`);
        }
        await client.query(paperIndex);
        // PostgreSQL can enforce option eligibility in the partial index rather than
        // expanding the JSON choices of every approved question on every catalog read.
        await client.query(`CREATE OR REPLACE FUNCTION quiz_distinct_options(option_text TEXT)
          RETURNS BOOLEAN LANGUAGE SQL IMMUTABLE STRICT PARALLEL SAFE AS $body$
          SELECT ${distinctChoices('json_array_elements_text(CAST(option_text AS json)) AS choices(value)')}
          $body$`);
        await client.query(`CREATE INDEX IF NOT EXISTS questions_eligible_catalog
          ON questions(subject_id, id) INCLUDE (topic_id, source_id, chapter_id, origin)
          WHERE ${eligibleBank} AND ${postgresChoices}`);
        await client.query('CREATE OR REPLACE VIEW eligible_questions AS ' + eligibleQuestionsQuery(postgresChoices));
        if (seed) await seed(queriesFor(client)(''));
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
      try {
        await client.query(mode === 'write' ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const result = await work(queriesFor(client)(mode === 'write' ? ' FOR UPDATE' : ''));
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
