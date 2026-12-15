import { useEffect, useState } from 'react';
import type { AuthProvider, AuthSessionInfo } from '../../shared/types.js';
import { api } from '../api.js';
import { AppFooter } from '../components/AppFooter.js';

const PROVIDERS: ReadonlyArray<{ id: AuthProvider; label: string }> = [
  { id: 'twitch', label: 'Twitch' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'kick', label: 'Kick' },
];

const PROVIDER_LABELS: Record<AuthProvider, string> = {
  twitch: 'Twitch',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  kick: 'Kick',
};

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
  const [devLinkProvider, setDevLinkProvider] = useState<AuthProvider>('youtube');
  const [devLinkHandle, setDevLinkHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setDisplayName(auth?.user?.displayName ?? '');
  }, [auth?.user?.displayName]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const linked = params.get('linked') as AuthProvider | null;
    const err = params.get('error');
    if (linked || err) {
      if (linked) {
        const label = PROVIDER_LABELS[linked] ?? linked;
        setStatusMsg(`Connected your ${label} account!`);
      }
      if (err) {
        setErrorMsg(err);
      }
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const configuredCount = PROVIDERS.filter(
    (p) => auth?.configuredProviders[p.id],
  ).length;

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

  const handleUnlink = async (provider: AuthProvider, providerUserId: string, handle: string) => {
    setBusy(true);
    setStatusMsg('');
    setErrorMsg('');
    try {
      await api.unlinkIdentity(provider, providerUserId);
      await onRefreshAuth();
      setStatusMsg(`Disconnected ${PROVIDER_LABELS[provider]} (${handle}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to unlink platform');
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
              <p className="brand-subtitle">Sign in to connect streaming platforms</p>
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
          <section className="card" style={{ display: 'grid', gap: '0.85rem', maxWidth: '640px' }}>
            <h2 style={{ margin: 0 }}>Sign in to manage your ChatMap account</h2>
            <p style={{ margin: 0, color: 'var(--text-muted)' }}>
              Sign in with Twitch, YouTube, TikTok, or Kick. Once signed in, you can link multiple
              streaming accounts to one profile so any of them can manage your maps or access
              moderator queues.
            </p>

            {errorMsg && (
              <div className="alert alert-error" role="alert">
                {errorMsg}
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap' }}>
              {PROVIDERS.map((p) =>
                auth?.configuredProviders[p.id] ? (
                  <a
                    key={p.id}
                    className="btn btn-primary"
                    href={`/api/auth/${p.id}?returnTo=${encodeURIComponent('/account')}`}
                  >
                    Sign in with {p.label}
                  </a>
                ) : null,
              )}
            </div>

            {configuredCount === 0 && (
              <p className="hint" style={{ margin: 0 }}>
                {auth?.devAuthEnabled ? (
                  <>
                    OAuth credentials are not configured in this local dev environment. Use the{' '}
                    <a
                      href="/"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate('/');
                      }}
                    >
                      Local Dev Sign-In on Home
                    </a>{' '}
                    to create or switch test accounts.
                  </>
                ) : (
                  'OAuth credentials (Twitch, YouTube, TikTok, or Kick) must be configured on this server to sign in.'
                )}
              </p>
            )}
          </section>
        </main>
        <AppFooter onNavigate={onNavigate} />
      </div>
    );
  }

  const totalIdentities = auth.user.identities.length;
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
            <h1 className="brand-title">My Account — {auth.user.displayName}</h1>
            <p className="brand-subtitle">
              {totalIdentities} connected {totalIdentities === 1 ? 'platform' : 'platforms'} &middot;{' '}
              {auth.accessibleMaps.length} {auth.accessibleMaps.length === 1 ? 'map' : 'maps'}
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
              <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.1rem' }}>Account Profile</h2>
              <p className="hint" style={{ margin: 0 }}>
                Your ChatMap profile stays unified even when you sign in from different platforms.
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
                Maps you own plus channels where any of your connected platform handles is listed
                as a moderator.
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

        <section className="card" style={{ display: 'grid', gap: '0.85rem' }}>
          <div>
            <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.1rem' }}>
              Connected Streaming Platforms
            </h2>
            <p className="hint" style={{ margin: 0 }}>
              Connect Twitch, YouTube, TikTok, or Kick accounts via OAuth. You can sign in using
              any connected account, link multiple channels, and automatically receive moderator
              access wherever those handles are trusted.
            </p>
          </div>

          <div style={{ display: 'grid', gap: '0.65rem' }}>
            {PROVIDERS.map(({ id, label }) => {
              const linkedList = auth.user!.identities.filter((item) => item.provider === id);
              const configured = auth.configuredProviders[id];
              return (
                <div
                  key={id}
                  style={{
                    display: 'grid',
                    gap: '0.5rem',
                    padding: '0.75rem',
                    border: '1px solid var(--border-color)',
                    borderRadius: '0.55rem',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <strong>{label}</strong>
                      {linkedList.length === 0 ? (
                        <span className="hint" style={{ display: 'inline' }}>
                          Not connected
                        </span>
                      ) : (
                        <span className="badge badge-success">
                          {linkedList.length} connected
                        </span>
                      )}
                    </div>

                    <div>
                      {configured ? (
                        <a
                          className="btn btn-sm btn-primary"
                          href={`/api/auth/${id}?action=link&returnTo=${encodeURIComponent('/account')}`}
                        >
                          {linkedList.length > 0 ? `+ Connect Another ${label}` : `Connect ${label}`}
                        </a>
                      ) : (
                        <span className="hint" style={{ display: 'inline' }}>
                          OAuth not configured on server
                        </span>
                      )}
                    </div>
                  </div>

                  {linkedList.length > 0 && (
                    <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'grid', gap: '0.35rem' }}>
                      {linkedList.map((acct) => (
                        <li
                          key={`${acct.provider}:${acct.providerUserId}`}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '0.5rem',
                            flexWrap: 'wrap',
                          }}
                        >
                          <span>
                            <strong>@{acct.handle}</strong>
                            {acct.displayName && acct.displayName.toLowerCase() !== acct.handle.toLowerCase() && (
                              <span className="hint" style={{ display: 'inline', marginLeft: '0.4rem' }}>
                                ({acct.displayName})
                              </span>
                            )}
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            disabled={busy || totalIdentities <= 1}
                            title={
                              totalIdentities <= 1
                                ? 'Keep at least one connected platform to sign in'
                                : undefined
                            }
                            onClick={() => handleUnlink(id, acct.providerUserId, acct.handle)}
                          >
                            Disconnect
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>

          {auth.devAuthEnabled && (
            <div
              style={{
                borderTop: '1px solid var(--border-color)',
                paddingTop: '0.85rem',
                display: 'grid',
                gap: '0.55rem',
              }}
            >
              <div>
                <strong style={{ fontSize: '0.92rem' }}>
                  Local Dev Only &mdash; Simulate Linking a Platform
                </strong>
                <p className="hint" style={{ margin: '0.15rem 0 0' }}>
                  Available because <code>DEV_AUTH=true</code>. In production, platforms are
                  connected strictly via OAuth buttons above without manual platform selection.
                </p>
              </div>

              <form
                style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!devLinkHandle.trim()) return;
                  setBusy(true);
                  setStatusMsg('');
                  setErrorMsg('');
                  try {
                    await api.devLink(devLinkProvider, devLinkHandle.trim());
                    setDevLinkHandle('');
                    await onRefreshAuth();
                    setStatusMsg(`Linked ${PROVIDER_LABELS[devLinkProvider]} test handle.`);
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : 'Failed to link handle');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <select
                  className="select"
                  style={{ width: '130px' }}
                  aria-label="Local dev platform"
                  value={devLinkProvider}
                  onChange={(e) => setDevLinkProvider(e.target.value as AuthProvider)}
                >
                  <option value="twitch">Twitch</option>
                  <option value="youtube">YouTube</option>
                  <option value="tiktok">TikTok</option>
                  <option value="kick">Kick</option>
                </select>
                <input
                  className="input"
                  style={{ flex: 1, minWidth: '160px', maxWidth: '280px' }}
                  placeholder="test_channel_handle"
                  aria-label="Local dev handle"
                  value={devLinkHandle}
                  onChange={(e) => setDevLinkHandle(e.target.value)}
                />
                <button type="submit" className="btn btn-sm" disabled={busy}>
                  Dev Link
                </button>
              </form>
            </div>
          )}
        </section>
      </main>
      <AppFooter onNavigate={onNavigate} />
    </div>
  );
}
