import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { NodeSqliteAdapter } from '../src/server/db-node.js';
import { upsertPlace } from '../src/server/geocode.js';
import { FALLBACK_CITIES } from '../src/shared/geoCodes.js';
import { MAP_PRESETS } from '../src/shared/themes.js';

const dbPath = resolve(process.cwd(), process.env.CHATMAP_DB_PATH || './data/dev.db');
mkdirSync(dirname(dbPath), { recursive: true });
const db = NodeSqliteAdapter.openWithDefaultMigration(dbPath);

const now = new Date().toISOString();

async function seed() {
  for (const p of FALLBACK_CITIES) {
    await upsertPlace(db, p);
  }

  // Primary demo user & streamer: cozy_stream (with Twitch + YouTube linked)
  const cozyUserId = 'seed-user-cozy';
  const cozyStreamerId = 'seed-streamer-cozy';
  await db.run(
    `INSERT INTO users (id, display_name, avatar_url, created_at, updated_at)
     VALUES (?, 'CozyStreamer', '', ?, ?)
     ON CONFLICT(id) DO UPDATE SET display_name = excluded.display_name, updated_at = excluded.updated_at`,
    [cozyUserId, now, now],
  );
  await db.run(
    `INSERT INTO user_identities (provider, provider_user_id, user_id, handle, display_name, avatar_url, linked_at)
     VALUES ('twitch', 'dev-twitch-cozy_stream', ?, 'cozy_stream', 'CozyStreamer', '', ?)
     ON CONFLICT(provider, provider_user_id) DO UPDATE SET handle = excluded.handle, user_id = excluded.user_id`,
    [cozyUserId, now],
  );
  await db.run(
    `INSERT INTO user_identities (provider, provider_user_id, user_id, handle, display_name, avatar_url, linked_at)
     VALUES ('youtube', 'dev-youtube-cozy_stream_yt', ?, 'cozy_stream_yt', 'CozyStreamer YT', '', ?)
     ON CONFLICT(provider, provider_user_id) DO UPDATE SET handle = excluded.handle, user_id = excluded.user_id`,
    [cozyUserId, now],
  );
  await db.run(
    `INSERT INTO streamers (
      id, owner_user_id, display_name, avatar_url, slug, map_title,
      privacy_mode, require_approval, submissions_open, physical_map_enabled, max_precision, theme_json,
      custom_domain, cf_hostname_id, custom_domain_status, created_at, updated_at
    ) VALUES (?, ?, ?, '', ?, ?, 0, 1, 1, 1, 'city', ?, ?, NULL, 'manual', ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      map_title = excluded.map_title,
      physical_map_enabled = excluded.physical_map_enabled,
      max_precision = excluded.max_precision,
      custom_domain = excluded.custom_domain,
      updated_at = excluded.updated_at`,
    [
      cozyStreamerId,
      cozyUserId,
      'CozyStreamer',
      'cozy_stream',
      "CozyStreamer's World Map",
      JSON.stringify(MAP_PRESETS.corkboard.theme),
      'cozy.localhost',
      now,
      now,
    ],
  );

  // Moderator for cozy_stream (Twitch)
  await db.run(
    `INSERT INTO moderators (streamer_id, provider, handle, added_at)
     VALUES (?, 'twitch', ?, ?)
     ON CONFLICT(streamer_id, provider, handle) DO NOTHING`,
    [cozyStreamerId, 'cozy_mod', now],
  );

  // Second streamer to prove multi-tenant isolation
  const otherUserId = 'seed-user-other';
  const otherStreamerId = 'seed-streamer-other';
  await db.run(
    `INSERT INTO users (id, display_name, avatar_url, created_at, updated_at)
     VALUES (?, 'ArcadeStreamer', '', ?, ?)
     ON CONFLICT(id) DO UPDATE SET display_name = excluded.display_name, updated_at = excluded.updated_at`,
    [otherUserId, now, now],
  );
  await db.run(
    `INSERT INTO user_identities (provider, provider_user_id, user_id, handle, display_name, avatar_url, linked_at)
     VALUES ('twitch', 'dev-twitch-other_streamer', ?, 'other_streamer', 'ArcadeStreamer', '', ?)
     ON CONFLICT(provider, provider_user_id) DO UPDATE SET handle = excluded.handle, user_id = excluded.user_id`,
    [otherUserId, now],
  );
  await db.run(
    `INSERT INTO streamers (
      id, owner_user_id, display_name, avatar_url, slug, map_title,
      privacy_mode, require_approval, submissions_open, physical_map_enabled, max_precision, theme_json,
      custom_domain, cf_hostname_id, custom_domain_status, created_at, updated_at
    ) VALUES (?, ?, ?, '', ?, ?, 1, 1, 1, 0, 'state', ?, NULL, NULL, 'none', ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      map_title = excluded.map_title,
      max_precision = excluded.max_precision,
      updated_at = excluded.updated_at`,
    [
      otherStreamerId,
      otherUserId,
      'ArcadeStreamer',
      'other_streamer',
      'Arcade Night Viewer Map',
      JSON.stringify(MAP_PRESETS.twitch_midnight.theme),
      now,
      now,
    ],
  );

  // Reset seed submissions & sessions for clean re-runs
  await db.run(`DELETE FROM stream_sessions WHERE streamer_id IN (?, ?)`, [
    cozyStreamerId,
    otherStreamerId,
  ]);
  await db.run(`DELETE FROM submissions WHERE streamer_id IN (?, ?)`, [
    cozyStreamerId,
    otherStreamerId,
  ]);
  await db.run(`DELETE FROM physical_pins WHERE streamer_id IN (?, ?)`, [
    cozyStreamerId,
    otherStreamerId,
  ]);

  const findCityKey = (cityName: string): string => {
    const found = FALLBACK_CITIES.find(
      (c) => c.city.toLowerCase() === cityName.toLowerCase(),
    );
    if (!found) throw new Error(`Missing fallback city: ${cityName}`);
    return found.placeKey;
  };

  const approvedSample: Array<[string, string, string]> = [
    [findCityKey('Seattle'), 'pixel_otter', 'twitch'],
    [findCityKey('Seattle'), 'raincity_kai', 'twitch'],
    [findCityKey('Seattle'), 'mossy_tea', 'youtube'],
    [findCityKey('Seattle'), 'espresso_dan', 'twitch'],
    [findCityKey('Seattle'), 'fern_witch', 'tiktok'],
    [findCityKey('Austin'), 'bbq_wizard', 'twitch'],
    [findCityKey('Austin'), 'taco_tuesday', 'youtube'],
    [findCityKey('New York'), 'bagel_lord', 'twitch'],
    [findCityKey('New York'), 'subway_fox', 'twitch'],
    [findCityKey('New York'), 'soho_sketch', 'tiktok'],
    [findCityKey('New York'), 'hudson_j', 'youtube'],
    [findCityKey('New York'), 'brooklyn_b', 'twitch'],
    [findCityKey('New York'), 'astoria_m', 'twitch'],
    [findCityKey('New York'), 'queens_k', 'twitch'],
    [findCityKey('New York'), 'harlem_d', 'youtube'],
    [findCityKey('New York'), 'midtown_r', 'twitch'],
    [findCityKey('New York'), 'chelsea_v', 'twitch'],
    [findCityKey('Los Angeles'), 'sunshine_moth', 'tiktok'],
    [findCityKey('London'), 'tea_kettle', 'twitch'],
    [findCityKey('London'), 'thames_owl', 'youtube'],
    [findCityKey('Tokyo'), 'shibuya_neon', 'twitch'],
    [findCityKey('Sydney'), 'koala_craft', 'youtube'],
  ];

  let idx = 1;
  const seededApprovedIds: Array<{ id: string; platform: string }> = [];
  for (const [placeKey, viewerName, platform] of approvedSample) {
    const subId = `seed-sub-${idx++}`;
    const visibility = idx % 3 === 0 ? 'anonymous' : idx % 3 === 1 ? 'private' : 'public';
    const storedName = visibility === 'anonymous' ? '' : viewerName;
    await db.run(
      `INSERT INTO submissions (
        id, streamer_id, place_key, viewer_name, platform, visibility, auto_checkin, status, ip_hash,
        created_at, updated_at, reviewed_at, reviewed_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', 'seed', ?, ?, ?, 'twitch:cozy_stream')`,
      [
        subId,
        cozyStreamerId,
        placeKey,
        storedName,
        platform,
        visibility,
        visibility !== 'anonymous' ? 1 : 0,
        now,
        now,
        now,
      ],
    );
    if (visibility !== 'anonymous' && platform !== 'other') {
      await db.run(
        `INSERT INTO viewer_handles (submission_id, streamer_id, platform, handle, handle_lower)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT DO NOTHING`,
        [subId, cozyStreamerId, platform, viewerName, viewerName.toLowerCase()],
      );
    }
    seededApprovedIds.push({ id: subId, platform });
  }

  const pendingSample: Array<[string, string, string]> = [
    [findCityKey('Denver'), 'milehigh_pine', 'twitch'],
    [findCityKey('Toronto'), 'maple_latte', 'youtube'],
    [findCityKey('Berlin'), 'synth_kat', 'twitch'],
    [findCityKey('Sao Paulo'), 'samba_byte', 'tiktok'],
  ];
  for (const [placeKey, viewerName, platform] of pendingSample) {
    await db.run(
      `INSERT INTO submissions (
        id, streamer_id, place_key, viewer_name, platform, visibility, status, ip_hash, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'public', 'pending', 'seed', ?, ?)`,
      [`seed-sub-${idx++}`, cozyStreamerId, placeKey, viewerName, platform, now, now],
    );
  }

  // Seed one archived broadcast session + one live stream check-in session for cozy_stream
  const pastSessionId = 'seed-session-past';
  const liveSessionId = 'seed-session-live';
  const pastStart = new Date(Date.now() - 2 * 86400_000).toISOString();
  const pastEnd = new Date(Date.now() - 2 * 86400_000 + 3 * 3600_000).toISOString();
  await db.run(
    `INSERT INTO stream_sessions (id, streamer_id, title, status, started_at, ended_at)
     VALUES (?, ?, 'Sunday Chill Stream', 'ended', ?, ?)`,
    [pastSessionId, cozyStreamerId, pastStart, pastEnd],
  );
  await db.run(
    `INSERT INTO stream_sessions (id, streamer_id, title, status, started_at, ended_at)
     VALUES (?, ?, 'Today Live Check-In', 'live', ?, NULL)`,
    [liveSessionId, cozyStreamerId, now],
  );
  for (let i = 0; i < seededApprovedIds.length; i++) {
    const entry = seededApprovedIds[i]!;
    if (i < 10) {
      await db.run(
        `INSERT INTO stream_checkins (session_id, submission_id, streamer_id, source, platform, checked_in_at)
         VALUES (?, ?, ?, 'command', ?, ?)`,
        [pastSessionId, entry.id, cozyStreamerId, entry.platform, pastStart],
      );
    }
    if (i % 2 === 0) {
      await db.run(
        `INSERT INTO stream_checkins (session_id, submission_id, streamer_id, source, platform, checked_in_at)
         VALUES (?, ?, ?, 'command', ?, ?)`,
        [liveSessionId, entry.id, cozyStreamerId, entry.platform, now],
      );
    }
  }

  // Physical pins demonstrating synced, count_changed, color_changed, and unpinned states
  await db.run(
    `INSERT INTO physical_pins (streamer_id, place_key, pinned_count, pin_note, pinned_at) VALUES
      (?, ?, 2, 'Green pin placed on stream', ?),
      (?, ?, 3, 'Needs upgrade from Green to Gold pin (3 -> 5)', ?),
      (?, ?, 10, 'Red 10+ hub pin placed', ?),
      (?, ?, 1, 'Needs update 1 -> 2 (Blue -> Green)', ?)`,
    [
      cozyStreamerId, findCityKey('Austin'), now,
      cozyStreamerId, findCityKey('Seattle'), now,
      cozyStreamerId, findCityKey('New York'), now,
      cozyStreamerId, findCityKey('London'), now,
    ],
  );

  // Sample pin for second streamer
  await db.run(
    `INSERT INTO submissions (
      id, streamer_id, place_key, viewer_name, platform, visibility, status, ip_hash,
      created_at, updated_at, reviewed_at, reviewed_by
    ) VALUES ('seed-other-1', ?, ?, 'windy_arcade', 'twitch', 'public', 'approved', 'seed', ?, ?, ?, 'twitch:other_streamer')`,
    [otherStreamerId, findCityKey('Chicago'), now, now, now],
  );

  console.log('Seeded database:', dbPath);
  console.log('  Primary map:       http://localhost:5173/m/cozy_stream');
  console.log('  Custom domain:     http://cozy.localhost:5173/');
  console.log('  OBS overlay:       http://localhost:5173/m/cozy_stream/overlay');
  console.log('  Dashboard:         http://localhost:5173/m/cozy_stream/admin');
  console.log('  Second streamer:   http://localhost:5173/m/other_streamer');
}

seed()
  .then(() => db.close())
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
