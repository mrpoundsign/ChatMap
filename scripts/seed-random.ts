import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { NodeSqliteAdapter } from '../src/server/db-node.js';
import { upsertPlace } from '../src/server/geocode.js';
import { FALLBACK_CITIES } from '../src/shared/geoCodes.js';
import { DEFAULT_THEME } from '../src/shared/themes.js';

const targetSlug = (process.argv[2] || 'teststreamer').toLowerCase();
const approvedTarget = Math.max(10, Math.min(500, Number(process.argv[3]) || 120));

const dbPath = resolve(process.cwd(), process.env.CHATMAP_DB_PATH || './data/dev.db');
mkdirSync(dirname(dbPath), { recursive: true });
const db = NodeSqliteAdapter.openWithDefaultMigration(dbPath);

const ADJECTIVES = [
  'cozy', 'pixel', 'mossy', 'sunny', 'neon', 'retro', 'sleepy', 'lucky',
  'lunar', 'crispy', 'velvet', 'spark', 'frosty', 'maple', 'amber', 'chill',
  'turbo', 'starry', 'berry', 'minty', 'pebble', 'shadow', 'breezy', 'otter',
];
const NOUNS = [
  'fox', 'owl', 'frog', 'panda', 'moth', 'wizard', 'cat', 'toast', 'fern',
  'kettle', 'finch', 'duck', 'badger', 'koala', 'crab', 'gecko', 'boba',
  'comet', 'pine', 'wren', 'lynx', 'acorn', 'cloud', 'mocha',
];
const PLATFORMS = ['twitch', 'twitch', 'twitch', 'youtube', 'youtube', 'tiktok', 'kick', 'other'] as const;

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function randomHandle(idx: number): string {
  if (Math.random() < 0.08) return ''; // ~8% anonymous viewers
  return `${pick(ADJECTIVES)}_${pick(NOUNS)}${Math.random() < 0.45 ? Math.floor(Math.random() * 99) : ''}_${idx}`;
}

