import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { DEFAULT_THEME, resolveTier, sanitizeTheme } from '../shared/themes.js';
import type {
  AdminOverviewPayload,
  AuthProvider,
  AuthSessionInfo,
  AuthStreamerSummary,
  DevUserSummary,
  LinkedIdentity,
  LocationPrecision,
  MapTheme,
  PhysicalPinRow,
  PhysicalPinStatus,
  PlaceAggregate,
  PlaceRecord,
  Platform,
  PublicMapPayload,
  PublicViewerEntry,
  SubmissionRow,
  SubmissionStatus,
  TenantResolution,
} from '../shared/types.js';
import {
  deleteCustomHostname,
  getCustomHostnameStatus,
  isCloudflareConfigured,
  provisionCustomHostname,
} from './cloudflare.js';
import { hashIp, pkceChallengeS256, randomToken } from './crypto.js';
import type { SqlDb } from './db.js';
import type { AppEnv } from './env.js';
import {
  normalizePrecision,
  resolveOrCreatePlace,
  searchPlaces,
} from './geocode.js';
import {
  buildAuthorizeUrl,
  exchangeOAuthCode,
  getConfiguredProviders,
  normalizeAuthProvider,
  normalizeHandle,
  type OAuthProfile,
} from './oauth.js';

const SESSION_COOKIE = 'chatmap_session';
const VALID_PLATFORMS = new Set<Platform>(['twitch', 'youtube', 'tiktok', 'kick', 'other']);
const VALID_STATUSES = new Set<SubmissionStatus>(['pending', 'approved', 'rejected']);
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{1,38}[a-z0-9]$/;
const HOSTNAME_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]{2,63}$/;

interface StreamerRow extends Record<string, unknown> {
  id: string;
  owner_user_id: string;
  display_name: string;
  avatar_url: string;
  slug: string;
  map_title: string;
  privacy_mode: number;
  require_approval: number;
  submissions_open: number;
  physical_map_enabled: number;
  theme_json: string;
  custom_domain: string | null;
  cf_hostname_id: string | null;
  custom_domain_status: string;
  custom_domain_txt_name: string | null;
  custom_domain_txt_value: string | null;
  created_at: string;
  updated_at: string;
}

interface UserRow extends Record<string, unknown> {
  id: string;
  display_name: string;
  avatar_url: string;
  created_at: string;
  updated_at: string;
}

interface IdentityRow extends Record<string, unknown> {
  provider: string;
  provider_user_id: string;
  user_id: string;
  handle: string;
  display_name: string;
  avatar_url: string;
  linked_at: string;
}

interface SessionContext {
  sessionId: string;
  user: UserRow;
  identities: LinkedIdentity[];
  actorLabel: string;
}

interface SubmissionJoinRow extends Record<string, unknown> {
  id: string;
  streamer_id: string;
  place_key: string;
  viewer_name: string;
  platform: string;
  status: string;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  precision: string | null;
  city: string;
  county: string | null;
  state: string;
  state_code: string;
  country: string;
  country_code: string;
  display_label: string;
  lat: number;
  lng: number;
}

interface PhysicalPinDbRow extends Record<string, unknown> {
  place_key: string;
  pinned_count: number;
  pin_note: string;
  pinned_at: string | null;
}

function parseThemeJson(raw: string): MapTheme {
  try {
    return sanitizeTheme(JSON.parse(raw));
  } catch {
    return DEFAULT_THEME;
  }
}

function getRequestHost(c: Context): string {
  const forwarded = c.req.header('x-forwarded-host');
  const raw = (forwarded ? forwarded.split(',')[0] : c.req.header('host')) ?? '';
  return raw.trim().toLowerCase().replace(/:\d+$/, '');
}

function getClientIp(c: Context, env: AppEnv): string {
  const cfIp = c.req.header('cf-connecting-ip');
  if (cfIp) return cfIp.trim();
  if (env.TRUST_PROXY === 'true') {
    const xff = c.req.header('x-forwarded-for');
    if (xff) return xff.split(',')[0]!.trim();
    const realIp = c.req.header('x-real-ip');
    if (realIp) return realIp.trim();
  }
  return 'local-client';
}

function isHttpsRequest(c: Context, env: AppEnv): boolean {
  const proto = c.req.header('x-forwarded-proto');
  if (proto) return proto.split(',')[0]!.trim().toLowerCase() === 'https';
  try {
    const u = new URL(c.req.url);
    if (u.protocol === 'https:') return true;
  } catch {
    // ignore
  }
  return (env.APP_BASE_URL ?? '').startsWith('https://');
}

function getPublicBaseUrl(c: Context, env: AppEnv): string {
  if (env.APP_BASE_URL && env.APP_BASE_URL.trim().length > 0) {
    return env.APP_BASE_URL.replace(/\/+$/, '');
  }
  const url = new URL(c.req.url);
  const host = c.req.header('x-forwarded-host')?.split(',')[0]?.trim() || url.host;
  const proto =
    c.req.header('x-forwarded-proto')?.split(',')[0]?.trim() ||
    url.protocol.replace(/:$/, '');
  return `${proto}://${host}`;
}

function normalizePlatform(input: unknown): Platform {
  if (typeof input === 'string') {
    const lower = input.trim().toLowerCase() as Platform;
    if (VALID_PLATFORMS.has(lower)) return lower;
  }
  return 'twitch';
}

function rowToPlaceRecord(row: SubmissionJoinRow): PlaceRecord {
  return {
    placeKey: row.place_key,
    precision: normalizePrecision(row.precision),
    city: row.city,
    county: row.county ?? '',
    state: row.state,
    stateCode: row.state_code,
    country: row.country,
    countryCode: row.country_code,
    displayLabel: row.display_label,
    lat: Number(row.lat),
    lng: Number(row.lng),
  };
}

export function computePhysicalPinStatus(
  approvedCount: number,
  pinnedCount: number,
  theme: MapTheme,
): PhysicalPinStatus {
  if (pinnedCount <= 0) return 'unpinned';
  const current = resolveTier(approvedCount, theme.tiers);
  const pinned = resolveTier(pinnedCount, theme.tiers);
  if (current.index !== pinned.index) return 'color_changed';
  if (approvedCount !== pinnedCount) return 'count_changed';
  return 'synced';
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

async function getUserIdentities(
  db: SqlDb,
  userId: string,
): Promise<LinkedIdentity[]> {
  const rows = await db.all<IdentityRow>(
    `SELECT provider, provider_user_id, user_id, handle, display_name, avatar_url, linked_at
     FROM user_identities WHERE user_id = ? ORDER BY linked_at ASC`,
    [userId],
  );
  const out: LinkedIdentity[] = [];
  for (const r of rows) {
    const provider = normalizeAuthProvider(r.provider);
    if (!provider) continue;
    out.push({
      provider,
      handle: r.handle,
      displayName: r.display_name,
      avatarUrl: r.avatar_url,
      linkedAt: r.linked_at,
    });
  }
  return out;
}

async function getSession(c: Context, db: SqlDb): Promise<SessionContext | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const session = await db.first<{ id: string; user_id: string; expires_at: string }>(
    `SELECT id, user_id, expires_at FROM sessions WHERE id = ?`,
    [token],
  );
  if (!session) return null;
  if (new Date(session.expires_at).getTime() <= Date.now()) {
    await db.run(`DELETE FROM sessions WHERE id = ?`, [token]);
    return null;
  }
  const user = await db.first<UserRow>(
    `SELECT id, display_name, avatar_url, created_at, updated_at FROM users WHERE id = ?`,
    [session.user_id],
  );
  if (!user) return null;
  const identities = await getUserIdentities(db, user.id);
  const primary = identities[0];
  const actorLabel = primary ? `${primary.provider}:${primary.handle}` : user.display_name;
  return { sessionId: session.id, user, identities, actorLabel };
}

