CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  discord_id TEXT UNIQUE NOT NULL,
  discord_username TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS streamers (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT NOT NULL DEFAULT '',
  slug TEXT UNIQUE NOT NULL,
  map_title TEXT NOT NULL,
  privacy_mode INTEGER NOT NULL DEFAULT 0,
  require_approval INTEGER NOT NULL DEFAULT 1,
  submissions_open INTEGER NOT NULL DEFAULT 1,
  physical_map_enabled INTEGER NOT NULL DEFAULT 0,
  max_precision TEXT NOT NULL DEFAULT 'city',
  milestone_delay_seconds INTEGER NOT NULL DEFAULT 30,
  bot_api_key_hash TEXT,
  bot_api_key_prefix TEXT,
  theme_json TEXT NOT NULL,
  custom_domain TEXT UNIQUE,
  cf_hostname_id TEXT,
  custom_domain_status TEXT NOT NULL DEFAULT 'none',
  custom_domain_txt_name TEXT,
  custom_domain_txt_value TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS moderators (
  streamer_id TEXT NOT NULL,
  discord_username TEXT NOT NULL,
  user_id TEXT,
  added_at TEXT NOT NULL,
  PRIMARY KEY (streamer_id, discord_username),
  FOREIGN KEY (streamer_id) REFERENCES streamers(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS mod_invites (
  token_hash TEXT PRIMARY KEY,
  streamer_id TEXT NOT NULL,
  created_by TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  used_by_user_id TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (streamer_id) REFERENCES streamers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  code_verifier TEXT,
  return_to TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS places (
  place_key TEXT PRIMARY KEY,
  precision TEXT NOT NULL DEFAULT 'city',
  city TEXT NOT NULL,
  county TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  state_code TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT '',
  display_label TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  streamer_id TEXT NOT NULL,
  place_key TEXT NOT NULL,
  viewer_name TEXT NOT NULL DEFAULT '',
  platform TEXT NOT NULL DEFAULT 'twitch',
  visibility TEXT NOT NULL DEFAULT 'anonymous',
  viewer_token_hash TEXT,
  auto_checkin INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  ip_hash TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT,
  reviewed_by TEXT,
  FOREIGN KEY (streamer_id) REFERENCES streamers(id) ON DELETE CASCADE,
  FOREIGN KEY (place_key) REFERENCES places(place_key)
);

CREATE TABLE IF NOT EXISTS viewer_handles (
  submission_id TEXT NOT NULL,
  streamer_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  handle TEXT NOT NULL,
  handle_lower TEXT NOT NULL,
  PRIMARY KEY (submission_id, platform, handle_lower),
  UNIQUE (streamer_id, platform, handle_lower),
  FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE,
  FOREIGN KEY (streamer_id) REFERENCES streamers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS stream_sessions (
  id TEXT PRIMARY KEY,
  streamer_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'live',
  started_at TEXT NOT NULL,
  ended_at TEXT,
  FOREIGN KEY (streamer_id) REFERENCES streamers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS stream_checkins (
  session_id TEXT NOT NULL,
  submission_id TEXT NOT NULL,
  streamer_id TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'web',
  platform TEXT NOT NULL DEFAULT 'other',
  checked_in_at TEXT NOT NULL,
  PRIMARY KEY (session_id, submission_id),
  FOREIGN KEY (session_id) REFERENCES stream_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (submission_id) REFERENCES submissions(id) ON DELETE CASCADE,
  FOREIGN KEY (streamer_id) REFERENCES streamers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS milestone_events (
  id TEXT PRIMARY KEY,
  streamer_id TEXT NOT NULL,
  session_id TEXT,
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  visible_after TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (streamer_id) REFERENCES streamers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS physical_pins (
  streamer_id TEXT NOT NULL,
  place_key TEXT NOT NULL,
  pinned_count INTEGER NOT NULL DEFAULT 0,
  pin_note TEXT NOT NULL DEFAULT '',
  pinned_at TEXT,
  PRIMARY KEY (streamer_id, place_key),
  FOREIGN KEY (streamer_id) REFERENCES streamers(id) ON DELETE CASCADE,
  FOREIGN KEY (place_key) REFERENCES places(place_key)
);

CREATE INDEX IF NOT EXISTS idx_moderators_lookup
  ON moderators(discord_username);

CREATE INDEX IF NOT EXISTS idx_moderators_user
  ON moderators(user_id);

CREATE INDEX IF NOT EXISTS idx_mod_invites_streamer
  ON mod_invites(streamer_id, expires_at);

CREATE INDEX IF NOT EXISTS idx_submissions_viewer_token
  ON submissions(streamer_id, viewer_token_hash);

CREATE INDEX IF NOT EXISTS idx_viewer_handles_lookup
  ON viewer_handles(streamer_id, platform, handle_lower);

CREATE INDEX IF NOT EXISTS idx_stream_sessions_streamer
  ON stream_sessions(streamer_id, status, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_stream_checkins_streamer
  ON stream_checkins(streamer_id, session_id);

CREATE INDEX IF NOT EXISTS idx_milestone_events_visible
  ON milestone_events(streamer_id, visible_after DESC);
