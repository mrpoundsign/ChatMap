import { useState } from 'react';
import type { AuthSessionInfo } from '../../shared/types.js';
import { api } from '../api.js';
import { AppFooter } from '../components/AppFooter.js';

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleDevLogin = async (username: string, displayName?: string) => {
    setBusy(true);
    setError('');
    try {
      await api.devLogin(username, displayName);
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
              <span className="stat-pill">
                @{auth.user.discordUsername} ({auth.user.displayName})
              </span>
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
              See where chat tunes in from &mdash; on stream and on your community map
            </h2>
            <p style={{ margin: 0, color: 'var(--text-muted)' }}>
              Viewers from Twitch, Kick, YouTube, and TikTok register once privately (or
              anonymously) and check in via <code>!checkin</code> or 1-tap web check-in. Streamers
              and mods sign in with Discord to customize colors, open stream check-ins, and approve
              optional public names.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {auth?.discordAuthConfigured && (
              <a className="btn btn-primary" href="/api/auth/discord">
                Sign in with Discord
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
                My Account &amp; Maps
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
            <a
              className="btn"
              href="/m/cozy_stream/join"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/m/cozy_stream/join');
              }}
            >
              Demo Signup Page (/join)
            </a>
          </div>
          {!auth?.authenticated &&
            !auth?.devAuthEnabled &&
            !auth?.discordAuthConfigured && (
              <p className="hint" style={{ margin: 0 }}>
                Sign in requires Discord OAuth credentials configured on the server.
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
                <code>DEV_AUTH=true</code> is enabled for local testing. In production, streamers
                and mods sign in strictly via Discord OAuth.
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
                    { username: 'cozy_stream', displayName: 'CozyStreamer', slug: 'cozy_stream' },
                    { username: 'other_streamer', displayName: 'ArcadeStreamer', slug: 'other_streamer' },
                  ]
              ).map((u) => {
                const isCurrent = auth.user?.discordUsername === u.username;
                return (
                  <button
                    key={u.slug}
                    type="button"
                    className={`btn${isCurrent ? ' btn-primary' : ''}`}
                    disabled={busy}
                    onClick={() => handleDevLogin(u.username, u.displayName)}
                  >
                    {isCurrent ? `Active: @${u.username}` : `Switch to @${u.username}`}
                  </button>
                );
              })}
              <button
                type="button"
                className={`btn${auth.user?.discordUsername === 'cozy_mod' ? ' btn-primary' : ''}`}
                disabled={busy}
                onClick={() => handleDevLogin('cozy_mod', 'CozyMod')}
              >
                {auth.user?.discordUsername === 'cozy_mod'
                  ? 'Active: @cozy_mod (Moderator)'
                  : 'Switch to @cozy_mod (Moderator)'}
              </button>
            </div>

            <form
              style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}
              onSubmit={(e) => {
                e.preventDefault();
                handleDevLogin(devLoginName);
              }}
            >
              <label htmlFor="custom-dev-login" className="visually-hidden">
                Custom dev Discord username
              </label>
              <input
                id="custom-dev-login"
                className="input"
                style={{ maxWidth: '240px' }}
                value={devLoginName}
                onChange={(e) => setDevLoginName(e.target.value)}
                placeholder="discord_username"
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
              Customize ocean, land, borders, state heat-shading, and pin colors (or shaded-only)
              with horizontal 16:9 and vertical 9:16 OBS overlays.
            </p>
          </div>
          <div>
            <strong>2. Discord Auth &amp; 1-Click Mod Invites</strong>
            <p className="hint">
              Streamers and moderators sign in with Discord and share 1-click moderator invite
              links. Viewers never need an account or login.
            </p>
          </div>
          <div>
            <strong>3. Cross-Platform Chat Check-Ins</strong>
            <p className="hint">
              Viewers link Twitch, Kick, YouTube, and TikTok handles privately once so{' '}
              <code>!checkin</code> counts them once per broadcast across all streams.
            </p>
          </div>
        </section>
      </main>
      <AppFooter onNavigate={onNavigate} />
    </div>
  );
}