async function ensureStreamerForUser(
  db: SqlDb,
  user: UserRow,
  preferredHandle: string,
): Promise<StreamerRow> {
  const existing = await db.first<StreamerRow>(
    `SELECT * FROM streamers WHERE owner_user_id = ?`,
    [user.id],
  );
  const now = new Date().toISOString();
  if (existing) {
    return existing;
  }

  let baseSlug = preferredHandle
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
  if (baseSlug.length < 3) baseSlug = `map-${baseSlug || 'streamer'}`;

  let slug = baseSlug;
  let suffix = 1;
  while (
    await db.first(`SELECT id FROM streamers WHERE slug = ?`, [slug])
  ) {
    slug = `${baseSlug.slice(0, 28)}-${suffix++}`;
  }

  const id = crypto.randomUUID();
  await db.run(
    `INSERT INTO streamers (
      id, owner_user_id, display_name, avatar_url, slug, map_title,
      privacy_mode, require_approval, submissions_open, physical_map_enabled, theme_json,
      custom_domain, cf_hostname_id, custom_domain_status,
      custom_domain_txt_name, custom_domain_txt_value, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 0, 1, 1, 0, ?, NULL, NULL, 'none', NULL, NULL, ?, ?)`,
    [
      id,
      user.id,
      user.display_name,
      user.avatar_url,
      slug,
      `${user.display_name}'s Viewer Map`,
      JSON.stringify(DEFAULT_THEME),
      now,
      now,
    ],
  );

  return (await db.first<StreamerRow>(`SELECT * FROM streamers WHERE id = ?`, [id]))!;
}

async function upsertUserForIdentity(
  db: SqlDb,
  profile: OAuthProfile,
  opts?: { createMapIfMissing?: boolean },
): Promise<{ user: UserRow; streamer: StreamerRow | null }> {
  const now = new Date().toISOString();
  const existingIdentity = await db.first<IdentityRow>(
    `SELECT provider, provider_user_id, user_id, handle, display_name, avatar_url, linked_at
     FROM user_identities WHERE provider = ? AND provider_user_id = ?`,
    [profile.provider, profile.providerUserId],
  );

  let user: UserRow | null = null;
  if (existingIdentity) {
    await db.run(
      `UPDATE user_identities
       SET handle = ?, display_name = ?, avatar_url = ?
       WHERE provider = ? AND provider_user_id = ?`,
      [
        profile.handle,
        profile.displayName,
        profile.avatarUrl,
        profile.provider,
        profile.providerUserId,
      ],
    );
    await db.run(
      `UPDATE users SET display_name = ?, avatar_url = COALESCE(NULLIF(?, ''), avatar_url), updated_at = ?
       WHERE id = ?`,
      [profile.displayName, profile.avatarUrl, now, existingIdentity.user_id],
    );
    user = await db.first<UserRow>(`SELECT * FROM users WHERE id = ?`, [
      existingIdentity.user_id,
    ]);
  }

  if (!user) {
    const userId = crypto.randomUUID();
    await db.run(
      `INSERT INTO users (id, display_name, avatar_url, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, profile.displayName, profile.avatarUrl, now, now],
    );
    await db.run(
      `INSERT INTO user_identities (
        provider, provider_user_id, user_id, handle, display_name, avatar_url, linked_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        profile.provider,
        profile.providerUserId,
        userId,
        profile.handle,
        profile.displayName,
        profile.avatarUrl,
        now,
      ],
    );
    user = (await db.first<UserRow>(`SELECT * FROM users WHERE id = ?`, [userId]))!;
  }

  let streamer = await db.first<StreamerRow>(
    `SELECT * FROM streamers WHERE owner_user_id = ?`,
    [user.id],
  );
  if (!streamer && opts?.createMapIfMissing !== false) {
    const isModSomewhere = await db.first(
      `SELECT streamer_id FROM moderators WHERE provider = ? AND handle = ?`,
      [profile.provider, profile.handle],
    );
    if (!isModSomewhere) {
      streamer = await ensureStreamerForUser(db, user, profile.handle);
    }
  }

  return { user, streamer };
}

async function createSessionForUser(
  c: Context,
  db: SqlDb,
  env: AppEnv,
  userId: string,
): Promise<string> {
  const sessionId = randomToken(32);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 14);
  await db.run(
    `INSERT INTO sessions (id, user_id, expires_at, created_at)
     VALUES (?, ?, ?, ?)`,
    [sessionId, userId, expiresAt.toISOString(), now.toISOString()],
  );
  setCookie(c, SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    secure: isHttpsRequest(c, env),
    maxAge: 60 * 60 * 24 * 14,
  });
  return sessionId;
}

async function authorizeStreamerAccess(
  c: Context,
  db: SqlDb,
  slug: string,
): Promise<
  | { ok: true; session: SessionContext; streamer: StreamerRow; role: 'owner' | 'moderator' }
  | { ok: false; status: 401 | 403 | 404; error: string }
> {
  const session = await getSession(c, db);
  if (!session) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }
  const streamer = await db.first<StreamerRow>(
    `SELECT * FROM streamers WHERE slug = ?`,
    [slug.toLowerCase()],
  );
  if (!streamer) {
    return { ok: false, status: 404, error: 'Map not found' };
  }
  if (streamer.owner_user_id === session.user.id) {
    return { ok: true, session, streamer, role: 'owner' };
  }
  for (const id of session.identities) {
    const mod = await db.first(
      `SELECT handle FROM moderators WHERE streamer_id = ? AND provider = ? AND handle = ?`,
      [streamer.id, id.provider, id.handle.toLowerCase()],
    );
    if (mod) {
      return { ok: true, session, streamer, role: 'moderator' };
    }
  }
  return { ok: false, status: 403, error: 'Forbidden' };
}

async function fetchApprovedPlaceRows(
  db: SqlDb,
  streamerId: string,
): Promise<SubmissionJoinRow[]> {
  return db.all<SubmissionJoinRow>(
    `SELECT
      s.id, s.streamer_id, s.place_key, s.viewer_name, s.platform, s.status,
      s.created_at, s.reviewed_at, s.reviewed_by,
      p.precision, p.city, p.county, p.state, p.state_code, p.country, p.country_code, p.display_label, p.lat, p.lng
     FROM submissions s
     JOIN places p ON p.place_key = s.place_key
     WHERE s.streamer_id = ? AND s.status = 'approved'
     ORDER BY s.created_at ASC`,
    [streamerId],
  );
}

