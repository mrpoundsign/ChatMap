import { useCallback, useEffect, useState } from 'react';
import type {
  AuthSessionInfo,
  PublicMapPayload,
  ViewerRegistrationInfo,
} from '../../shared/types.js';
import { api } from '../api.js';
import { AppFooter } from '../components/AppFooter.js';
import { RegistrationForm } from '../components/RegistrationForm.js';

function viewerStorageKey(slug: string): string {
  return `chatmap:viewer:${slug}`;
}

interface JoinPageProps {
  slug: string;
  isCustomDomain: boolean;
  auth: AuthSessionInfo | null;
  onNavigate: (path: string) => void;
}

export function JoinPage({
  slug,
  isCustomDomain,
  auth,
  onNavigate,
}: JoinPageProps) {
  const [data, setData] = useState<PublicMapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [banner, setBanner] = useState('');
  const [viewerToken, setViewerToken] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(viewerStorageKey(slug));
    } catch {
      return null;
    }
  });
  const [myRegistration, setMyRegistration] =
    useState<ViewerRegistrationInfo | null>(null);
  const [showEditForm, setShowEditForm] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);

  const basePath = isCustomDomain ? '' : `/m/${slug}`;
  const mapPath = basePath || '/';
  const canManage = auth?.accessibleMaps.some((m) => m.slug === slug) ?? false;

  const loadPage = useCallback(async () => {
    try {
      const payload = await api.getPublicMap(slug, 'all');
      setData(payload);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load community map');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  const loadRegistration = useCallback(
    async (tokOverride?: string | null) => {
      const tok = tokOverride !== undefined ? tokOverride : viewerToken;
      if (!tok) {
        setMyRegistration(null);
        return;
      }
      try {
        const info = await api.getMyRegistration(slug, tok);
        setMyRegistration(info);
      } catch {
        setMyRegistration(null);
        setViewerToken(null);
        try {
          window.localStorage.removeItem(viewerStorageKey(slug));
        } catch {
          // ignore storage errors
        }
      }
    },
    [slug, viewerToken],
  );

  useEffect(() => {
    setLoading(true);
    loadPage();
    try {
      const stored = window.localStorage.getItem(viewerStorageKey(slug));
      setViewerToken(stored);
      loadRegistration(stored);
    } catch {
      setViewerToken(null);
      setMyRegistration(null);
    }
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOneTapCheckin = async () => {
    if (!viewerToken) return;
    setCheckingIn(true);
    try {
      const res = await api.checkInViewer(slug, viewerToken);
      setBanner(res.message);
      await loadRegistration(viewerToken);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Check-in failed');
    } finally {
      setCheckingIn(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="app-shell container">
        <div className="card">Loading registration page...</div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="app-shell container">
        <div className="card alert-error" role="alert">
          <p style={{ margin: '0 0 0.75rem' }}>{error || 'Map not found'}</p>
          <a
            href="/"
            className="btn btn-sm"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
          >
            Back to ChatMap Home
          </a>
        </div>
      </div>
    );
  }

  const { streamer, totals, liveSession } = data;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-group">
          {streamer.avatarUrl ? (
            <img className="avatar" src={streamer.avatarUrl} alt="" />
          ) : (
            <div className="avatar" aria-hidden="true">
              {streamer.displayName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <h1 className="brand-title">{streamer.mapTitle}</h1>
            <p className="brand-subtitle">
              One community &middot; {totals.viewers} viewers across {totals.countries}{' '}
              {totals.countries === 1 ? 'country' : 'countries'}
            </p>
          </div>
        </div>

        <div className="nav-actions">
          <a
            className="btn btn-sm"
            href={mapPath}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(mapPath);
            }}
          >
            View Community Map
          </a>
          {canManage && (
            <a
              className="btn btn-sm"
              href={`${basePath}/admin`}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(`${basePath}/admin`);
              }}
            >
              Dashboard
            </a>
          )}
        </div>
      </header>

      <main
        className="container"
        style={{
          flex: 1,
          display: 'grid',
          gap: '1rem',
          maxWidth: '680px',
          alignContent: 'start',
        }}
      >
        {banner && (
          <div className="alert alert-success" role="status">
            {banner}
          </div>
        )}

        {!streamer.submissionsOpen && !myRegistration ? (
          <section className="card" style={{ display: 'grid', gap: '0.75rem' }}>
            <h2 style={{ margin: 0 }}>Submissions Are Currently Paused</h2>
            <p className="hint" style={{ margin: 0 }}>
              The streamer has temporarily paused new registrations. You can still browse the
              community map!
            </p>
            <div>
              <a
                className="btn btn-primary"
                href={mapPath}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(mapPath);
                }}
              >
                Open Community Map
              </a>
            </div>
          </section>
        ) : myRegistration ? (
          <section className="card" style={{ display: 'grid', gap: '0.85rem' }}>
            <div>
              <h2 style={{ margin: '0 0 0.25rem' }}>You&apos;re on {streamer.mapTitle}!</h2>
              <p className="hint" style={{ margin: 0 }}>
                Saved location: <strong>{myRegistration.place.displayLabel}</strong> &middot;
                Privacy: <span className="badge">{myRegistration.visibility}</span>
              </p>
            </div>

            {liveSession && (
              <div
                className="alert"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.6rem',
                }}
              >
                <span>
                  {myRegistration.checkedInCurrentSession
                    ? "You're already checked in for today's live stream!"
                    : "Today's stream is live — check in for today's map:"}
                </span>
                {myRegistration.checkedInCurrentSession ? (
                  <span className="badge badge-success">Checked in today</span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={checkingIn}
                    onClick={handleOneTapCheckin}
                  >
                    {checkingIn ? 'Checking in...' : "I'm watching today!"}
                  </button>
                )}
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <a
                className="btn btn-primary"
                href={mapPath}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(mapPath);
                }}
              >
                View Community Map
              </a>
              <button
                type="button"
                className="btn"
                onClick={() => setShowEditForm((v) => !v)}
              >
                {showEditForm ? 'Hide Edit Form' : 'Edit or Remove My Registration'}
              </button>
            </div>

            {showEditForm && (
              <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '0.85rem' }}>
                <RegistrationForm
                  slug={slug}
                  maxPrecision={streamer.maxPrecision}
                  requireApproval={streamer.requireApproval}
                  liveSessionActive={Boolean(liveSession)}
                  existingRegistration={myRegistration}
                  viewerToken={viewerToken}
                  variant="page"
                  onSubmitted={(res) => {
                    setBanner(res.message);
                    setShowEditForm(false);
                    loadPage();
                    if (viewerToken) loadRegistration(viewerToken);
                  }}
                  onDeleted={() => {
                    setMyRegistration(null);
                    setViewerToken(null);
                    try {
                      window.localStorage.removeItem(viewerStorageKey(slug));
                    } catch {
                      // ignore
                    }
                    setShowEditForm(false);
                    setBanner('Your map registration has been permanently deleted.');
                    loadPage();
                  }}
                />
              </div>
            )}
          </section>
        ) : (
          <section className="card" style={{ display: 'grid', gap: '0.85rem' }}>
            <div>
              <h2 style={{ margin: '0 0 0.25rem' }}>Where are you watching from?</h2>
              <p className="hint" style={{ margin: 0 }}>
                Add yourself once to {streamer.displayName}&apos;s community map &mdash; stay
                anonymous or opt in with your chat handle(s) for <code>!checkin</code>.
              </p>
            </div>

            <RegistrationForm
              slug={slug}
              maxPrecision={streamer.maxPrecision}
              requireApproval={streamer.requireApproval}
              liveSessionActive={Boolean(liveSession)}
              variant="page"
              onSubmitted={(res) => {
                if (res.viewerToken) {
                  setViewerToken(res.viewerToken);
                  try {
                    window.localStorage.setItem(viewerStorageKey(slug), res.viewerToken);
                  } catch {
                    // ignore
                  }
                }
                onNavigate(mapPath);
              }}
            />
          </section>
        )}
      </main>

      <AppFooter onNavigate={onNavigate} />
    </div>
  );
}
