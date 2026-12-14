CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  avatar_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_identities (
  provider TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  handle TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT NOT NULL DEFAULT '',
  linked_at TEXT NOT NULL,
  PRIMARY KEY (provider, provider_user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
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
  provider TEXT NOT NULL DEFAULT 'twitch',
  handle TEXT NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY (streamer_id, provider, handle),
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
  provider TEXT NOT NULL,
  action TEXT NOT NULL DEFAULT 'login',
  link_user_id TEXT,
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
  status TEXT NOT NULL DEFAULT 'pending',
  ip_hash TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  reviewed_by TEXT,
  FOREIGN KEY (streamer_id) REFERENCES streamers(id) ON DELETE CASCADE,
  FOREIGN KEY (place_key) REFERENCES places(place_key)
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

CREATE INDEX IF NOT EXISTS idx_user_identities_user
  ON user_identities(user_id);

CREATE INDEX IF NOT EXISTS idx_user_identities_lookup
  ON user_identities(provider, handle);

CREATE INDEX IF NOT EXISTS idx_submissions_streamer_status
  ON submissions(streamer_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_submissions_rate
  ON submissions(streamer_id, ip_hash, created_at);

CREATE INDEX IF NOT EXISTS idx_streamers_custom_domain
  ON streamers(custom_domain);

CREATE INDEX IF NOT EXISTS idx_places_codes
  ON places(country_code, state_code);

CREATE INDEX IF NOT EXISTS idx_places_precision
  ON places(precision);

CREATE INDEX IF NOT EXISTS idx_moderators_lookup
  ON moderators(provider, handle);
