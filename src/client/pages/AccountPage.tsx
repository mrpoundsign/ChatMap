import { useEffect, useState } from 'react';
import type { AuthSessionInfo } from '../../shared/types.js';
import { api } from '../api.js';
import { AppFooter } from '../components/AppFooter.js';

interface AccountPageProps {
  auth: AuthSessionInfo | null;
  onRefreshAuth: () => Promise<void>;
  onNavigate: (path: string) => void;
}

export function AccountPage({
  auth,
  onRefreshAuth,
  onNavigate,
}: AccountPageProps) {
  const [displayName, setDisplayName] = useState(auth?.user?.displayName ?? '');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setDisplayName(auth?.user?.displayName ?? '');
  }, [auth?.user?.displayName]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      await api.updateAccount(displayName);
      await onRefreshAuth();
      setStatusMsg('Updated account display name.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateMap = async () => {
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      const res = await api.createMyMap();
      await onRefreshAuth();
      onNavigate(`/m/${res.slug}/admin`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create map');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await api.logout();
      await onRefreshAuth();
      onNavigate('/');
    } finally {
      setBusy(false);
    }
  };

  if (!auth?.authenticated || !auth.user) {
    return (
      <div className="app-shell">
        <header className="topbar">
          <div className="brand-group">
            <div className="avatar" aria-hidden="true">
              CM
            </div>
            <div>
              <h1 className="brand-title">My ChatMap Account</h1>
              <p className="brand-subtitle">Discord sign-in for streamers &amp; moderators</p>
            </div>
          </div>
          <div className="nav-actions">
            <a
              className="btn btn-sm"
              href="/"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/');
              }}
            >
              Back to Home
            </a>
          </div>
        </header>

        <main className="container" style={{ flex: 1 }}>
          <section className="card" style={{ display: 'grid', gap: '0.85rem', maxWidth: '580px' }}>
            <h2 style={{ margin: 0 }}>Sign in with Discord</h2>
            <p style={{ margin: 0, color: 'var(--text-muted)' }}>
              Sign in with your Discord account to create your viewer map or manage channels
              where you&apos;ve been invited as a moderator.
            </p>

            {auth?.discordAuthConfigured ? (
              <div>
                <a
                  className="btn btn-primary"
                  href={`/api/auth/discord?returnTo=${encodeURIComponent('/account')}`}
                >
                  Sign in with Discord
                </a>
              </div>
            ) : (
              <p className="hint" style={{ margin: 0 }}>
                {auth?.devAuthEnabled ? (
                  <>
                    Discord OAuth is not configured in this local dev environment. Use the{' '}
                    <a
                      href="/"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate('/');
                      }}
                    >
                      Local Dev Sign-In on Home
                    </a>{' '}
                    to test accounts.
                  </>
                ) : (
                  'Discord OAuth credentials must be configured on this server to sign in.'
                )}
              </p>
            )}
          </section>
        </main>
        <AppFooter onNavigate={onNavigate} />
      </div>
    );
  }

  const ownsMap = auth.accessibleMaps.some((m) => m.role === 'owner');

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-group">
          {auth.user.avatarUrl ? (
            <img className="avatar" src={auth.user.avatarUrl} alt="" />
          ) : (
            <div className="avatar" aria-hidden="true">
              {auth.user.displayName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <h1 className="brand-title">My Account &mdash; {auth.user.displayName}</h1>
            <p className="brand-subtitle">
              Discord: @{auth.user.discordUsername} &middot; {auth.accessibleMaps.length}{' '}
              {auth.accessibleMaps.length === 1 ? 'map' : 'maps'}
            </p>
          </div>
        </div>

        <div className="nav-actions">
          <a
            className="btn btn-sm"
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
          >
            Home
          </a>
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleLogout}
            disabled={busy}
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="container" style={{ flex: 1, display: 'grid', gap: '1rem' }}>
        {statusMsg && (
          <div className="alert alert-success" role="status">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="alert alert-error" role="alert">
            {errorMsg}
          </div>
        )}

        <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
          <form className="card" style={{ display: 'grid', gap: '0.8rem', alignContent: 'start' }} onSubmit={handleSaveProfile}>
            <div>
              <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.1rem' }}>Discord Profile</h2>
              <p className="hint" style={{ margin: 0 }}>
                Signed in via Discord as <strong>@{auth.user.discordUsername}</strong>. Viewers
                never need an account to join your map or use <code>!checkin</code>.
              </p>
            </div>

            <div className="field">
              <label htmlFor="account-display-name">Display Name</label>
              <input
                id="account-display-name"
                className="input"
                required
                maxLength={48}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>

            <div>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                Save Profile
              </button>
            </div>
          </form>

          <section className="card" style={{ display: 'grid', gap: '0.75rem', alignContent: 'start' }}>
            <div>
              <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.1rem' }}>Your Streamer &amp; Mod Maps</h2>
              <p className="hint" style={{ margin: 0 }}>
                Maps you own plus channels where you have been invited as a moderator.
              </p>
            </div>

            {auth.accessibleMaps.length > 0 ? (
              <div style={{ display: 'grid', gap: '0.55rem' }}>
                {auth.accessibleMaps.map((m) => (
                  <div
                    key={m.slug}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                      flexWrap: 'wrap',
                      padding: '0.5rem 0.65rem',
                      border: '1px solid var(--border-color)',
                      borderRadius: '0.5rem',
                    }}
                  >
                    <div>
                      <strong>{m.mapTitle}</strong>{' '}
                      <span className="badge">{m.role}</span>
                      <div className="hint">/m/{m.slug}</div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <a
                        className="btn btn-sm btn-primary"
                        href={`/m/${m.slug}/admin`}
                        onClick={(e) => {
                          e.preventDefault();
                          onNavigate(`/m/${m.slug}/admin`);
                        }}
                      >
                        Dashboard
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
                        Overlay
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="hint" style={{ margin: 0 }}>
                You do not have any maps yet.
              </p>
            )}

            {!ownsMap && (
              <div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={handleCreateMap}
                >
                  Create My Own Viewer Map
                </button>
              </div>
            )}
          </section>
        </div>
      </main>
      <AppFooter onNavigate={onNavigate} />
    </div>
  );
}
