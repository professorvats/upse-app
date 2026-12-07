import { DatabaseSync } from 'node:sqlite';
import { createDatabase } from './database.js';

const tables = [
  ['rooms', ['code', 'mode', 'quiz', 'status', 'round_index', 'deadline_at']],
  ['players', ['id', 'code', 'name', 'is_host', 'token_hash']],
  ['answers', ['player_id', 'round_index', 'option_id', 'points']],
  ['profiles', ['id', 'name', 'token_hash']],
  ['room_profiles', ['player_id', 'code', 'profile_id']],
  ['quiz_bests', ['profile_id', 'quiz_id', 'points']],
];

const multiplayerTables = [
  ['player_session_tokens', ['token_hash', 'player_id']],
  ['google_accounts', ['subject', 'profile_id']],
  ['account_sessions', ['token_hash', 'profile_id', 'expires_at']],
  ['subscriptions', ['profile_id', 'provider_id', 'plan']],
  ['challenges', ['code','quiz_id','subject_id','visibility','created_at','closes_at','demos']],
  ['practice_invites', ['code', 'demo_id', 'joins_at', 'starts_at']],
  ['attempts', ['player_id','round_index','deadline_at','finished_at','total_ms']],
  ['multiplayer_settings', ['code', 'demos', 'public_until', 'revealed_round']],
  ['global_presence', ['profile_id', 'expires_at']],
  ['room_invites', ['profile_id', 'code', 'expires_at']],
];

const filename = process.argv[2];
const databaseUrl = process.env.DATABASE_URL?.trim();
if (!filename || !databaseUrl) {
  console.error('Usage: set DATABASE_URL and run node src/migrate-sqlite.js /path/to/quiz.sqlite');
  process.exit(1);
}

const source = new DatabaseSync(filename, { readOnly: true, timeout: 5000 });
const destination = createDatabase({
  databaseUrl,
  onError: error => console.error('PostgreSQL connection closed:', error.code),
});

try {
  if (source.prepare('PRAGMA quick_check').get().quick_check !== 'ok') {
    throw new Error('SQLite integrity check failed.');
  }
  await destination.init();
  source.exec('BEGIN');
  for (const entry of multiplayerTables) {
    if (source.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(entry[0])) tables.push(entry);
  }
  const contentTables = ['subjects', 'topics', 'sources', 'chapters', 'questions', 'quizzes', 'quiz_questions', 'pipeline_runs'];
  for (const table of contentTables) {
    const columns = source.prepare('SELECT name FROM pragma_table_info(?)').all(table);
    if (columns.length) tables.push([table, columns.map(column => column.name)]);
  }
  const counts = await destination.transaction('write', async db => {
    const names = tables.map(([table]) => table).join(', ');
    await db.run('LOCK TABLE ' + names + ' IN ACCESS EXCLUSIVE MODE');

    for (const [table] of tables) {
      const { count } = await db.get('SELECT COUNT(*) AS count FROM ' + table);
      if (Number(count) > 0) throw new Error('The PostgreSQL destination must be empty.');
    }

    const imported = {};
    for (const [table, columns] of tables) {
      if (columns.some(column => !/^[a-z_]+$/.test(column))) throw new Error('Unexpected column name in ' + table);
      const selfReference = { topics: 'parent_id', questions: 'near_duplicate_of' }[table];
      const columnList = columns.join(', ');
      const rows = source.prepare(`SELECT ${columnList} FROM ${table}`).all();
      const slot = '(' + columns.map(() => '?').join(', ') + ')';

      for (let offset = 0; offset < rows.length; offset += 250) {
        const batch = rows.slice(offset, offset + 250);
        const placeholders = batch.map(() => slot).join(', ');
        const values = batch.flatMap(row => columns.map(column => column === selfReference ? null : row[column]));
        await db.run(`INSERT INTO ${table} (${columnList}) VALUES ${placeholders}`, ...values);
      }

      const { count } = await db.get('SELECT COUNT(*) AS count FROM ' + table);
      if (selfReference) {
        for (const row of rows.filter(row => row[selfReference] != null)) {
          await db.run(`UPDATE ${table} SET ${selfReference}=? WHERE id=?`, row[selfReference], row.id);
        }
      }
      if (Number(count) !== rows.length) throw new Error(`Row count did not match for ${table}.`);
      imported[table] = rows.length;
    }
    return imported;
  });
  console.log(JSON.stringify(counts));
} catch (error) {
  console.error('SQLite import failed:', error.message);
  process.exitCode = 1;
} finally {
  source.close();
  await destination.close();
}
