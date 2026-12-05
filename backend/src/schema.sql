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
CREATE TABLE IF NOT EXISTS attempts (
  player_id TEXT PRIMARY KEY REFERENCES players(id),
  round_index INTEGER NOT NULL DEFAULT 0,
  deadline_at BIGINT,
  finished_at BIGINT,
  total_ms INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS practice_invites (
  code TEXT NOT NULL REFERENCES challenges(code),
  demo_id TEXT NOT NULL,
  joins_at BIGINT NOT NULL,
  starts_at BIGINT,
  PRIMARY KEY (code, demo_id)
);