function aggregatePlaces(
  rows: SubmissionJoinRow[],
  includeViewers: boolean,
): {
  places: PlaceAggregate[];
  countryCounts: Record<string, number>;
  stateCounts: Record<string, number>;
  platforms: Record<Platform, number>;
} {
  const byPlace = new Map<string, PlaceAggregate>();
  const countryCounts: Record<string, number> = {};
  const stateCounts: Record<string, number> = {};
  const platforms: Record<Platform, number> = {
    twitch: 0,
    youtube: 0,
    tiktok: 0,
    kick: 0,
    other: 0,
  };

  for (const row of rows) {
    const plat = normalizePlatform(row.platform);
    platforms[plat] += 1;

    if (row.country_code) {
      countryCounts[row.country_code] = (countryCounts[row.country_code] ?? 0) + 1;
    }
    if (row.country_code === 'US' && row.state_code) {
      stateCounts[row.state_code] = (stateCounts[row.state_code] ?? 0) + 1;
    }

    let agg = byPlace.get(row.place_key);
    if (!agg) {
      agg = {
        place: rowToPlaceRecord(row),
        count: 0,
        platforms: { twitch: 0, youtube: 0, tiktok: 0, kick: 0, other: 0 },
        viewers: [],
        latestApprovedAt: row.reviewed_at || row.created_at,
      };
      byPlace.set(row.place_key, agg);
    }

    agg.count += 1;
    agg.platforms[plat] += 1;
    const ts = row.reviewed_at || row.created_at;
    if (ts > agg.latestApprovedAt) {
      agg.latestApprovedAt = ts;
    }
    if (includeViewers) {
      agg.viewers.push({
        id: row.id,
        name: row.viewer_name || 'Anonymous viewer',
        platform: plat,
        createdAt: row.created_at,
      });
    }
  }

  const places = Array.from(byPlace.values()).sort((a, b) => b.count - a.count);
  return { places, countryCounts, stateCounts, platforms };
}

