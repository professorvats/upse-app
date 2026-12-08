CREATE TABLE IF NOT EXISTS rooms (
  code TEXT PRIMARY KEY,
  mode TEXT NOT NULL CHECK (mode IN ('solo', 'multiplayer')),
  quiz TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'lobby',
  round_index INTEGER NOT NULL DEFAULT 0,
  deadline_at BIGINT
);
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL REFERENCES rooms(code),
  name TEXT NOT NULL,
  is_host INTEGER NOT NULL,
  token_hash TEXT NOT NULL UNIQUE
);
CREATE INDEX IF NOT EXISTS players_room ON players(code);
CREATE INDEX IF NOT EXISTS players_host_room ON players(code) WHERE is_host=1;
CREATE TABLE IF NOT EXISTS player_session_tokens (
  token_hash TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id)
);
CREATE TABLE IF NOT EXISTS answers (
  player_id TEXT NOT NULL REFERENCES players(id),
  round_index INTEGER NOT NULL,
  option_id TEXT NOT NULL,
  points INTEGER NOT NULL CHECK (points IN (0, 1)),
  PRIMARY KEY (player_id, round_index)
);
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS room_profiles (
  player_id TEXT PRIMARY KEY REFERENCES players(id),
  code TEXT NOT NULL REFERENCES rooms(code),
  profile_id TEXT NOT NULL REFERENCES profiles(id),
  UNIQUE (code, profile_id)
);
CREATE INDEX IF NOT EXISTS room_profiles_by_profile ON room_profiles(profile_id, player_id);
CREATE TABLE IF NOT EXISTS quiz_bests (
  profile_id TEXT NOT NULL REFERENCES profiles(id),
  quiz_id TEXT NOT NULL,
  points INTEGER NOT NULL CHECK (points >= 0),
  PRIMARY KEY (quiz_id, profile_id)
);
CREATE TABLE IF NOT EXISTS multiplayer_settings (
  code TEXT PRIMARY KEY REFERENCES rooms(code),
  demos INTEGER NOT NULL DEFAULT 0,
  public_until BIGINT NOT NULL DEFAULT 0,
  revealed_round INTEGER NOT NULL DEFAULT -1
);
CREATE INDEX IF NOT EXISTS public_room_expiry ON multiplayer_settings(public_until);
CREATE TABLE IF NOT EXISTS global_presence (
  profile_id TEXT PRIMARY KEY REFERENCES profiles(id),
  expires_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS room_invites (
  profile_id TEXT NOT NULL REFERENCES profiles(id),
  code TEXT NOT NULL REFERENCES rooms(code),
  expires_at BIGINT NOT NULL,
  PRIMARY KEY (profile_id, code)
);
CREATE INDEX IF NOT EXISTS room_invites_by_room ON room_invites(code, expires_at);
CREATE TABLE IF NOT EXISTS challenges (
  code TEXT PRIMARY KEY REFERENCES rooms(code),
  quiz_id TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  visibility TEXT NOT NULL CHECK (visibility IN ('private', 'public')),
  created_at BIGINT NOT NULL,
  closes_at BIGINT NOT NULL,
  demos INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS discover_challenges ON challenges(visibility, closes_at);
CREATE INDEX IF NOT EXISTS challenges_expiry ON challenges(closes_at);
CREATE TABLE IF NOT EXISTS attempts (
  player_id TEXT PRIMARY KEY REFERENCES players(id),
  round_index INTEGER NOT NULL DEFAULT 0,
  deadline_at BIGINT,
  finished_at BIGINT,
  total_ms INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS attempts_finished ON attempts(finished_at) WHERE finished_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS practice_invites (
  code TEXT NOT NULL REFERENCES challenges(code),
  demo_id TEXT NOT NULL,
  joins_at BIGINT NOT NULL,
  starts_at BIGINT,
  PRIMARY KEY (code, demo_id)
);
CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS topics (
  id TEXT PRIMARY KEY,
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  parent_id TEXT REFERENCES topics(id),
  title TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS topics_subject ON topics(subject_id);
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('textbook', 'exemplar', 'pyq', 'dataset', 'platform', 'other')),
  title TEXT NOT NULL,
  publisher TEXT NOT NULL,
  code TEXT,
  class_level INTEGER,
  year INTEGER,
  subject_id TEXT REFERENCES subjects(id),
  language TEXT NOT NULL DEFAULT 'en',
  priority INTEGER NOT NULL DEFAULT 100,
  url TEXT,
  license TEXT NOT NULL,
  license_url TEXT,
  reuse TEXT NOT NULL CHECK (reuse IN ('generate', 'reuse', 'reference')),
  notes TEXT,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  number INTEGER NOT NULL,
  title TEXT NOT NULL,
  topic_id TEXT REFERENCES topics(id),
  url TEXT,
  pages INTEGER,
  word_count INTEGER,
  status TEXT NOT NULL DEFAULT 'identified' CHECK (status IN ('identified', 'fetched', 'extracted', 'failed')),
  error TEXT,
  updated_at BIGINT NOT NULL,
  UNIQUE (source_id, number)
);
CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  wording_hash TEXT NOT NULL UNIQUE,
  answer_hash TEXT NOT NULL UNIQUE,
  context TEXT NOT NULL,
  prompt TEXT NOT NULL,
  options TEXT NOT NULL,
  answer INTEGER NOT NULL,
  explanation TEXT NOT NULL,
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  topic_id TEXT REFERENCES topics(id),
  difficulty TEXT CHECK (difficulty IN ('easy', 'medium', 'hard')),
  tags TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  source_id TEXT NOT NULL REFERENCES sources(id),
  chapter_id TEXT REFERENCES chapters(id),
  paper TEXT,
  paper_year INTEGER,
  origin TEXT NOT NULL CHECK (origin IN ('curated', 'generated', 'imported')),
  origin_key TEXT NOT NULL,
  locator TEXT,
  excerpt TEXT,
  near_duplicate_of TEXT REFERENCES questions(id),
  verification TEXT,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'rejected')),
  review_note TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  UNIQUE (source_id, origin_key)
);
CREATE INDEX IF NOT EXISTS questions_topic_status ON questions(topic_id, status);
CREATE INDEX IF NOT EXISTS questions_source ON questions(source_id, chapter_id);
CREATE INDEX IF NOT EXISTS questions_approved_id ON questions(id) WHERE status = 'approved';
CREATE INDEX IF NOT EXISTS questions_approved_subject ON questions(subject_id, id) WHERE status = 'approved';
CREATE INDEX IF NOT EXISTS questions_approved_chapter ON questions(chapter_id) WHERE status = 'approved' AND chapter_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS quizzes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subject_id TEXT NOT NULL REFERENCES subjects(id),
  topic_id TEXT REFERENCES topics(id),
  origin TEXT NOT NULL DEFAULT 'built' CHECK (origin IN ('starter', 'built', 'manual')),
  sort_order INTEGER NOT NULL DEFAULT 1000,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS quiz_questions (
  quiz_id TEXT NOT NULL REFERENCES quizzes(id),
  question_id TEXT NOT NULL REFERENCES questions(id),
  position INTEGER NOT NULL,
  PRIMARY KEY (quiz_id, position)
);
CREATE UNIQUE INDEX IF NOT EXISTS quiz_questions_unique_question ON quiz_questions(quiz_id, question_id);
CREATE INDEX IF NOT EXISTS quiz_questions_question ON quiz_questions(question_id);
CREATE TABLE IF NOT EXISTS pipeline_runs (
  id TEXT PRIMARY KEY,
  stage TEXT NOT NULL,
  label TEXT NOT NULL,
  model TEXT,
  stats TEXT NOT NULL,
  started_at BIGINT NOT NULL,
  finished_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS google_accounts (
  subject TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL UNIQUE REFERENCES profiles(id)
);
CREATE TABLE IF NOT EXISTS account_sessions (
  token_hash TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id),
  expires_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS subscriptions (
  profile_id TEXT PRIMARY KEY REFERENCES profiles(id),
  provider_id TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL
);
