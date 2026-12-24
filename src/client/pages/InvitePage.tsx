import { useEffect, useState } from 'react';
import type { AuthSessionInfo, ModInvitePreview } from '../../shared/types.js';
import { api } from '../api.js';
import { AppFooter } from '../components/AppFooter.js';

interface InvitePageProps {
  token: string;
  auth: AuthSessionInfo | null;
  onRefreshAuth: () => Promise<void>;
  onNavigate: (path: string) => void;
}

export function InvitePage({
  token,
  auth,
  onRefreshAuth,
  onNavigate,
}: InvitePageProps) {
  const [invite, setInvite] = useState<ModInvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [devUsername, setDevUsername] = useState('cozy_mod');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError('');
    api
      .getModInvite(token)
      .then((res) => setInvite(res))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Invalid moderator invite'),
      )
      .finally(() => setLoading(false));
  }, [token]);

  const handleAccept = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.acceptModInvite(token);
      await onRefreshAuth();
      onNavigate(`/m/${res.slug}/admin`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to accept invite');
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
            <h1 className="brand-title">ChatMap Moderator Invite</h1>
            <p className="brand-subtitle">1-click dashboard access</p>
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
        </div>
      </header>

      <main className="container" style={{ flex: 1 }}>
        <section className="card" style={{ maxWidth: '540px', display: 'grid', gap: '0.85rem' }}>
          {loading ? (
            <p style={{ margin: 0 }}>Checking invite link...</p>
          ) : error && !invite ? (
            <>
              <h2 style={{ margin: 0 }}>Invite Unavailable</h2>
              <div className="alert alert-error" role="alert">
                {error}
              </div>
              <div>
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
            </>
          ) : invite ? (
            <>
              <div>
                <h2 style={{ margin: '0 0 0.25rem' }}>
                  Moderate {invite.mapTitle}
                </h2>
                <p className="hint" style={{ margin: 0 }}>
                  {invite.streamerDisplayName} invited you to help review public viewer names and
                  manage stream check-ins for <code>/m/{invite.slug}</code>.
                </p>
              </div>

              {error && (
                <div className="alert alert-error" role="alert">
                  {error}
                </div>
              )}

              {auth?.authenticated && auth.user ? (
                <div style={{ display: 'grid', gap: '0.65rem' }}>
                  <p style={{ margin: 0 }}>
                    Signed in via Discord as <strong>@{auth.user.discordUsername}</strong> (
                    {auth.user.displayName}).
                  </p>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={handleAccept}
                    >
                      {busy ? 'Joining...' : 'Accept Moderator Invite'}
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'grid', gap: '0.75rem' }}>
                  <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                    Sign in with Discord to accept this moderator invite.
                  </p>
                  {auth?.discordAuthConfigured && (
                    <div>
                      <a
                        className="btn btn-primary"
                        href={`/api/auth/discord?returnTo=${encodeURIComponent(`/invite/${token}`)}`}
                      >
                        Sign in with Discord to Accept
                      </a>
                    </div>
                  )}

                  {auth?.devAuthEnabled && (
                    <form
                      style={{
                        borderTop: '1px solid var(--border-color)',
                        paddingTop: '0.75rem',
                        display: 'flex',
                        gap: '0.45rem',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                      }}
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setBusy(true);
                        setError('');
                        try {
                          await api.devLogin(devUsername);
                          await onRefreshAuth();
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Dev login failed');
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <input
                        className="input"
                        style={{ maxWidth: '210px' }}
                        aria-label="Dev Discord username"
                        value={devUsername}
                        onChange={(e) => setDevUsername(e.target.value)}
                      />
                      <button type="submit" className="btn btn-sm" disabled={busy}>
                        Dev Sign-In
                      </button>
                    </form>
                  )}
                </div>
              )}
            </>
          ) : null}
        </section>
      </main>
      <AppFooter onNavigate={onNavigate} />
    </div>
  );
}