export function createApp(
  getDb: (c: Context) => SqlDb,
  getEnv: (c: Context) => AppEnv,
): Hono {
  const app = new Hono();

  app.get('/api/health', async (c) => {
    const db = getDb(c);
    await db.first(`SELECT 1 AS ok`);
    return c.json({ ok: true, time: new Date().toISOString() });
  });

  // Resolve custom domain hostnames -> streamer slug
  app.get('/api/tenant', async (c) => {
    const db = getDb(c);
    const env = getEnv(c);
    const host = getRequestHost(c);
    if (!host) {
      return c.json<TenantResolution>({ isCustomDomain: false });
    }
    const streamer = await db.first<StreamerRow>(
      `SELECT slug, display_name, map_title FROM streamers WHERE custom_domain = ?`,
      [host],
    );
    if (!streamer) {
      return c.json<TenantResolution>({ isCustomDomain: false });
    }
    return c.json<TenantResolution>({
      isCustomDomain: true,
      slug: streamer.slug,
      displayName: streamer.display_name,
      mapTitle: streamer.map_title,
      primaryBaseUrl: env.APP_BASE_URL || undefined,
    });
  });

  // Auth status
  app.get('/api/auth/me', async (c) => {
    const db = getDb(c);
    const env = getEnv(c);
    const session = await getSession(c, db);
    const devAuthEnabled = env.DEV_AUTH === 'true';
    const configuredProviders = getConfiguredProviders(env);

    let devUsers: DevUserSummary[] | undefined;
    if (devAuthEnabled) {
      const rows = await db.all<{
        slug: string;
        display_name: string;
        provider: string | null;
        handle: string | null;
      }>(
        `SELECT s.slug, s.display_name,
                (SELECT ui.provider FROM user_identities ui WHERE ui.user_id = s.owner_user_id ORDER BY ui.linked_at ASC LIMIT 1) AS provider,
                (SELECT ui.handle FROM user_identities ui WHERE ui.user_id = s.owner_user_id ORDER BY ui.linked_at ASC LIMIT 1) AS handle
         FROM streamers s
         ORDER BY s.created_at ASC`,
      );
      devUsers = rows.map((u) => ({
        provider: normalizeAuthProvider(u.provider) ?? 'twitch',
        handle: u.handle || u.slug,
        displayName: u.display_name,
        slug: u.slug,
      }));
    }

    if (!session) {
      return c.json<AuthSessionInfo>({
        authenticated: false,
        devAuthEnabled,
        configuredProviders,
        user: null,
        accessibleMaps: [],
        ...(devUsers ? { devUsers } : {}),
      });
    }

    const owned = await db.all<StreamerRow>(
      `SELECT slug, display_name, avatar_url, map_title FROM streamers WHERE owner_user_id = ?`,
      [session.user.id],
    );

    const modded: StreamerRow[] = [];
    for (const id of session.identities) {
      const rows = await db.all<StreamerRow>(
        `SELECT s.slug, s.display_name, s.avatar_url, s.map_title
         FROM streamers s
         JOIN moderators m ON m.streamer_id = s.id
         WHERE m.provider = ? AND m.handle = ?`,
        [id.provider, id.handle.toLowerCase()],
      );
      modded.push(...rows);
    }

    const seen = new Set<string>();
    const accessibleMaps: AuthStreamerSummary[] = [];
    for (const s of owned) {
      seen.add(s.slug);
      accessibleMaps.push({
        slug: s.slug,
        displayName: s.display_name,
        avatarUrl: s.avatar_url,
        mapTitle: s.map_title,
        role: 'owner',
      });
    }
    for (const s of modded) {
      if (seen.has(s.slug)) continue;
      seen.add(s.slug);
      accessibleMaps.push({
        slug: s.slug,
        displayName: s.display_name,
        avatarUrl: s.avatar_url,
        mapTitle: s.map_title,
        role: 'moderator',
      });
    }

    return c.json<AuthSessionInfo>({
      authenticated: true,
      devAuthEnabled,
      configuredProviders,
      user: {
        id: session.user.id,
        displayName: session.user.display_name,
        avatarUrl: session.user.avatar_url,
        identities: session.identities,
      },
      accessibleMaps,
      ...(devUsers ? { devUsers } : {}),
    });
  });

  // Local dev login (strictly disabled unless DEV_AUTH=true)
  app.post('/api/auth/dev-login', async (c) => {
    const env = getEnv(c);
    if (env.DEV_AUTH !== 'true') {
      return c.json({ error: 'Dev auth is disabled' }, 403);
    }
    const db = getDb(c);
    const body = (await c.req.json().catch(() => ({}))) as {
      login?: string;
      provider?: string;
      displayName?: string;
      createMap?: boolean;
    };
    const provider = normalizeAuthProvider(body.provider) ?? 'twitch';
    const handle = normalizeHandle(body.login || 'cozy_stream');
    if (!handle || handle.length < 2) {
      return c.json({ error: 'Invalid handle' }, 400);
    }

    const existingIdentity = await db.first<IdentityRow>(
      `SELECT * FROM user_identities WHERE provider = ? AND handle = ?`,
      [provider, handle],
    );
    const providerUserId = existingIdentity?.provider_user_id ?? `dev-${provider}-${handle}`;
    const displayName =
      existingIdentity?.display_name || body.displayName?.trim() || handle;

    const { user } = await upsertUserForIdentity(
      db,
      {
        provider,
        providerUserId,
        handle,
        displayName,
        avatarUrl: existingIdentity?.avatar_url || '',
      },
      { createMapIfMissing: body.createMap !== false },
    );

    await createSessionForUser(c, db, env, user.id);
    return c.json({ ok: true, provider, handle });
  });

  // Local dev account linking (strictly disabled unless DEV_AUTH=true)
  app.post('/api/auth/dev-link', async (c) => {
    const env = getEnv(c);
    if (env.DEV_AUTH !== 'true') {
      return c.json({ error: 'Dev auth is disabled' }, 403);
    }
    const db = getDb(c);
    const session = await getSession(c, db);
    if (!session) {
      return c.json({ error: 'Authentication required' }, 401);
    }

    const body = (await c.req.json().catch(() => ({}))) as {
      provider?: string;
      handle?: string;
      displayName?: string;
    };
    const provider = normalizeAuthProvider(body.provider);
    if (!provider) {
      return c.json({ error: 'Unsupported platform' }, 400);
    }
    const handle = normalizeHandle(body.handle ?? '');
    if (!handle || handle.length < 2) {
      return c.json({ error: 'Enter a valid platform handle' }, 400);
    }

    const providerUserId = `dev-${provider}-${handle}`;
    const conflict = await db.first<IdentityRow>(
      `SELECT user_id FROM user_identities WHERE (provider = ? AND provider_user_id = ?) OR (provider = ? AND handle = ?)`,
      [provider, providerUserId, provider, handle],
    );
    if (conflict && conflict.user_id !== session.user.id) {
      return c.json(
        { error: 'That platform account is already linked to a different ChatMap user' },
        409,
      );
    }

    const now = new Date().toISOString();
    await db.run(
      `DELETE FROM user_identities WHERE user_id = ? AND provider = ?`,
      [session.user.id, provider],
    );
    await db.run(
      `INSERT INTO user_identities (
        provider, provider_user_id, user_id, handle, display_name, avatar_url, linked_at
      ) VALUES (?, ?, ?, ?, ?, '', ?)`,
      [
        provider,
        providerUserId,
        session.user.id,
        handle,
        body.displayName?.trim() || handle,
        now,
      ],
    );

    return c.json({ ok: true, provider, handle });
  });

  // Unlink one of the user's connected platforms (must keep at least 1)
  app.delete('/api/auth/identities/:provider', async (c) => {
    const db = getDb(c);
    const session = await getSession(c, db);
    if (!session) {
      return c.json({ error: 'Authentication required' }, 401);
    }
    const provider = normalizeAuthProvider(c.req.param('provider'));
    if (!provider) {
      return c.json({ error: 'Unsupported platform' }, 400);
    }
    const hasProvider = session.identities.some((id) => id.provider === provider);
    if (!hasProvider) {
      return c.json({ error: 'Platform not linked' }, 404);
    }
    if (session.identities.length <= 1) {
      return c.json(
        { error: 'You must keep at least one connected platform to sign in' },
        400,
      );
    }
    await db.run(
      `DELETE FROM user_identities WHERE user_id = ? AND provider = ?`,
      [session.user.id, provider],
    );
    return c.json({ ok: true });
  });

  app.post('/api/auth/logout', async (c) => {
    const db = getDb(c);
    const token = getCookie(c, SESSION_COOKIE);
    if (token) {
      await db.run(`DELETE FROM sessions WHERE id = ?`, [token]);
    }
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  // Unified multi-platform OAuth start (login or link)
  app.get('/api/auth/:provider', async (c) => {
    const env = getEnv(c);
    const db = getDb(c);
    const provider = normalizeAuthProvider(c.req.param('provider'));
    if (!provider) {
      return c.json({ error: 'Unsupported OAuth provider' }, 404);
    }
    const configured = getConfiguredProviders(env);
    if (!configured[provider]) {
      return c.json({ error: `${provider} OAuth is not configured on this server` }, 501);
    }

    const action = c.req.query('action') === 'link' ? 'link' : 'login';
    let linkUserId: string | null = null;
    if (action === 'link') {
      const session = await getSession(c, db);
      if (!session) {
        return c.json({ error: 'Sign in first before linking another platform' }, 401);
      }
      linkUserId = session.user.id;
    }

    const state = randomToken(20);
    const codeVerifier = randomToken(32);
    const codeChallenge = await pkceChallengeS256(codeVerifier);
    const returnToRaw = c.req.query('returnTo') || '/';
    const returnTo = returnToRaw.startsWith('/') ? returnToRaw : '/';
    const expiresAt = new Date(Date.now() + 1000 * 60 * 10).toISOString();

    await db.run(
      `INSERT INTO oauth_states (state, provider, action, link_user_id, code_verifier, return_to, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [state, provider, action, linkUserId, codeVerifier, returnTo, expiresAt],
    );

    const redirectUri = `${getPublicBaseUrl(c, env)}/api/auth/${provider}/callback`;
    const authUrl = buildAuthorizeUrl(provider, env, {
      redirectUri,
      state,
      codeChallenge,
    });
    return c.redirect(authUrl);
  });

  // Unified multi-platform OAuth callback
  app.get('/api/auth/:provider/callback', async (c) => {
    const env = getEnv(c);
    const db = getDb(c);
    const provider = normalizeAuthProvider(c.req.param('provider'));
    if (!provider) {
      return c.text('Unsupported OAuth provider', 404);
    }
    const configured = getConfiguredProviders(env);
    if (!configured[provider]) {
      return c.text(`${provider} OAuth is not configured`, 501);
    }

    const code = c.req.query('code');
    const state = c.req.query('state');
    if (!code || !state) {
      return c.text('Missing code or state', 400);
    }

    const savedState = await db.first<{
      state: string;
      provider: string;
      action: string;
      link_user_id: string | null;
      code_verifier: string | null;
      return_to: string;
      expires_at: string;
    }>(
      `SELECT state, provider, action, link_user_id, code_verifier, return_to, expires_at
       FROM oauth_states WHERE state = ?`,
      [state],
    );
    if (!savedState || savedState.provider !== provider) {
      return c.text('Invalid OAuth state', 400);
    }
    await db.run(`DELETE FROM oauth_states WHERE state = ?`, [state]);
    if (new Date(savedState.expires_at).getTime() <= Date.now()) {
      return c.text('Expired OAuth state', 400);
    }

    const redirectUri = `${getPublicBaseUrl(c, env)}/api/auth/${provider}/callback`;
    let profile: OAuthProfile;
    try {
      profile = await exchangeOAuthCode(provider, env, {
        code,
        redirectUri,
        codeVerifier: savedState.code_verifier,
      });
    } catch (err) {
      return c.text(
        err instanceof Error ? err.message : 'OAuth exchange failed',
        502,
      );
    }

    if (savedState.action === 'link' && savedState.link_user_id) {
      const existing = await db.first<IdentityRow>(
        `SELECT user_id FROM user_identities WHERE provider = ? AND provider_user_id = ?`,
        [profile.provider, profile.providerUserId],
      );
      if (existing && existing.user_id !== savedState.link_user_id) {
        return c.text(
          'That platform account is already linked to another ChatMap account.',
          409,
        );
      }
      const now = new Date().toISOString();
      await db.run(
        `DELETE FROM user_identities WHERE user_id = ? AND provider = ?`,
        [savedState.link_user_id, profile.provider],
      );
      await db.run(
        `INSERT INTO user_identities (
          provider, provider_user_id, user_id, handle, display_name, avatar_url, linked_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          profile.provider,
          profile.providerUserId,
          savedState.link_user_id,
          profile.handle,
          profile.displayName,
          profile.avatarUrl,
          now,
        ],
      );
      return c.redirect(savedState.return_to || '/');
    }

    const { user, streamer } = await upsertUserForIdentity(db, profile, {
      createMapIfMissing: true,
    });
    await createSessionForUser(c, db, env, user.id);

    const target =
      savedState.return_to && savedState.return_to !== '/'
        ? savedState.return_to
        : streamer
          ? `/m/${streamer.slug}/admin`
          : '/';
    return c.redirect(target);
  });

  // Geocode autocomplete
  app.get('/api/geocode', async (c) => {
    const db = getDb(c);
    const q = c.req.query('q') || '';
    if (q.trim().length < 2) {
      return c.json({ results: [] });
    }
    const precision = normalizePrecision(c.req.query('precision'));
    const results = await searchPlaces(db, q, { precision });
    return c.json({ results });
  });

  // Public map payload (privacy-aware)
  app.get('/api/maps/:slug', async (c) => {
    const db = getDb(c);
    const slug = c.req.param('slug').toLowerCase();
    const streamer = await db.first<StreamerRow>(
      `SELECT * FROM streamers WHERE slug = ?`,
      [slug],
    );
    if (!streamer) {
      return c.json({ error: 'Streamer map not found' }, 404);
    }

    const theme = parseThemeJson(streamer.theme_json);
    const approvedRows = await fetchApprovedPlaceRows(db, streamer.id);
    const includeViewers = streamer.privacy_mode !== 1;
    const { places, countryCounts, stateCounts, platforms } = aggregatePlaces(
      approvedRows,
      includeViewers,
    );

    const payload: PublicMapPayload = {
      streamer: {
        slug: streamer.slug,
        displayName: streamer.display_name,
        avatarUrl: streamer.avatar_url,
        mapTitle: streamer.map_title,
        privacyMode: streamer.privacy_mode === 1,
        requireApproval: streamer.require_approval === 1,
        submissionsOpen: streamer.submissions_open === 1,
        customDomain: streamer.custom_domain,
      },
      theme,
      places,
      countryCounts,
      stateCounts,
      totals: {
        viewers: approvedRows.length,
        cities: places.length,
        countries: Object.keys(countryCounts).length,
        states: Object.keys(stateCounts).length,
        platforms,
      },
      updatedAt: streamer.updated_at,
    };
    return c.json(payload);
  });

  // Viewer location submission
  app.post('/api/maps/:slug/submissions', async (c) => {
    const db = getDb(c);
    const env = getEnv(c);
    const slug = c.req.param('slug').toLowerCase();
    const streamer = await db.first<StreamerRow>(
      `SELECT * FROM streamers WHERE slug = ?`,
      [slug],
    );
    if (!streamer) {
      return c.json({ error: 'Streamer map not found' }, 404);
    }
    if (streamer.submissions_open !== 1) {
      return c.json({ error: 'Submissions are currently paused by the streamer' }, 403);
    }

    const body = (await c.req.json().catch(() => null)) as {
      viewerName?: string;
      platform?: string;
      precision?: LocationPrecision;
      place?: Partial<PlaceRecord>;
      city?: string;
      county?: string;
      state?: string;
      country?: string;
    } | null;

    if (!body) {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    // Rate limit: max 5 submissions per 10 minutes per IP per streamer
    const ip = getClientIp(c, env);
    const ipDigest = await hashIp(ip, env.SESSION_SECRET || 'chatmap-ip-salt');
    const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const rateRow = await db.first<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM submissions
       WHERE streamer_id = ? AND ip_hash = ? AND created_at >= ?`,
      [streamer.id, ipDigest, cutoff],
    );
    if ((rateRow?.cnt ?? 0) >= 5) {
      return c.json(
        { error: 'Too many submissions from your connection. Please try again in a few minutes.' },
        429,
      );
    }

    const place = await resolveOrCreatePlace(db, {
      precision: body.precision ?? body.place?.precision,
      place: body.place,
      city: body.city,
      county: body.county,
      state: body.state,
      country: body.country,
    });
    if (!place) {
      return c.json(
        {
          error:
            'Could not find coordinates for that location. Please pick a suggestion or double-check spelling.',
        },
        400,
      );
    }

    const viewerName = (body.viewerName ?? '').trim().slice(0, 48);
    const platform = normalizePlatform(body.platform);
    const status: SubmissionStatus =
      streamer.require_approval === 1 ? 'pending' : 'approved';
    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    await db.run(
      `INSERT INTO submissions (
        id, streamer_id, place_key, viewer_name, platform, status, ip_hash,
        created_at, reviewed_at, reviewed_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        streamer.id,
        place.placeKey,
        viewerName,
        platform,
        status,
        ipDigest,
        now,
        status === 'approved' ? now : null,
        status === 'approved' ? 'auto' : null,
      ],
    );

    if (status === 'approved') {
      await db.run(`UPDATE streamers SET updated_at = ? WHERE id = ?`, [
        now,
        streamer.id,
      ]);
    }

    return c.json(
      {
        id,
        status,
        place,
        message:
          status === 'pending'
            ? 'Submitted! Waiting for streamer or moderator approval.'
            : 'Added to the live map!',
      },
      201,
    );
  });

  // Admin overview
  app.get('/api/admin/:slug/overview', async (c) => {
    const db = getDb(c);
    const env = getEnv(c);
    const auth = await authorizeStreamerAccess(c, db, c.req.param('slug'));
    if (!auth.ok) return c.json({ error: auth.error }, auth.status);

    const { streamer, role } = auth;
    const theme = parseThemeJson(streamer.theme_json);

    const statusRows = await db.all<{ status: string; cnt: number }>(
      `SELECT status, COUNT(*) AS cnt FROM submissions WHERE streamer_id = ? GROUP BY status`,
      [streamer.id],
    );
    const countsMap = new Map(statusRows.map((r) => [r.status, Number(r.cnt)]));

    // Count places needing physical pin action
    const approvedRows = await fetchApprovedPlaceRows(db, streamer.id);
    const { places } = aggregatePlaces(approvedRows, false);
    const pinRows = await db.all<PhysicalPinDbRow>(
      `SELECT place_key, pinned_count, pin_note, pinned_at FROM physical_pins WHERE streamer_id = ?`,
      [streamer.id],
    );
    const pinMap = new Map(pinRows.map((p) => [p.place_key, Number(p.pinned_count)]));
    let needsPinAction = 0;
    for (const p of places) {
      const pinnedCount = pinMap.get(p.place.placeKey) ?? 0;
      if (computePhysicalPinStatus(p.count, pinnedCount, theme) !== 'synced') {
        needsPinAction += 1;
      }
    }

    const moderators = await db.all<{ provider: string; handle: string; added_at: string }>(
      `SELECT provider, handle, added_at FROM moderators WHERE streamer_id = ? ORDER BY added_at ASC`,
      [streamer.id],
    );
    const ownerIdentities = await getUserIdentities(db, streamer.owner_user_id);

    const payload: AdminOverviewPayload = {
      streamer: {
        slug: streamer.slug,
        ownerHandle: ownerIdentities[0]?.handle || streamer.slug,
        displayName: streamer.display_name,
        avatarUrl: streamer.avatar_url,
        mapTitle: streamer.map_title,
        privacyMode: streamer.privacy_mode === 1,
        requireApproval: streamer.require_approval === 1,
        submissionsOpen: streamer.submissions_open === 1,
        physicalMapEnabled: streamer.physical_map_enabled === 1,
        customDomain: streamer.custom_domain,
      },
      role,
      theme,
      counts: {
        pending: countsMap.get('pending') ?? 0,
        approved: countsMap.get('approved') ?? 0,
        rejected: countsMap.get('rejected') ?? 0,
        needsPinAction,
      },
      moderators: moderators.map((m) => ({
        provider: normalizeAuthProvider(m.provider) ?? 'twitch',
        handle: m.handle,
        addedAt: m.added_at,
      })),
      linkedIdentities: auth.session.identities,
      customDomain: {
        domain: streamer.custom_domain,
        cfHostnameId: streamer.cf_hostname_id,
        status: streamer.custom_domain_status,
        cnameTarget: env.CNAME_TARGET || 'maps.yourdomain.com',
        txtName: streamer.custom_domain_txt_name,
        txtValue: streamer.custom_domain_txt_value,
        mode: isCloudflareConfigured(env) ? 'cloudflare' : 'manual',
      },
    };
    return c.json(payload);
  });

  // List submissions for approval queue
  app.get('/api/admin/:slug/submissions', async (c) => {
    const db = getDb(c);
    const auth = await authorizeStreamerAccess(c, db, c.req.param('slug'));
    if (!auth.ok) return c.json({ error: auth.error }, auth.status);

    const statusParam = c.req.query('status');
    const params: Array<string> = [auth.streamer.id];
    let filterSql = '';
    if (statusParam && VALID_STATUSES.has(statusParam as SubmissionStatus)) {
      filterSql = 'AND s.status = ?';
      params.push(statusParam);
    }

    const rows = await db.all<SubmissionJoinRow>(
      `SELECT
        s.id, s.streamer_id, s.place_key, s.viewer_name, s.platform, s.status,
        s.created_at, s.reviewed_at, s.reviewed_by,
        p.precision, p.city, p.county, p.state, p.state_code, p.country, p.country_code, p.display_label, p.lat, p.lng
       FROM submissions s
       JOIN places p ON p.place_key = s.place_key
       WHERE s.streamer_id = ? ${filterSql}
       ORDER BY s.created_at DESC
       LIMIT 500`,
      params,
    );

    const submissions: SubmissionRow[] = rows.map((r) => ({
      id: r.id,
      viewerName: r.viewer_name,
      platform: normalizePlatform(r.platform),
      status: r.status as SubmissionStatus,
      place: rowToPlaceRecord(r),
      createdAt: r.created_at,
      reviewedAt: r.reviewed_at,
      reviewedBy: r.reviewed_by,
    }));

    return c.json({ submissions });
  });

  // Approve, reject, or edit a single submission
  app.patch('/api/admin/:slug/submissions/:id', async (c) => {
    const db = getDb(c);
    const auth = await authorizeStreamerAccess(c, db, c.req.param('slug'));
    if (!auth.ok) return c.json({ error: auth.error }, auth.status);

    const id = c.req.param('id');
    const existing = await db.first<{ id: string; status: string }>(
      `SELECT id, status FROM submissions WHERE id = ? AND streamer_id = ?`,
      [id, auth.streamer.id],
    );
    if (!existing) {
      return c.json({ error: 'Submission not found' }, 404);
    }

    const body = (await c.req.json().catch(() => null)) as {
      status?: string;
      viewerName?: string;
      platform?: string;
      precision?: LocationPrecision;
      place?: Partial<PlaceRecord>;
      city?: string;
      county?: string;
      state?: string;
      country?: string;
    } | null;
    if (!body) return c.json({ error: 'Invalid JSON body' }, 400);

    const updates: string[] = [];
    const values: Array<string | number | null> = [];
    const now = new Date().toISOString();

    if (body.status && VALID_STATUSES.has(body.status as SubmissionStatus)) {
      updates.push('status = ?', 'reviewed_at = ?', 'reviewed_by = ?');
      values.push(body.status, now, auth.session.actorLabel);
    }
    if (typeof body.viewerName === 'string') {
      updates.push('viewer_name = ?');
      values.push(body.viewerName.trim().slice(0, 48));
    }
    if (typeof body.platform === 'string') {
      updates.push('platform = ?');
      values.push(normalizePlatform(body.platform));
    }
    if (body.place || body.country) {
      const resolved = await resolveOrCreatePlace(db, {
        precision: body.precision ?? body.place?.precision,
        place: body.place,
        city: body.city,
        county: body.county,
        state: body.state,
        country: body.country,
      });
      if (!resolved) {
        return c.json({ error: 'Could not resolve updated location' }, 400);
      }
      updates.push('place_key = ?');
      values.push(resolved.placeKey);
    }

    if (updates.length === 0) {
      return c.json({ error: 'No valid fields to update' }, 400);
    }

    values.push(id, auth.streamer.id);
    await db.run(
      `UPDATE submissions SET ${updates.join(', ')} WHERE id = ? AND streamer_id = ?`,
      values,
    );
    await db.run(`UPDATE streamers SET updated_at = ? WHERE id = ?`, [
      now,
      auth.streamer.id,
    ]);

    return c.json({ ok: true });
  });

  // Bulk approve / reject
  app.post('/api/admin/:slug/submissions/bulk', async (c) => {
    const db = getDb(c);
    const auth = await authorizeStreamerAccess(c, db, c.req.param('slug'));
    if (!auth.ok) return c.json({ error: auth.error }, auth.status);

    const body = (await c.req.json().catch(() => null)) as {
      ids?: string[];
      status?: string;
    } | null;
    if (
      !body ||
      !Array.isArray(body.ids) ||
      body.ids.length === 0 ||
      !body.status ||
      !VALID_STATUSES.has(body.status as SubmissionStatus)
    ) {
      return c.json({ error: 'Provide ids[] and valid status' }, 400);
    }

    const now = new Date().toISOString();
    const safeIds = body.ids.slice(0, 200).filter((v) => typeof v === 'string');
    if (safeIds.length === 0) return c.json({ ok: true, updated: 0 });

    const placeholders = safeIds.map(() => '?').join(', ');
    const res = await db.run(
      `UPDATE submissions
       SET status = ?, reviewed_at = ?, reviewed_by = ?
       WHERE streamer_id = ? AND id IN (${placeholders})`,
      [body.status, now, auth.session.actorLabel, auth.streamer.id, ...safeIds],
    );
    await db.run(`UPDATE streamers SET updated_at = ? WHERE id = ?`, [
      now,
      auth.streamer.id,
    ]);
    return c.json({ ok: true, updated: res.changes });
  });

  app.delete('/api/admin/:slug/submissions/:id', async (c) => {
    const db = getDb(c);
    const auth = await authorizeStreamerAccess(c, db, c.req.param('slug'));
    if (!auth.ok) return c.json({ error: auth.error }, auth.status);

    const id = c.req.param('id');
    const res = await db.run(
      `DELETE FROM submissions WHERE id = ? AND streamer_id = ?`,
      [id, auth.streamer.id],
    );
    if (res.changes === 0) {
      return c.json({ error: 'Submission not found' }, 404);
    }
    await db.run(`UPDATE streamers SET updated_at = ? WHERE id = ?`, [
      new Date().toISOString(),
      auth.streamer.id,
    ]);
    return c.json({ ok: true });
  });

  // Physical wall-map pin checklist (always includes viewer names for streamer & mods)
  app.get('/api/admin/:slug/physical-pins', async (c) => {
    const db = getDb(c);
    const auth = await authorizeStreamerAccess(c, db, c.req.param('slug'));
    if (!auth.ok) return c.json({ error: auth.error }, auth.status);

    const theme = parseThemeJson(auth.streamer.theme_json);
    const approvedRows = await fetchApprovedPlaceRows(db, auth.streamer.id);
    const { places } = aggregatePlaces(approvedRows, true);

    const savedPins = await db.all<PhysicalPinDbRow>(
      `SELECT place_key, pinned_count, pin_note, pinned_at
       FROM physical_pins WHERE streamer_id = ?`,
      [auth.streamer.id],
    );
    const pinByKey = new Map(savedPins.map((p) => [p.place_key, p]));

    const rows: PhysicalPinRow[] = places.map((agg) => {
      const saved = pinByKey.get(agg.place.placeKey);
      const pinnedCount = saved ? Number(saved.pinned_count) : 0;
      const currentTier = resolveTier(agg.count, theme.tiers).tier;
      const pinnedTier =
        pinnedCount > 0 ? resolveTier(pinnedCount, theme.tiers).tier : null;
      const pinStatus = computePhysicalPinStatus(agg.count, pinnedCount, theme);
      return {
        place: agg.place,
        approvedCount: agg.count,
        pinnedCount,
        pinNote: saved?.pin_note ?? '',
        pinnedAt: saved?.pinned_at ?? null,
        currentTier,
        pinnedTier,
        pinStatus,
        viewers: agg.viewers,
      };
    });

    // Sort by Country -> State -> County -> City -> Label
    rows.sort((a, b) => {
      const cmpC = a.place.country.localeCompare(b.place.country);
      if (cmpC !== 0) return cmpC;
      const cmpS = (a.place.state || '').localeCompare(b.place.state || '');
      if (cmpS !== 0) return cmpS;
      const cmpCo = (a.place.county || '').localeCompare(b.place.county || '');
      if (cmpCo !== 0) return cmpCo;
      const cmpCity = (a.place.city || '').localeCompare(b.place.city || '');
      if (cmpCity !== 0) return cmpCity;
      return a.place.displayLabel.localeCompare(b.place.displayLabel);
    });

    return c.json({ pins: rows, theme });
  });

  app.put('/api/admin/:slug/physical-pins/:placeKey', async (c) => {
    const db = getDb(c);
    const auth = await authorizeStreamerAccess(c, db, c.req.param('slug'));
    if (!auth.ok) return c.json({ error: auth.error }, auth.status);

    const placeKey = decodeURIComponent(c.req.param('placeKey'));
    const body = (await c.req.json().catch(() => null)) as {
      pinnedCount?: number;
      pinNote?: string;
    } | null;
    if (!body || typeof body.pinnedCount !== 'number' || body.pinnedCount < 0) {
      return c.json({ error: 'Valid pinnedCount >= 0 is required' }, 400);
    }

    const pinnedCount = Math.floor(body.pinnedCount);
    const pinNote = (body.pinNote ?? '').trim().slice(0, 120);
    const pinnedAt = pinnedCount > 0 ? new Date().toISOString() : null;

    await db.run(
      `INSERT INTO physical_pins (streamer_id, place_key, pinned_count, pin_note, pinned_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(streamer_id, place_key) DO UPDATE SET
         pinned_count = excluded.pinned_count,
         pin_note = excluded.pin_note,
         pinned_at = excluded.pinned_at`,
      [auth.streamer.id, placeKey, pinnedCount, pinNote, pinnedAt],
    );

    return c.json({ ok: true, pinnedCount, pinnedAt });
  });

  // CSV Export of physical map checklist
  app.get('/api/admin/:slug/export.csv', async (c) => {
    const db = getDb(c);
    const auth = await authorizeStreamerAccess(c, db, c.req.param('slug'));
    if (!auth.ok) return c.json({ error: auth.error }, auth.status);

    const theme = parseThemeJson(auth.streamer.theme_json);
    const approvedRows = await fetchApprovedPlaceRows(db, auth.streamer.id);
    const { places } = aggregatePlaces(approvedRows, true);
    const savedPins = await db.all<PhysicalPinDbRow>(
      `SELECT place_key, pinned_count, pin_note FROM physical_pins WHERE streamer_id = ?`,
      [auth.streamer.id],
    );
    const pinByKey = new Map(savedPins.map((p) => [p.place_key, p]));

    places.sort((a, b) => {
      const cmpC = a.place.country.localeCompare(b.place.country);
      if (cmpC !== 0) return cmpC;
      const cmpS = (a.place.state || '').localeCompare(b.place.state || '');
      if (cmpS !== 0) return cmpS;
      const cmpCo = (a.place.county || '').localeCompare(b.place.county || '');
      if (cmpCo !== 0) return cmpCo;
      return a.place.displayLabel.localeCompare(b.place.displayLabel);
    });

    const lines: string[] = [
      [
        'Precision',
        'Country',
        'State/Region',
        'County/District',
        'City',
        'Approved Viewers',
        'Physical Pinned Count',
        'Checklist Status',
        'Recommended Pin Tier',
        'Tier Color',
        'Viewers',
        'Notes',
      ]
        .map(escapeCsvCell)
        .join(','),
    ];

    for (const agg of places) {
      const saved = pinByKey.get(agg.place.placeKey);
      const pinnedCount = saved ? Number(saved.pinned_count) : 0;
      const status = computePhysicalPinStatus(agg.count, pinnedCount, theme);
      const tier = resolveTier(agg.count, theme.tiers).tier;
      const viewerSummary = agg.viewers
        .map((v: PublicViewerEntry) => `${v.name} (${v.platform})`)
        .join('; ');
      lines.push(
        [
          agg.place.precision,
          agg.place.country,
          agg.place.state || agg.place.stateCode,
          agg.place.county,
          agg.place.city,
          agg.count,
          pinnedCount,
          status,
          tier.label,
          tier.color,
          viewerSummary,
          saved?.pin_note ?? '',
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }

    return new Response(lines.join('\r\n'), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${auth.streamer.slug}-physical-pins.csv"`,
      },
    });
  });

  // Owner-only settings & theme customization
  app.patch('/api/admin/:slug/settings', async (c) => {
    const db = getDb(c);
    const auth = await authorizeStreamerAccess(c, db, c.req.param('slug'));
    if (!auth.ok) return c.json({ error: auth.error }, auth.status);
    if (auth.role !== 'owner') {
      return c.json({ error: 'Only the channel owner can edit map settings' }, 403);
    }

    const body = (await c.req.json().catch(() => null)) as {
      mapTitle?: string;
      slug?: string;
      privacyMode?: boolean;
      requireApproval?: boolean;
      submissionsOpen?: boolean;
      physicalMapEnabled?: boolean;
      theme?: unknown;
    } | null;
    if (!body) return c.json({ error: 'Invalid JSON body' }, 400);

    const updates: string[] = [];
    const values: Array<string | number> = [];

    if (typeof body.mapTitle === 'string' && body.mapTitle.trim().length > 0) {
      updates.push('map_title = ?');
      values.push(body.mapTitle.trim().slice(0, 80));
    }

    let nextSlug = auth.streamer.slug;
    if (typeof body.slug === 'string') {
      const candidate = body.slug.trim().toLowerCase();
      if (!SLUG_RE.test(candidate)) {
        return c.json(
          { error: 'Slug must be 3-40 lowercase letters, numbers, hyphens, or underscores' },
          400,
        );
      }
      if (candidate !== auth.streamer.slug) {
        const conflict = await db.first(
          `SELECT id FROM streamers WHERE slug = ? AND id != ?`,
          [candidate, auth.streamer.id],
        );
        if (conflict) {
          return c.json({ error: 'That URL slug is already taken' }, 409);
        }
        updates.push('slug = ?');
        values.push(candidate);
        nextSlug = candidate;
      }
    }

    if (typeof body.privacyMode === 'boolean') {
      updates.push('privacy_mode = ?');
      values.push(body.privacyMode ? 1 : 0);
    }
    if (typeof body.requireApproval === 'boolean') {
      updates.push('require_approval = ?');
      values.push(body.requireApproval ? 1 : 0);
    }
    if (typeof body.submissionsOpen === 'boolean') {
      updates.push('submissions_open = ?');
      values.push(body.submissionsOpen ? 1 : 0);
    }
    if (typeof body.physicalMapEnabled === 'boolean') {
      updates.push('physical_map_enabled = ?');
      values.push(body.physicalMapEnabled ? 1 : 0);
    }
    if (body.theme !== undefined) {
      const cleanTheme = sanitizeTheme(body.theme);
      updates.push('theme_json = ?');
      values.push(JSON.stringify(cleanTheme));
    }

    if (updates.length > 0) {
      const now = new Date().toISOString();
      updates.push('updated_at = ?');
      values.push(now, auth.streamer.id);
      await db.run(
        `UPDATE streamers SET ${updates.join(', ')} WHERE id = ?`,
        values,
      );
    }

    return c.json({ ok: true, slug: nextSlug });
  });

  // Owner-only moderator management
  app.post('/api/admin/:slug/moderators', async (c) => {
    const db = getDb(c);
    const auth = await authorizeStreamerAccess(c, db, c.req.param('slug'));
    if (!auth.ok) return c.json({ error: auth.error }, auth.status);
    if (auth.role !== 'owner') {
      return c.json({ error: 'Only the channel owner can manage moderators' }, 403);
    }

    const body = (await c.req.json().catch(() => null)) as {
      provider?: string;
      handle?: string;
    } | null;
    const provider: AuthProvider = normalizeAuthProvider(body?.provider) ?? 'twitch';
    const handle = normalizeHandle(body?.handle ?? '');
    if (handle.length < 2 || handle.length > 40) {
      return c.json({ error: 'Enter a valid platform username/handle' }, 400);
    }
    const isOwnerIdentity = auth.session.identities.some(
      (id) => id.provider === provider && id.handle.toLowerCase() === handle,
    );
    if (isOwnerIdentity) {
      return c.json({ error: 'Channel owner already has full access' }, 400);
    }

    await db.run(
      `INSERT INTO moderators (streamer_id, provider, handle, added_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(streamer_id, provider, handle) DO NOTHING`,
      [auth.streamer.id, provider, handle, new Date().toISOString()],
    );
    return c.json({ ok: true, provider, handle }, 201);
  });

  app.delete('/api/admin/:slug/moderators/:provider/:handle', async (c) => {
    const db = getDb(c);
    const auth = await authorizeStreamerAccess(c, db, c.req.param('slug'));
    if (!auth.ok) return c.json({ error: auth.error }, auth.status);
    if (auth.role !== 'owner') {
      return c.json({ error: 'Only the channel owner can manage moderators' }, 403);
    }

    const provider = normalizeAuthProvider(c.req.param('provider')) ?? 'twitch';
    const handle = normalizeHandle(c.req.param('handle'));
    await db.run(
      `DELETE FROM moderators WHERE streamer_id = ? AND provider = ? AND handle = ?`,
      [auth.streamer.id, provider, handle],
    );
    return c.json({ ok: true });
  });

  // Owner-only custom domain management
  app.put('/api/admin/:slug/custom-domain', async (c) => {
    const db = getDb(c);
    const env = getEnv(c);
    const auth = await authorizeStreamerAccess(c, db, c.req.param('slug'));
    if (!auth.ok) return c.json({ error: auth.error }, auth.status);
    if (auth.role !== 'owner') {
      return c.json({ error: 'Only the channel owner can manage custom domains' }, 403);
    }

    const body = (await c.req.json().catch(() => null)) as { domain?: string } | null;
    const rawDomain = (body?.domain ?? '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '');

    if (!rawDomain || !HOSTNAME_RE.test(rawDomain)) {
      return c.json(
        { error: 'Enter a valid hostname like map.yourchannel.com or cozy.localhost' },
        400,
      );
    }

    const conflict = await db.first(
      `SELECT id FROM streamers WHERE custom_domain = ? AND id != ?`,
      [rawDomain, auth.streamer.id],
    );
    if (conflict) {
      return c.json({ error: 'That custom domain is already claimed by another streamer' }, 409);
    }

    if (
      auth.streamer.cf_hostname_id &&
      auth.streamer.custom_domain !== rawDomain
    ) {
      await deleteCustomHostname(env, auth.streamer.cf_hostname_id);
    }

    let cfResult;
    try {
      cfResult = await provisionCustomHostname(env, rawDomain);
    } catch (err) {
      return c.json(
        {
          error:
            err instanceof Error
              ? `Cloudflare provisioning failed: ${err.message}`
              : 'Cloudflare provisioning failed',
        },
        502,
      );
    }

    await db.run(
      `UPDATE streamers
       SET custom_domain = ?, cf_hostname_id = ?, custom_domain_status = ?,
           custom_domain_txt_name = ?, custom_domain_txt_value = ?, updated_at = ?
       WHERE id = ?`,
      [
        rawDomain,
        cfResult.cfHostnameId,
        cfResult.status,
        cfResult.txtName,
        cfResult.txtValue,
        new Date().toISOString(),
        auth.streamer.id,
      ],
    );

    return c.json({
      domain: rawDomain,
      cfHostnameId: cfResult.cfHostnameId,
      status: cfResult.status,
      cnameTarget: env.CNAME_TARGET || 'maps.yourdomain.com',
      txtName: cfResult.txtName,
      txtValue: cfResult.txtValue,
      mode: cfResult.mode,
    });
  });

  app.get('/api/admin/:slug/custom-domain/status', async (c) => {
    const db = getDb(c);
    const env = getEnv(c);
    const auth = await authorizeStreamerAccess(c, db, c.req.param('slug'));
    if (!auth.ok) return c.json({ error: auth.error }, auth.status);

    if (!auth.streamer.custom_domain) {
      return c.json({ status: 'none', domain: null });
    }

    const latest = await getCustomHostnameStatus(env, auth.streamer.cf_hostname_id);
    await db.run(
      `UPDATE streamers
       SET custom_domain_status = ?, custom_domain_txt_name = COALESCE(?, custom_domain_txt_name),
           custom_domain_txt_value = COALESCE(?, custom_domain_txt_value)
       WHERE id = ?`,
      [latest.status, latest.txtName, latest.txtValue, auth.streamer.id],
    );

    return c.json({
      domain: auth.streamer.custom_domain,
      cfHostnameId: latest.cfHostnameId,
      status: latest.status,
      cnameTarget: env.CNAME_TARGET || 'maps.yourdomain.com',
      txtName: latest.txtName ?? auth.streamer.custom_domain_txt_name,
      txtValue: latest.txtValue ?? auth.streamer.custom_domain_txt_value,
      mode: latest.mode,
    });
  });

  app.delete('/api/admin/:slug/custom-domain', async (c) => {
    const db = getDb(c);
    const env = getEnv(c);
    const auth = await authorizeStreamerAccess(c, db, c.req.param('slug'));
    if (!auth.ok) return c.json({ error: auth.error }, auth.status);
    if (auth.role !== 'owner') {
      return c.json({ error: 'Only the channel owner can remove custom domains' }, 403);
    }

    await deleteCustomHostname(env, auth.streamer.cf_hostname_id);
    await db.run(
      `UPDATE streamers
       SET custom_domain = NULL, cf_hostname_id = NULL, custom_domain_status = 'none',
           custom_domain_txt_name = NULL, custom_domain_txt_value = NULL, updated_at = ?
       WHERE id = ?`,
      [new Date().toISOString(), auth.streamer.id],
    );

    return c.json({ ok: true });
  });

  return app;
}
