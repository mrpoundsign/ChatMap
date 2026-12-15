import { useState } from 'react';
import type { AuthProvider, AuthSessionInfo } from '../../shared/types.js';
import { api } from '../api.js';
import { AppFooter } from '../components/AppFooter.js';

const PROVIDER_LABELS: Record<AuthProvider, string> = {
  twitch: 'Twitch',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  kick: 'Kick',
};

interface LandingPageProps {
  auth: AuthSessionInfo | null;
  onRefreshAuth: () => Promise<void>;
  onNavigate: (path: string) => void;
}

export function LandingPage({
  auth,
  onRefreshAuth,
  onNavigate,
}: LandingPageProps) {
  const [devLoginName, setDevLoginName] = useState('cozy_stream');
  const [devProvider, setDevProvider] = useState<AuthProvider>('twitch');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleDevLogin = async (
    login: string,
    provider: AuthProvider = 'twitch',
    displayName?: string,
  ) => {
    setBusy(true);
    setError('');
    try {
      await api.devLogin(login, provider, displayName);
      await onRefreshAuth();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await api.logout();
      await onRefreshAuth();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-group">
          <div className="avatar" aria-hidden="true">
            CM
          </div>
          <div>
            <h1 className="brand-title">ChatMap</h1>
            <p className="brand-subtitle">
              Open-source flat colorizable viewer maps for streamers &amp; communities
            </p>
          </div>
        </div>
        <div className="nav-actions">
          {auth?.authenticated && auth.user && (
            <>
              <span className="stat-pill">Signed in as {auth.user.displayName}</span>
              {auth.user.identities.map((id) => (
                <span key={`${id.provider}:${id.providerUserId}`} className="badge">
                  {PROVIDER_LABELS[id.provider]}: {id.handle}
                </span>
              ))}
              <a
                className="btn btn-sm btn-primary"
                href="/account"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/account');
                }}
              >
                Account
              </a>
              <button type="button" className="btn btn-sm" onClick={handleLogout} disabled={busy}>
                Sign out
              </button>
            </>
          )}
        </div>
      </header>

      <main className="container" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <section className="card" style={{ display: 'grid', gap: '1rem' }}>
          <div>
            <h2 style={{ margin: '0 0 0.4rem' }}>
              See where chat tunes in from — on stream and on your wall map
            </h2>
            <p style={{ margin: 0, color: 'var(--text-muted)' }}>
              Viewers from Twitch, YouTube, TikTok, and Kick submit their city, county, state, or
              country. Mods approve pins in one click, your flat SVG map updates in OBS, and
              streamers can link multiple streaming accounts to one shared map.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {auth?.configuredProviders.twitch && (
              <a className="btn btn-primary" href="/api/auth/twitch">
                Sign in with Twitch
              </a>
            )}
            {auth?.configuredProviders.youtube && (
              <a className="btn btn-primary" href="/api/auth/youtube">
                Sign in with YouTube
              </a>
            )}
            {auth?.configuredProviders.tiktok && (
              <a className="btn btn-primary" href="/api/auth/tiktok">
                Sign in with TikTok
              </a>
            )}
            {auth?.configuredProviders.kick && (
              <a className="btn btn-primary" href="/api/auth/kick">
                Sign in with Kick
              </a>
            )}
            {auth?.authenticated && (
              <a
                className="btn btn-primary"
                href="/account"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/account');
                }}
              >
                Manage Connected Platforms
              </a>
            )}
            <a
              className="btn"
              href="/m/cozy_stream"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/m/cozy_stream');
              }}
            >
              View Demo Map (if seeded)
            </a>
          </div>
          {!auth?.authenticated &&
            !auth?.devAuthEnabled &&
            !auth?.configuredProviders.twitch &&
            !auth?.configuredProviders.youtube &&
            !auth?.configuredProviders.tiktok &&
            !auth?.configuredProviders.kick && (
              <p className="hint" style={{ margin: 0 }}>
                Sign in requires OAuth credentials (Twitch, YouTube, TikTok, or Kick) configured on
                the server.
              </p>
            )}
        </section>

        {auth?.authenticated && auth.accessibleMaps.length > 0 && (
          <section className="card">
            <h2 style={{ marginTop: 0 }}>Your Streamer &amp; Mod Maps</h2>
            <div style={{ display: 'grid', gap: '0.75rem', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
              {auth.accessibleMaps.map((m) => (
                <div key={m.slug} className="card" style={{ display: 'grid', gap: '0.6rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <strong>{m.mapTitle}</strong>
                    <span className="badge">{m.role}</span>
                  </div>
                  <div className="hint">/m/{m.slug}</div>
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <a
                      className="btn btn-sm btn-primary"
                      href={`/m/${m.slug}/admin`}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(`/m/${m.slug}/admin`);
                      }}
                    >
                      Open Dashboard
                    </a>
                    <a
                      className="btn btn-sm"
                      href={`/m/${m.slug}`}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(`/m/${m.slug}`);
                      }}
                    >
                      Public Map
                    </a>
                    <a
                      className="btn btn-sm"
                      href={`/m/${m.slug}/overlay`}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(`/m/${m.slug}/overlay`);
                      }}
                    >
                      OBS Overlay
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {auth?.devAuthEnabled && (
          <section className="card" style={{ display: 'grid', gap: '0.75rem' }}>
            <div>
              <h2 style={{ margin: '0 0 0.25rem' }}>Local Dev Sign-In</h2>
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                <code>DEV_AUTH=true</code> is enabled for local testing. Manual platform selection
                here is for dev only&mdash;in production, users sign in strictly via OAuth and
                connect additional platforms on their{' '}
                <a
                  href="/account"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/account');
                  }}
                >
                  Account
                </a>{' '}
                page.
              </p>
            </div>

            {error && (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {(auth.devUsers && auth.devUsers.length > 0
                ? auth.devUsers
                : [
                    { provider: 'twitch' as const, handle: 'cozy_stream', displayName: 'CozyStreamer', slug: 'cozy_stream' },
                    { provider: 'twitch' as const, handle: 'other_streamer', displayName: 'ArcadeStreamer', slug: 'other_streamer' },
                  ]
              ).map((u) => {
                const isCurrent =
                  auth.user?.identities.some(
                    (id) => id.provider === u.provider && id.handle === u.handle,
                  ) ?? false;
                return (
                  <button
                    key={`${u.provider}:${u.handle}`}
                    type="button"
                    className={`btn${isCurrent ? ' btn-primary' : ''}`}
                    disabled={busy}
                    onClick={() => handleDevLogin(u.handle, u.provider, u.displayName)}
                  >
                    {isCurrent
                      ? `Active: ${u.handle} (${PROVIDER_LABELS[u.provider]})`
                      : `Switch to ${u.handle} (${PROVIDER_LABELS[u.provider]})`}
                  </button>
                );
              })}
              <button
                type="button"
                className={`btn${
                  auth.user?.identities.some((id) => id.handle === 'cozy_mod')
                    ? ' btn-primary'
                    : ''
                }`}
                disabled={busy}
                onClick={() => handleDevLogin('cozy_mod', 'twitch', 'CozyMod')}
              >
                {auth.user?.identities.some((id) => id.handle === 'cozy_mod')
                  ? 'Active: cozy_mod (Moderator)'
                  : 'Switch to cozy_mod (Moderator)'}
              </button>
            </div>

            <form
              style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}
              onSubmit={(e) => {
                e.preventDefault();
                handleDevLogin(devLoginName, devProvider);
              }}
            >
              <label htmlFor="custom-dev-provider" className="visually-hidden">
                Platform
              </label>
              <select
                id="custom-dev-provider"
                className="select"
                style={{ width: '130px' }}
                value={devProvider}
                onChange={(e) => setDevProvider(e.target.value as AuthProvider)}
              >
                <option value="twitch">Twitch</option>
                <option value="youtube">YouTube</option>
                <option value="tiktok">TikTok</option>
                <option value="kick">Kick</option>
              </select>
              <label htmlFor="custom-dev-login" className="visually-hidden">
                Custom dev handle
              </label>
              <input
                id="custom-dev-login"
                className="input"
                style={{ maxWidth: '240px' }}
                value={devLoginName}
                onChange={(e) => setDevLoginName(e.target.value)}
                placeholder="channel_handle"
              />
              <button type="submit" className="btn" disabled={busy}>
                Create / Sign In
              </button>
            </form>
          </section>
        )}

        <section className="card" style={{ display: 'grid', gap: '0.6rem', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <div>
            <strong>1. Flat Colorizable Vector Map</strong>
            <p className="hint">
              Customize ocean, land, borders, state heat-shading, and pin color tiers to match
              your stream branding or physical wall map.
            </p>
          </div>
          <div>
            <strong>2. Multi-Platform Auth &amp; Safe Queue</strong>
            <p className="hint">
              Sign in with Twitch, YouTube, TikTok, or Kick and link multiple platforms to one
              map. Mods approve incoming pins before they appear on stream.
            </p>
          </div>
          <div>
            <strong>3. Optional Physical Wall-Map Checklist</strong>
            <p className="hint">
              Enable in Settings if you also pin viewers onto a corkboard behind you—grouped by
              Country &rarr; State &rarr; City with CSV export.
            </p>
          </div>
        </section>
      </main>
      <AppFooter onNavigate={onNavigate} />
    </div>
  );
}