async function main() {
  for (const city of FALLBACK_CITIES) {
    await upsertPlace(db, city);
  }

  const now = new Date().toISOString();
  let streamer = await db.first<{ id: string; slug: string }>(
    `SELECT id, slug FROM streamers WHERE slug = ?`,
    [targetSlug],
  );

  if (!streamer) {
    const userId = `seed-user-${targetSlug}`;
    const id = `seed-streamer-${targetSlug}`;
    await db.run(
      `INSERT INTO users (id, display_name, avatar_url, created_at, updated_at)
       VALUES (?, ?, '', ?, ?)
       ON CONFLICT(id) DO NOTHING`,
      [userId, targetSlug, now, now],
    );
    await db.run(
      `INSERT INTO user_identities (provider, provider_user_id, user_id, handle, display_name, avatar_url, linked_at)
       VALUES ('twitch', ?, ?, ?, ?, '', ?)
       ON CONFLICT(provider, provider_user_id) DO NOTHING`,
      [`dev-twitch-${targetSlug}`, userId, targetSlug, targetSlug, now],
    );
    await db.run(
      `INSERT INTO streamers (
        id, owner_user_id, display_name, avatar_url, slug, map_title,
        privacy_mode, require_approval, submissions_open, physical_map_enabled, max_precision, theme_json,
        custom_domain, cf_hostname_id, custom_domain_status, created_at, updated_at
      ) VALUES (?, ?, ?, '', ?, ?, 0, 1, 1, 0, 'city', ?, NULL, NULL, 'none', ?, ?)`,
      [
        id,
        userId,
        targetSlug,
        targetSlug,
        `${targetSlug}'s Viewer Map`,
        JSON.stringify(DEFAULT_THEME),
        now,
        now,
      ],
    );
    streamer = { id, slug: targetSlug };
  }

  // Only remove previously generated random pins so manual submissions stay intact
  await db.run(
    `DELETE FROM submissions WHERE streamer_id = ? AND id LIKE 'rand-%'`,
    [streamer.id],
  );
  await db.run(`DELETE FROM physical_pins WHERE streamer_id = ?`, [streamer.id]);

  // Choose ~45 diverse cities and weight hubs higher so all 4 color tiers (1, 2-4, 5-9, 10+) appear
  const shuffled = [...FALLBACK_CITIES].sort(() => Math.random() - 0.5).slice(0, 45);
  const weightedPool: typeof FALLBACK_CITIES = [];
  shuffled.forEach((city, idx) => {
    const weight = idx < 4 ? 10 : idx < 11 ? 5 : idx < 24 ? 2 : 1;
    for (let w = 0; w < weight; w++) weightedPool.push(city);
  });

  const approvedByPlace = new Map<string, number>();

  for (let i = 1; i <= approvedTarget; i++) {
    const place = pick(weightedPool);
    approvedByPlace.set(place.placeKey, (approvedByPlace.get(place.placeKey) ?? 0) + 1);
    const created = new Date(Date.now() - Math.floor(Math.random() * 14 * 86400_000)).toISOString();
    const handle = randomHandle(i);
    const visibility = handle ? (i % 2 === 0 ? 'public' : 'private') : 'anonymous';
    await db.run(
      `INSERT INTO submissions (
        id, streamer_id, place_key, viewer_name, platform, visibility, status, ip_hash,
        created_at, updated_at, reviewed_at, reviewed_by
      ) VALUES (?, ?, ?, ?, ?, ?, 'approved', 'rand-seed', ?, ?, ?, ?)`,
      [
        `rand-${targetSlug}-app-${i}`,
        streamer.id,
        place.placeKey,
        handle,
        pick(PLATFORMS),
        visibility,
        created,
        created,
        now,
        targetSlug,
      ],
    );
  }

  // Add 12 pending submissions for the approval queue
  for (let i = 1; i <= 12; i++) {
    const place = pick(FALLBACK_CITIES);
    await db.run(
      `INSERT INTO submissions (
        id, streamer_id, place_key, viewer_name, platform, visibility, status, ip_hash, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'public', 'pending', 'rand-seed', ?, ?)`,
      [
        `rand-${targetSlug}-pend-${i}`,
        streamer.id,
        place.placeKey,
        randomHandle(500 + i) || `viewer_${500 + i}`,
        pick(PLATFORMS),
        now,
        now,
      ],
    );
  }

  // Seed sample physical pin states (synced, count_changed, color_changed) while leaving most unpinned
  const entries = Array.from(approvedByPlace.entries()).sort((a, b) => b[1] - a[1]);
  for (let i = 0; i < Math.min(10, entries.length); i++) {
    const [placeKey, count] = entries[i]!;
    let pinnedCount = count;
    let note = 'Pinned on physical wall map';
    if (i % 3 === 1 && count > 1) {
      pinnedCount = 1; // likely crosses tier -> color_changed or count_changed
      note = `Needs update (pinned 1, now ${count})`;
    } else if (i % 3 === 2 && count > 2) {
      pinnedCount = count - 1;
      note = `Needs update (${pinnedCount} -> ${count})`;
    }
    await db.run(
      `INSERT INTO physical_pins (streamer_id, place_key, pinned_count, pin_note, pinned_at)
       VALUES (?, ?, ?, ?, ?)`,
      [streamer.id, placeKey, pinnedCount, note, now],
    );
  }

  await db.run(`UPDATE streamers SET updated_at = ? WHERE id = ?`, [now, streamer.id]);

  console.log(
    `Added ${approvedTarget} approved + 12 pending random pins across ${approvedByPlace.size} cities for "${targetSlug}".`,
  );
  console.log(`  Public map: http://localhost:5173/m/${targetSlug}`);
  console.log(`  Dashboard:  http://localhost:5173/m/${targetSlug}/admin`);
}

main()
  .then(() => db.close())
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
