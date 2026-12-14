import { describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.js';
import { NodeSqliteAdapter } from '../src/server/db-node.js';
import type { AppEnv } from '../src/server/env.js';
import type {
  AdminOverviewPayload,
  AuthSessionInfo,
  PhysicalPinRow,
  PlaceRecord,
  PublicMapPayload,
  TenantResolution,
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

  it('enforces approval queue, privacy mode, cross-platform moderator permissions, and physical pin deltas', async () => {
    const { app, db } = createTestHarness();

    // 1. Owner logs in with Twitch
    const ownerLogin = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        login: 'cozy_stream',
        provider: 'twitch',
        displayName: 'CozyStreamer',
      }),
    });
    expect(ownerLogin.status).toBe(200);
    const ownerCookie = extractSessionCookie(ownerLogin);
    expect(ownerCookie).toContain('chatmap_session=');

    // 2. Owner adds a YouTube moderator and enables privacy mode + custom color tier
    const addModRes = await app.request('/api/admin/cozy_stream/moderators', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ provider: 'youtube', handle: 'cozy_mod' }),
    });
    expect(addModRes.status).toBe(201);

    const settingsRes = await app.request('/api/admin/cozy_stream/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({
        privacyMode: true,
        requireApproval: true,
        physicalMapEnabled: true,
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

    // 3. Viewer submits a pin for Austin, TX
    const sub1 = await app.request('/api/maps/cozy_stream/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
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

    // 4. YouTube Moderator logs in; mod can approve pins but gets 403 on owner settings
    const modLogin = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'youtube', login: 'cozy_mod' }),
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

    // Second viewer joins Austin & gets approved -> crosses tier 1 -> 2 -> 'color_changed'
    const sub2 = await app.request('/api/maps/cozy_stream/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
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

  it('supports multi-platform linking, cross-platform sign-in, and safe unlinking', async () => {
    const { app, db } = createTestHarness();

    // Sign in with Twitch
    const twitchLogin = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'twitch', login: 'multi_creator' }),
    });
    expect(twitchLogin.status).toBe(200);
    const cookie1 = extractSessionCookie(twitchLogin);

    // Link TikTok, YouTube & Kick accounts to the same user
    const linkTt = await app.request('/api/auth/dev-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie1 },
      body: JSON.stringify({ provider: 'tiktok', handle: 'multi_creator_tt' }),
    });
    expect(linkTt.status).toBe(200);

    const linkYt = await app.request('/api/auth/dev-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie1 },
      body: JSON.stringify({ provider: 'youtube', handle: 'multi_creator_yt' }),
    });
    expect(linkYt.status).toBe(200);

    const linkKick = await app.request('/api/auth/dev-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie1 },
      body: JSON.stringify({ provider: 'kick', handle: 'multi_creator_kick' }),
    });
    expect(linkKick.status).toBe(200);

    const meRes = (await (
      await app.request('/api/auth/me', { headers: { Cookie: cookie1 } })
    ).json()) as AuthSessionInfo;
    expect(meRes.user?.identities).toHaveLength(4);
    expect(meRes.accessibleMaps).toHaveLength(1);
    expect(meRes.accessibleMaps[0]!.slug).toBe('multi_creator');

    // Signing in via the linked Kick handle lands on the exact same map
    const kickLogin = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'kick', login: 'multi_creator_kick' }),
    });
    const cookie2 = extractSessionCookie(kickLogin);
    const me2 = (await (
      await app.request('/api/auth/me', { headers: { Cookie: cookie2 } })
    ).json()) as AuthSessionInfo;
    expect(me2.user?.id).toBe(meRes.user?.id);
    expect(me2.accessibleMaps[0]!.slug).toBe('multi_creator');

    // Unlink TikTok, YouTube & Kick, then verify unlinking the last identity (Twitch) is blocked
    expect(
      (
        await app.request('/api/auth/identities/tiktok', {
          method: 'DELETE',
          headers: { Cookie: cookie2 },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await app.request('/api/auth/identities/youtube', {
          method: 'DELETE',
          headers: { Cookie: cookie2 },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await app.request('/api/auth/identities/kick', {
          method: 'DELETE',
          headers: { Cookie: cookie2 },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await app.request('/api/auth/identities/twitch', {
          method: 'DELETE',
          headers: { Cookie: cookie2 },
        })
      ).status,
    ).toBe(400);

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
      body: JSON.stringify({ requireApproval: false }),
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

  it('supports Kick OAuth 2.1 + PKCE routes and Kick viewer platform counts', async () => {
    // 1. Returns 501 when Kick credentials are missing
    const unconfigured = createTestHarness();
    const unconfiguredRes = await unconfigured.app.request('/api/auth/kick');
    expect(unconfiguredRes.status).toBe(501);
    unconfigured.db.close();

    // 2. Redirects to Kick OAuth 2.1 authorize endpoint with PKCE S256 when configured
    const { app, db } = createTestHarness({
      KICK_CLIENT_ID: 'kick-client-123',
      KICK_CLIENT_SECRET: 'kick-secret-456',
    });

    const authStart = await app.request('/api/auth/kick');
    expect(authStart.status).toBe(302);
    const location = authStart.headers.get('location') ?? '';
    const authUrl = new URL(location);
    expect(authUrl.origin + authUrl.pathname).toBe('https://id.kick.com/oauth/authorize');
    expect(authUrl.searchParams.get('client_id')).toBe('kick-client-123');
    expect(authUrl.searchParams.get('response_type')).toBe('code');
    expect(authUrl.searchParams.get('scope')).toBe('user:read');
    expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(authUrl.searchParams.get('code_challenge')).toBeTruthy();
    expect(authUrl.searchParams.get('redirect_uri')).toBe(
      'http://localhost:8787/api/auth/kick/callback',
    );

    // 3. Kick viewer submissions increment totals.platforms.kick
    const ownerLogin = await app.request('/api/auth/dev-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'kick', login: 'kick_streamer' }),
    });
    const ownerCookie = extractSessionCookie(ownerLogin);

    await app.request('/api/admin/kick_streamer/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: ownerCookie },
      body: JSON.stringify({ requireApproval: false }),
    });

    const kickSub = await app.request('/api/maps/kick_streamer/submissions', {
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
      await app.request('/api/maps/kick_streamer')
    ).json()) as PublicMapPayload;
    expect(publicMap.totals.viewers).toBe(1);
    expect(publicMap.totals.platforms.kick).toBe(1);

    db.close();
  });
});
