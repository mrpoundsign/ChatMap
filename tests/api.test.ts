import { describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.js';
import { NodeSqliteAdapter } from '../src/server/db-node.js';
import type { AppEnv } from '../src/server/env.js';
import type {
  AdminAnalyticsPayload,
  AdminOverviewPayload,
  AuthSessionInfo,
  PhysicalPinRow,
  PlaceRecord,
  PublicMapPayload,
  TenantResolution,
  ViewerRegistrationInfo,
} from '../src/shared/types.js';

function createTestHarness(envOverrides: Partial<AppEnv> = {}) {
  const db = NodeSqliteAdapter.openWithDefaultMigration(':memory:');
  const env: AppEnv = {
    DEV_AUTH: 'true',
    SESSION_SECRET: 'test-secret-for-vitest',
    APP_BASE_URL: 'http://localhost:8787',
    CNAME_TARGET: 'maps.example.com',
    ...envOverrides,
  };
  const app = createApp(
    () => db,
    () => env,
  );
  return { db, app };
}

function extractSessionCookie(res: Response): string {
  const raw = res.headers.get('set-cookie') ?? '';
  const match = raw.match(/chatmap_session=[^;]+/);
  return match ? match[0] : '';
}

describe('ChatMap API', () => {
  it('blocks dev-login when DEV_AUTH is disabled', async () => {
    const { app, db } = createTestHarness({ DEV_AUTH: 'false' });
    const res = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'cozy_stream' }),
    });
    expect(res.status).toBe(403);
    db.close();
  });

  it('enforces approval queue, privacy mode, Discord moderator permissions, and physical pin deltas', async () => {
    const { app, db } = createTestHarness();

    // 1. Owner logs in with Discord
    const ownerLogin = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'cozy_stream',
        displayName: 'CozyStreamer',
      }),
    });
    expect(ownerLogin.status).toBe(200);
    const ownerCookie = extractSessionCookie(ownerLogin);
    expect(ownerCookie).toContain('chatmap_session=');

    // 2. Owner adds a Discord moderator and enables privacy mode + custom color tier
    const addModRes = await app.request('/api/admin/cozy_stream/moderators', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ discordUsername: 'cozy_mod' }),
    });
    expect(addModRes.status).toBe(201);

    const settingsRes = await app.request('/api/admin/cozy_stream/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        privacyMode: true,
        requireApproval: true,
        physicalMapEnabled: true,
        maxPrecision: 'city',
        theme: {
          oceanColor: '#112233',
          landColor: '#445566',
          tiers: [
            { minCount: 1, label: '1 viewer', color: '#38bdf8' },
            { minCount: 2, label: '2+ viewers', color: '#f43f5e' },
          ],
        },
      }),
    });
    expect(settingsRes.status).toBe(200);

    // 3. Viewer submits a public pin for Austin, TX
    const sub1 = await app.request('/api/maps/cozy_stream/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        visibility: 'public',
        viewerName: 'alice_tv',
        platform: 'twitch',
        city: 'Austin',
        state: 'TX',
        country: 'United States',
      }),
    });
    expect(sub1.status).toBe(201);
    const sub1Json = (await sub1.json()) as { id: string; status: string };
    expect(sub1Json.status).toBe('pending');

    // Public map should still show 0 viewers before approval
    const publicBefore = (await (
      await app.request('/api/maps/cozy_stream')
    ).json()) as PublicMapPayload;
    expect(publicBefore.totals.viewers).toBe(0);
    expect(publicBefore.theme.oceanColor).toBe('#112233');

    // 4. Discord Moderator logs in; mod can approve pins but gets 403 on owner settings
    const modLogin = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'cozy_mod' }),
    });
    const modCookie = extractSessionCookie(modLogin);

    const modForbidden = await app.request('/api/admin/cozy_stream/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: modCookie },
      body: JSON.stringify({ mapTitle: 'Hacked' }),
    });
    expect(modForbidden.status).toBe(403);

    const approve1 = await app.request(
      `/api/admin/cozy_stream/submissions/${sub1Json.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: modCookie },
        body: JSON.stringify({ status: 'approved' }),
      },
    );
    expect(approve1.status).toBe(200);

    // 5. Public map now shows 1 viewer in Austin, but hides viewer names due to privacyMode
    const publicAfter = (await (
      await app.request('/api/maps/cozy_stream')
    ).json()) as PublicMapPayload;
    expect(publicAfter.totals.viewers).toBe(1);
    expect(publicAfter.places[0]!.viewers).toEqual([]);

    // 6. Physical pin checklist ALWAYS shows viewer names to owner/mod, starting as 'unpinned'
    const pins1 = (await (
      await app.request('/api/admin/cozy_stream/physical-pins', {
        headers: { Cookie: modCookie },
      })
    ).json()) as { pins: PhysicalPinRow[] };
    expect(pins1.pins).toHaveLength(1);
    expect(pins1.pins[0]!.pinStatus).toBe('unpinned');
    expect(pins1.pins[0]!.viewers[0]!.name).toBe('alice_tv');

    // Mark Austin pinned (1) -> synced (also verify formula-injection note escaping in CSV)
    await app.request(
      `/api/admin/cozy_stream/physical-pins/${encodeURIComponent('us:tx:austin')}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: modCookie },
        body: JSON.stringify({ pinnedCount: 1, pinNote: '=SUM(1,1)' }),
      },
    );

    const pins2 = (await (
      await app.request('/api/admin/cozy_stream/physical-pins', {
        headers: { Cookie: modCookie },
      })
    ).json()) as { pins: PhysicalPinRow[] };
    expect(pins2.pins[0]!.pinStatus).toBe('synced');

    // Second public viewer joins Austin & gets approved -> crosses tier 1 -> 2 -> 'color_changed'
    const sub2 = await app.request('/api/maps/cozy_stream/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        visibility: 'public',
        viewerName: 'bob_yt',
        platform: 'youtube',
        city: 'Austin',
        state: 'Texas',
        country: 'USA',
      }),
    });
    const sub2Json = (await sub2.json()) as { id: string };
    await app.request(`/api/admin/cozy_stream/submissions/${sub2Json.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: modCookie },
      body: JSON.stringify({ status: 'approved' }),
    });

    const pins3 = (await (
      await app.request('/api/admin/cozy_stream/physical-pins', {
        headers: { Cookie: modCookie },
      })
    ).json()) as { pins: PhysicalPinRow[] };
    expect(pins3.pins[0]!.approvedCount).toBe(2);
    expect(pins3.pins[0]!.pinStatus).toBe('color_changed');

    // 7. CSV export escapes spreadsheet formula prefixes safely
    const csvRes = await app.request('/api/admin/cozy_stream/export.csv', {
      headers: { Cookie: ownerCookie },
    });
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain('Austin');
    expect(csvText).toContain("'=SUM(1,1)");
    expect(csvText).not.toContain('"=SUM(1,1)');

    db.close();
  });

  it('supports Discord OAuth2 + PKCE routes and 1-click Mod Invite Links', async () => {
    // 1. Returns 501 when Discord credentials are missing
    const unconfigured = createTestHarness();
    const unconfiguredRes = await unconfigured.app.request('/api/auth/discord');
    expect(unconfiguredRes.status).toBe(501);
    unconfigured.db.close();

    // 2. Redirects to Discord OAuth2 authorize endpoint with PKCE S256 when configured
    const { app, db } = createTestHarness({
      DISCORD_CLIENT_ID: 'discord-client-123',
      DISCORD_CLIENT_SECRET: 'discord-secret-456',
    });

    const authStart = await app.request('/api/auth/discord');
    expect(authStart.status).toBe(302);
    const location = authStart.headers.get('location') ?? '';
    const authUrl = new URL(location);
    expect(authUrl.origin + authUrl.pathname).toBe('https://discord.com/oauth2/authorize');
    expect(authUrl.searchParams.get('client_id')).toBe('discord-client-123');
    expect(authUrl.searchParams.get('response_type')).toBe('code');
    expect(authUrl.searchParams.get('scope')).toBe('identify email');
    expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authUrl.searchParams.get('code_challenge')).toBeTruthy();
    expect(authUrl.searchParams.get('redirect_uri')).toBe(
      'http://localhost:8787/api/auth/discord/callback',
    );

    const originalFetch = globalThis.fetch;
    try {
      // 2a. Rejects unverified Discord accounts (no session cookie created)
      const unverifiedState = authUrl.searchParams.get('state')!;
      globalThis.fetch = async (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url === 'https://discord.com/api/oauth2/token') {
          return new Response(JSON.stringify({ access_token: 'tok-unverified' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url === 'https://discord.com/api/v10/users/@me') {
          return new Response(
            JSON.stringify({
              id: '900001',
              username: 'unverified_user',
              global_name: 'UnverifiedUser',
              verified: false,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return originalFetch(input);
      };

      const unverifiedCb = await app.request(
        `/api/auth/discord/callback?code=code-1&state=${encodeURIComponent(unverifiedState)}`,
      );
      expect(unverifiedCb.status).toBe(403);
      expect(await unverifiedCb.text()).toContain('verified email');
      expect(unverifiedCb.headers.get('set-cookie') ?? '').not.toContain('chatmap_session=');

      // 2b. Allows verified Discord accounts and issues session cookie
      const verifiedStart = await app.request('/api/auth/discord');
      expect(verifiedStart.status).toBe(302);
      const verifiedState = new URL(verifiedStart.headers.get('location')!).searchParams.get('state')!;
      globalThis.fetch = async (input) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if (url === 'https://discord.com/api/oauth2/token') {
          return new Response(JSON.stringify({ access_token: 'tok-verified' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url === 'https://discord.com/api/v10/users/@me') {
          return new Response(
            JSON.stringify({
              id: '900002',
              username: 'verified_creator',
              global_name: 'VerifiedCreator',
              verified: true,
              email: 'creator@example.com',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return originalFetch(input);
      };

      const verifiedCb = await app.request(
        `/api/auth/discord/callback?code=code-2&state=${encodeURIComponent(verifiedState)}`,
      );
      expect(verifiedCb.status).toBe(302);
      expect(verifiedCb.headers.get('location')).toBe('/m/verified_creator/admin');
      expect(extractSessionCookie(verifiedCb)).toContain('chatmap_session=');
    } finally {
      globalThis.fetch = originalFetch;
    }

    // 3. 1-click Mod Invite Link grants moderator access and cannot be reused
    const ownerLogin = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'invite_owner' }),
    });
    const ownerCookie = extractSessionCookie(ownerLogin);

    const inviteRes = await app.request('/api/admin/invite_owner/mod-invites', {
      method: 'POST',
      headers: { Cookie: ownerCookie },
    });
    expect(inviteRes.status).toBe(201);
    const inviteJson = (await inviteRes.json()) as { token: string; inviteUrl: string };
    expect(inviteJson.inviteUrl).toBe(`http://localhost:8787/invite/${inviteJson.token}`);

    const previewRes = await app.request(`/api/invites/${inviteJson.token}`);
    expect(previewRes.status).toBe(200);
    const previewJson = (await previewRes.json()) as { slug: string; valid: boolean };
    expect(previewJson.valid).toBe(true);
    expect(previewJson.slug).toBe('invite_owner');

    const modLogin = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'invited_mod', createMap: false }),
    });
    const modCookie = extractSessionCookie(modLogin);

    const acceptRes = await app.request(`/api/invites/${inviteJson.token}/accept`, {
      method: 'POST',
      headers: { Cookie: modCookie },
    });
    expect(acceptRes.status).toBe(200);
    const acceptJson = (await acceptRes.json()) as { slug: string; role: string };
    expect(acceptJson.slug).toBe('invite_owner');
    expect(acceptJson.role).toBe('moderator');

    const meMod = (await (
      await app.request('/api/auth/me', { headers: { Cookie: modCookie } })
    ).json()) as AuthSessionInfo;
    expect(meMod.accessibleMaps.some((m) => m.slug === 'invite_owner' && m.role === 'moderator')).toBe(
      true,
    );

    // Reusing the same invite returns 410 Gone
    const reuseRes = await app.request(`/api/invites/${inviteJson.token}`);
    expect(reuseRes.status).toBe(410);

    // 4. Kick viewer submissions still increment totals.platforms.kick cleanly
    await app.request('/api/admin/invite_owner/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ requireApproval: false }),
    });
    const kickSub = await app.request('/api/maps/invite_owner/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.55' },
      body: JSON.stringify({
        viewerName: 'kick_viewer',
        platform: 'kick',
        city: 'Denver',
        state: 'CO',
        country: 'US',
      }),
    });
    expect(kickSub.status).toBe(201);
    const publicMap = (await (
      await app.request('/api/maps/invite_owner')
    ).json()) as PublicMapPayload;
    expect(publicMap.totals.platforms.kick).toBe(1);

    db.close();
  });

  it('resolves custom domains to the owning streamer and isolates other streamers', async () => {
    const { app, db } = createTestHarness();

    const ownerLogin = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'cozy_stream' }),
    });
    const ownerCookie = extractSessionCookie(ownerLogin);

    const otherLogin = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'other_streamer' }),
    });
    const otherCookie = extractSessionCookie(otherLogin);

    // Other streamer cannot access cozy_stream admin
    const crossCheck = await app.request('/api/admin/cozy_stream/overview', {
      headers: { Cookie: otherCookie },
    });
    expect(crossCheck.status).toBe(403);

    // Owner configures custom domain cozy.localhost
    const domainRes = await app.request('/api/admin/cozy_stream/custom-domain', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ domain: 'cozy.localhost' }),
    });
    expect(domainRes.status).toBe(200);

    // Tenant endpoint resolves Host: cozy.localhost:5173
    const tenantRes = await app.request('/api/tenant', {
      headers: { Host: 'cozy.localhost:5173' },
    });
    const tenant = (await tenantRes.json()) as TenantResolution;
    expect(tenant.isCustomDomain).toBe(true);
    expect(tenant.slug).toBe('cozy_stream');
    expect(tenant.primaryBaseUrl).toBe('http://localhost:8787');

    // Unmapped host returns isCustomDomain: false
    const plainTenant = (await (
      await app.request('/api/tenant', { headers: { Host: 'localhost:5173' } })
    ).json()) as TenantResolution;
    expect(plainTenant.isCustomDomain).toBe(false);

    // Overview reflects custom domain in manual mode and physicalMapEnabled defaults to false
    const overview = (await (
      await app.request('/api/admin/cozy_stream/overview', {
        headers: { Cookie: ownerCookie },
      })
    ).json()) as AdminOverviewPayload;
    expect(overview.customDomain.domain).toBe('cozy.localhost');
    expect(overview.customDomain.mode).toBe('manual');
    expect(overview.streamer.physicalMapEnabled).toBe(false);

    // Owner can opt in to physicalMapEnabled
    await app.request('/api/admin/cozy_stream/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ physicalMapEnabled: true }),
    });
    const updatedOverview = (await (
      await app.request('/api/admin/cozy_stream/overview', {
        headers: { Cookie: ownerCookie },
      })
    ).json()) as AdminOverviewPayload;
    expect(updatedOverview.streamer.physicalMapEnabled).toBe(true);

    db.close();
  });

  it('rate limits repeated submissions from the same IP', async () => {
    const { app, db } = createTestHarness();
    await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'cozy_stream' }),
    });

    for (let i = 0; i < 5; i++) {
      const res = await app.request('/api/maps/cozy_stream/submissions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'cf-connecting-ip': '203.0.113.42',
        },
        body: JSON.stringify({
          city: 'Seattle',
          state: 'WA',
          country: 'US',
          viewerName: `v${i}`,
        }),
      });
      expect(res.status).toBe(201);
    }

    const blocked = await app.request('/api/maps/cozy_stream/submissions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'cf-connecting-ip': '203.0.113.42',
      },
      body: JSON.stringify({
        city: 'Seattle',
        state: 'WA',
        country: 'US',
        viewerName: 'v6',
      }),
    });
    expect(blocked.status).toBe(429);

    db.close();
  });

  it('supports city, county, state, and country precision levels with privacy stripping', async () => {
    const { app, db } = createTestHarness();

    const ownerLogin = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'cozy_stream' }),
    });
    const ownerCookie = extractSessionCookie(ownerLogin);

    await app.request('/api/admin/cozy_stream/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ requireApproval: false, maxPrecision: 'city' }),
    });

    const subCounty = await app.request('/api/maps/cozy_stream/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.1' },
      body: JSON.stringify({
        precision: 'county',
        county: 'King County',
        state: 'WA',
        country: 'US',
        city: 'Seattle',
      }),
    });
    expect(subCounty.status).toBe(201);
    const countyPlace = ((await subCounty.json()) as { place: PlaceRecord }).place;
    expect(countyPlace.precision).toBe('county');
    expect(countyPlace.city).toBe('');
    expect(countyPlace.county).toBe('King County');
    expect(countyPlace.placeKey).toBe('county:us:wa:king-county');

    const subState = await app.request('/api/maps/cozy_stream/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.2' },
      body: JSON.stringify({
        precision: 'state',
        state: 'Texas',
        country: 'USA',
        county: 'Travis County',
        city: 'Austin',
      }),
    });
    expect(subState.status).toBe(201);
    const statePlace = ((await subState.json()) as { place: PlaceRecord }).place;
    expect(statePlace.precision).toBe('state');
    expect(statePlace.city).toBe('');
    expect(statePlace.county).toBe('');
    expect(statePlace.stateCode).toBe('TX');
    expect(statePlace.placeKey).toBe('state:us:tx');

    const subCountry = await app.request('/api/maps/cozy_stream/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.3' },
      body: JSON.stringify({
        precision: 'country',
        country: 'Japan',
        state: 'Tokyo',
        city: 'Tokyo',
      }),
    });
    expect(subCountry.status).toBe(201);
    const countryPlace = ((await subCountry.json()) as { place: PlaceRecord }).place;
    expect(countryPlace.precision).toBe('country');
    expect(countryPlace.state).toBe('');
    expect(countryPlace.city).toBe('');
    expect(countryPlace.countryCode).toBe('JP');
    expect(countryPlace.placeKey).toBe('country:jp');

    const geoCountries = (await (
      await app.request('/api/geocode?q=Jap&precision=country')
    ).json()) as { results: PlaceRecord[] };
    expect(geoCountries.results.some((r) => r.precision === 'country' && r.countryCode === 'JP')).toBe(true);

    const publicMap = (await (
      await app.request('/api/maps/cozy_stream')
    ).json()) as PublicMapPayload;
    expect(publicMap.totals.viewers).toBe(3);
    expect(publicMap.countryCounts.US).toBe(2);
    expect(publicMap.countryCounts.JP).toBe(1);
    expect(publicMap.stateCounts.WA).toBe(1);
    expect(publicMap.stateCounts.TX).toBe(1);

    const csvText = await (
      await app.request('/api/admin/cozy_stream/export.csv', {
        headers: { Cookie: ownerCookie },
      })
    ).text();
    expect(csvText).toContain('"Precision"');
    expect(csvText).toContain('"County/District"');
    expect(csvText).toContain('"King County"');

    db.close();
  });

  it('allows updating user account profile and creating a personal map from /account', async () => {
    const { app, db } = createTestHarness();

    // Sign in without creating a map initially (simulates a moderator-only user)
    const loginRes = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'only_mod',
        displayName: 'Mod One',
        createMap: false,
      }),
    });
    expect(loginRes.status).toBe(200);
    const cookie = extractSessionCookie(loginRes);

    // Update account display name
    const patchRes = await app.request('/api/account', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ displayName: 'Creator One' }),
    });
    expect(patchRes.status).toBe(200);

    const meBefore = (await (
      await app.request('/api/auth/me', { headers: { Cookie: cookie } })
    ).json()) as AuthSessionInfo;
    expect(meBefore.user?.displayName).toBe('Creator One');
    expect(meBefore.accessibleMaps).toHaveLength(0);

    // Create personal viewer map from account page endpoint
    const createRes = await app.request('/api/account/map', {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    expect(createRes.status).toBe(201);
    const createJson = (await createRes.json()) as { ok: boolean; slug: string };
    expect(createJson.slug).toBe('only_mod');

    const meAfter = (await (
      await app.request('/api/auth/me', { headers: { Cookie: cookie } })
    ).json()) as AuthSessionInfo;
    expect(meAfter.accessibleMaps).toHaveLength(1);
    expect(meAfter.accessibleMaps[0]!.role).toBe('owner');

    db.close();
  });

  it('enforces privacy tiers, default maxPrecision state cap, self-service edit/delete, and live web check-in', async () => {
    const { app, db } = createTestHarness();

    const ownerLogin = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'nana_test' }),
    });
    const ownerCookie = extractSessionCookie(ownerLogin);

    // Verify new map defaults to maxPrecision='city' (City optional), then cap to 'state'
    const ov = (await (
      await app.request('/api/admin/nana_test/overview', { headers: { Cookie: ownerCookie } })
    ).json()) as AdminOverviewPayload;
    expect(ov.streamer.maxPrecision).toBe('city');

    await app.request('/api/admin/nana_test/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ maxPrecision: 'state' }),
    });

    // Start live stream check-in session
    const startRes = await app.request('/api/admin/nana_test/sessions/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ title: 'Evening Chill' }),
    });
    expect(startRes.status).toBe(201);

    // 1. Anonymous submission (with city supplied) is clamped to state & auto-approved
    const anonRes = await app.request('/api/maps/nana_test/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.10' },
      body: JSON.stringify({
        visibility: 'anonymous',
        viewerName: 'should_be_stripped',
        precision: 'city',
        city: 'Seattle',
        state: 'WA',
        country: 'United States',
        platform: 'kick',
        checkInNow: false,
      }),
    });
    expect(anonRes.status).toBe(201);
    const anonJson = (await anonRes.json()) as {
      status: string;
      visibility: string;
      place: PlaceRecord;
      viewerToken: string;
    };
    expect(anonJson.status).toBe('approved');
    expect(anonJson.visibility).toBe('anonymous');
    expect(anonJson.place.precision).toBe('state');
    expect(anonJson.place.city).toBe('');
    expect(anonJson.place.placeKey).toBe('state:us:wa');

    // 2. Private viewer with multi-platform handles auto-approves & stays hidden publicly
    const privRes = await app.request('/api/maps/nana_test/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.11' },
      body: JSON.stringify({
        visibility: 'private',
        viewerName: 'SecretPanda',
        handles: [
          { platform: 'twitch', handle: 'secretpanda' },
          { platform: 'kick', handle: 'secretpanda_k' },
        ],
        autoCheckin: true,
        precision: 'state',
        state: 'Texas',
        country: 'US',
      }),
    });
    expect(privRes.status).toBe(201);
    const privJson = (await privRes.json()) as {
      status: string;
      viewerToken: string;
      checkedInLive: boolean;
    };
    expect(privJson.status).toBe('approved');
    expect(privJson.checkedInLive).toBe(true);

    // 3. Public viewer queues as pending when requireApproval=true
    const pubRes = await app.request('/api/maps/nana_test/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.12' },
      body: JSON.stringify({
        visibility: 'public',
        viewerName: 'SunnyFox',
        handles: [{ platform: 'youtube', handle: 'sunnyfox' }],
        precision: 'country',
        country: 'Canada',
      }),
    });
    expect(pubRes.status).toBe(201);
    const pubJson = (await pubRes.json()) as { status: string };
    expect(pubJson.status).toBe('pending');

    // Public map shows anon + private (2 total), hides Private viewer's name, and Today's Stream shows 1 check-in
    const allMap = (await (
      await app.request('/api/maps/nana_test?mode=all')
    ).json()) as PublicMapPayload;
    expect(allMap.totals.viewers).toBe(2);
    const txPlace = allMap.places.find((p) => p.place.placeKey === 'state:us:tx')!;
    expect(txPlace.viewers).toEqual([]);

    const liveMapBefore = (await (
      await app.request('/api/maps/nana_test?mode=live')
    ).json()) as PublicMapPayload;
    expect(liveMapBefore.totals.viewers).toBe(1);

    // Anonymous viewer clicks 1-tap "I'm watching today!" via X-Viewer-Token
    const anonCheckin = await app.request('/api/maps/nana_test/viewer/checkin', {
      method: 'POST',
      headers: { 'X-Viewer-Token': anonJson.viewerToken },
    });
    expect(anonCheckin.status).toBe(200);

    const liveMapAfter = (await (
      await app.request('/api/maps/nana_test?mode=live')
    ).json()) as PublicMapPayload;
    expect(liveMapAfter.totals.viewers).toBe(2);

    // Returning private viewer inspects & updates location + deletes registration
    const meRes = (await (
      await app.request('/api/maps/nana_test/viewer/me', {
        headers: { 'X-Viewer-Token': privJson.viewerToken },
      })
    ).json()) as ViewerRegistrationInfo;
    expect(meRes.handles).toHaveLength(2);
    expect(meRes.checkedInCurrentSession).toBe(true);

    const patchRes = await app.request('/api/maps/nana_test/viewer/me', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Viewer-Token': privJson.viewerToken,
      },
      body: JSON.stringify({ precision: 'country', country: 'United Kingdom' }),
    });
    expect(patchRes.status).toBe(200);

    const delRes = await app.request('/api/maps/nana_test/viewer/me', {
      method: 'DELETE',
      headers: { 'X-Viewer-Token': anonJson.viewerToken },
    });
    expect(delRes.status).toBe(200);

    const meMissing = await app.request('/api/maps/nana_test/viewer/me', {
      headers: { 'X-Viewer-Token': anonJson.viewerToken },
    });
    expect(meMissing.status).toBe(404);

    db.close();
  });

  it('supports Bot API (!checkin, auto-chat opt-in, session lifecycle, stats, delayed milestones, and analytics)', async () => {
    const { app, db } = createTestHarness();

    const ownerLogin = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'bot_caster' }),
    });
    const ownerCookie = extractSessionCookie(ownerLogin);

    // Enable immediate milestone visibility in one test assertion after verifying delay
    await app.request('/api/admin/bot_caster/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ milestoneDelaySeconds: 60 }),
    });

    // Generate Bot API key
    const keyRes = await app.request('/api/admin/bot_caster/bot-key', {
      method: 'POST',
      headers: { Cookie: ownerCookie },
    });
    expect(keyRes.status).toBe(200);
    const { apiKey } = (await keyRes.json()) as { apiKey: string };
    expect(apiKey).toMatch(/^cm_bot_/);

    // Start live stream via Bot API
    const botStart = await app.request('/api/bot/session/start', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ title: 'Multiplatform Broadcast' }),
    });
    expect(botStart.status).toBe(201);

    // Register one cross-platform Private viewer (opt-in autoCheckin) and one opted-out Private viewer
    await app.request('/api/maps/bot_caster/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.70' },
      body: JSON.stringify({
        visibility: 'private',
        viewerName: 'MultiViewer',
        handles: [
          { platform: 'twitch', handle: 'multi_tw' },
          { platform: 'kick', handle: 'multi_kick' },
        ],
        autoCheckin: true,
        precision: 'state',
        state: 'California',
        country: 'United States',
        checkInNow: false,
      }),
    });

    await app.request('/api/maps/bot_caster/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.71' },
      body: JSON.stringify({
        visibility: 'private',
        viewerName: 'ManualOnly',
        handles: [{ platform: 'youtube', handle: 'manual_yt' }],
        autoCheckin: false,
        precision: 'country',
        country: 'Australia',
        checkInNow: false,
      }),
    });

    // Milestone delayed 60s should NOT appear yet in recentMilestones
    const mapWithDelay = (await (
      await app.request('/api/maps/bot_caster')
    ).json()) as PublicMapPayload;
    expect(mapWithDelay.recentMilestones).toHaveLength(0);

    // Set delay to 0s and check in ManualOnly via command + MultiViewer via Twitch command -> deduplicated on Kick
    await app.request('/api/admin/bot_caster/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ milestoneDelaySeconds: 0 }),
    });

    const botCheck1 = (await (
      await app.request('/api/bot/checkin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          platform: 'twitch',
          handle: 'multi_tw',
          source: 'command',
        }),
      })
    ).json()) as { status: string; reply: string; unlocked: { newCountry: string; newState: string } };
    expect(botCheck1.status).toBe('checked_in');
    expect(botCheck1.reply).toContain('Welcome back, multi_tw!');
    expect(botCheck1.reply).not.toContain('California');
    expect(botCheck1.unlocked.newCountry).toBe('United States');
    expect(botCheck1.unlocked.newState).toBe('California');

    // Same person checking in on Kick is deduplicated
    const botCheckKick = (await (
      await app.request('/api/bot/checkin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          platform: 'kick',
          handle: 'multi_kick',
          source: 'command',
        }),
      })
    ).json()) as { status: string; reply: string };
    expect(botCheckKick.status).toBe('already_checked_in');

    // Opted-out viewer is skipped on auto_chat, allowed on explicit command
    const botAutoSkip = (await (
      await app.request('/api/bot/checkin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          platform: 'youtube',
          handle: 'manual_yt',
          source: 'auto_chat',
        }),
      })
    ).json()) as { status: string };
    expect(botAutoSkip.status).toBe('skipped_opt_out');

    const botCmdManual = (await (
      await app.request('/api/bot/checkin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          platform: 'youtube',
          handle: 'manual_yt',
          source: 'command',
        }),
      })
    ).json()) as { status: string; unlocked: { newCountry: string } };
    expect(botCmdManual.status).toBe('checked_in');
    expect(botCmdManual.unlocked.newCountry).toBe('Australia');

    // Unregistered chatter receives friendly join link without revealing any data
    const botUnreg = (await (
      await app.request('/api/bot/checkin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          platform: 'tiktok',
          handle: 'brand_new_chatter',
          source: 'command',
        }),
      })
    ).json()) as { status: string; reply: string };
    expect(botUnreg.status).toBe('unregistered');
    expect(botUnreg.reply).toContain('/m/bot_caster/join');

    // Check recentMilestones now surfaces immediate milestone & bot stats reflects today's 2 check-ins
    const publicNow = (await (
      await app.request('/api/maps/bot_caster?mode=live')
    ).json()) as PublicMapPayload;
    expect(publicNow.totals.viewers).toBe(2);
    expect(publicNow.recentMilestones.length).toBeGreaterThan(0);

    // Second multistream session/start without forceNew reuses active session cleanly
    const repeatStart = await app.request('/api/bot/session/start', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ title: 'Kick Started 30s Later' }),
    });
    expect(repeatStart.status).toBe(200);
    const repeatJson = (await repeatStart.json()) as {
      alreadyLive: boolean;
      session: { checkins: number };
    };
    expect(repeatJson.alreadyLive).toBe(true);
    expect(repeatJson.session.checkins).toBe(2);

    // Pollable milestone feed for TownCrier chat alerts
    const milestonesFeed = (await (
      await app.request('/api/bot/milestones', {
        headers: { Authorization: `Bearer ${apiKey}` },
      })
    ).json()) as { milestones: Array<{ chatMessage: string }>; serverTime: string };
    expect(milestonesFeed.milestones.length).toBeGreaterThan(0);
    expect(milestonesFeed.milestones.some((m) => m.chatMessage.includes('Australia'))).toBe(true);

    const botStats = (await (
      await app.request('/api/bot/stats', {
        headers: { Authorization: `Bearer ${apiKey}` },
      })
    ).json()) as { today: { checkins: number; countries: number }; allTime: { viewers: number } };
    expect(botStats.today.checkins).toBe(2);
    expect(botStats.today.countries).toBe(2);
    expect(botStats.allTime.viewers).toBe(2);

    // End session + check Admin Analytics
    const botEnd = await app.request('/api/bot/session/end', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    expect(botEnd.status).toBe(200);

    const analytics = (await (
      await app.request('/api/admin/bot_caster/analytics', {
        headers: { Cookie: ownerCookie },
      })
    ).json()) as AdminAnalyticsPayload;
    expect(analytics.allTime.totalRegistered).toBe(2);
    expect(analytics.allTime.visibility.private).toBe(2);
    expect(analytics.allTime.lifetimeCheckins).toBe(2);
    expect(analytics.allTime.autoCheckinOptIn).toBe(1);
    expect(analytics.mostDiverseSession?.countries).toBe(2);

    // Revoking key immediately rejects subsequent Bot API calls
    await app.request('/api/admin/bot_caster/bot-key', {
      method: 'DELETE',
      headers: { Cookie: ownerCookie },
    });
    const afterRevoke = await app.request('/api/bot/stats', {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    expect(afterRevoke.status).toBe(401);

    db.close();
  });
});
