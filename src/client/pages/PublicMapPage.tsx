import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AuthSessionInfo,
  MapDataMode,
  PlaceAggregate,
  PublicMapPayload,
  ViewerRegistrationInfo,
} from '../../shared/types.js';
import { formatPrecisionLabel } from '../../shared/geoCodes.js';
import { resolveTier } from '../../shared/themes.js';
import { api } from '../api.js';
import { AppFooter } from '../components/AppFooter.js';
import { FlatWorldMap } from '../components/FlatWorldMap.js';
import { SubmitLocationDialog } from '../components/SubmitLocationDialog.js';

function viewerStorageKey(slug: string): string {
  return `chatmap:viewer:${slug}`;
}

interface PublicMapPageProps {
  slug: string;
  isCustomDomain: boolean;
  autoOpenSubmit?: boolean;
  auth: AuthSessionInfo | null;
  onNavigate: (path: string) => void;
}

export function PublicMapPage({
  slug,
  isCustomDomain,
  autoOpenSubmit = false,
  auth,
  onNavigate,
}: PublicMapPageProps) {
  const [mode, setMode] = useState<MapDataMode>('all');
  const [data, setData] = useState<PublicMapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<PlaceAggregate | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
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
  const [checkingIn, setCheckingIn] = useState(false);
  const autoOpenedRef = useRef(false);

  const loadMap = useCallback(async () => {
    try {
      const payload = await api.getPublicMap(slug, mode);
      setData(payload);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load map');
    } finally {
      setLoading(false);
    }
  }, [slug, mode]);

  const loadMyRegistration = useCallback(
    async (tokenOverride?: string | null) => {
      const tok = tokenOverride !== undefined ? tokenOverride : viewerToken;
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
    autoOpenedRef.current = false;
    setLoading(true);
    loadMap();
  }, [loadMap]);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(viewerStorageKey(slug));
      setViewerToken(stored);
      loadMyRegistration(stored);
    } catch {
      setViewerToken(null);
      setMyRegistration(null);
    }
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!data || autoOpenedRef.current) return;
    const wantsAdd =
      autoOpenSubmit ||
      new URLSearchParams(window.location.search).get('add') === '1';
    if (!wantsAdd) return;
    autoOpenedRef.current = true;
    if (data.streamer.submissionsOpen) {
      setDialogOpen(true);
    } else {
      setBanner('Submissions are currently paused by the streamer.');
    }
  }, [data, autoOpenSubmit]);

  const handleOneTapCheckin = async () => {
    if (!viewerToken) return;
    setCheckingIn(true);
    try {
      const res = await api.checkInViewer(slug, viewerToken);
      setBanner(res.message);
      await Promise.all([loadMap(), loadMyRegistration(viewerToken)]);
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Check-in failed');
    } finally {
      setCheckingIn(false);
    }
  };

  const canManage =
    auth?.accessibleMaps.some((m) => m.slug === slug) ?? false;
  const basePath = isCustomDomain ? '' : `/m/${slug}`;

  if (loading && !data) {
    return (
      <div className="app-shell container">
        <div className="card">Loading viewer map...</div>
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

  const { streamer, theme, places, countryCounts, stateCounts, totals, liveSession } = data;
  const selectedTier = selected
    ? resolveTier(selected.count, theme.tiers).tier
    : null;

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
              {streamer.displayName} &middot;{' '}
              {mode === 'live' ? "Today's stream check-ins" : 'All-time community map'}
            </p>
          </div>
        </div>

        <div className="stats-bar">
          <span className="stat-pill">
            {totals.viewers} {mode === 'live' ? 'check-ins' : 'viewers'}
          </span>
          <span className="stat-pill">{totals.countries} countries</span>
          <span className="stat-pill">{totals.states} US states</span>
        </div>

        <div className="nav-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!streamer.submissionsOpen && !myRegistration}
            onClick={() => setDialogOpen(true)}
          >
            {myRegistration
              ? 'Edit My Pin'
              : streamer.submissionsOpen
                ? '+ Add Your Pin'
                : 'Submissions Paused'}
          </button>

          {auth?.authenticated && !isCustomDomain && (
            <a
              className="btn"
              href="/account"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/account');
              }}
            >
              Account
            </a>
          )}

          {canManage ? (
            <a
              className="btn"
              href={`${basePath}/admin`}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(`${basePath}/admin`);
              }}
            >
              Dashboard
            </a>
          ) : (
            !isCustomDomain && (
              <a
                className="btn"
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/');
                }}
              >
                Home
              </a>
            )
          )}
        </div>
      </header>

      <main
        className="container"
        style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.85rem' }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.6rem',
          }}
        >
          <div style={{ display: 'inline-flex', gap: '0.35rem' }} role="group" aria-label="Map mode">
            <button
              type="button"
              className={`btn btn-sm${mode === 'all' ? ' btn-primary' : ''}`}
              aria-pressed={mode === 'all'}
              onClick={() => {
                setSelected(null);
                setMode('all');
              }}
            >
              All-time community
            </button>
            <button
              type="button"
              className={`btn btn-sm${mode === 'live' ? ' btn-primary' : ''}`}
              aria-pressed={mode === 'live'}
              onClick={() => {
                setSelected(null);
                setMode('live');
              }}
            >
              Today&apos;s stream
              {liveSession && (
                <span className="badge badge-success" style={{ marginLeft: '0.25rem' }}>
                  LIVE ({liveSession.checkins})
                </span>
              )}
            </button>
          </div>

          {myRegistration && (
            <div
              className="card"
              style={{
                padding: '0.45rem 0.75rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem',
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: '0.85rem' }}>
                Saved: <strong>{myRegistration.place.displayLabel}</strong>{' '}
                <span className="badge">{myRegistration.visibility}</span>
              </span>
              {liveSession &&
                (myRegistration.checkedInCurrentSession ? (
                  <span className="badge badge-success">
                    Checked in today!
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={checkingIn}
                    onClick={handleOneTapCheckin}
                  >
                    {checkingIn ? 'Checking in...' : "I'm watching today!"}
                  </button>
                ))}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setDialogOpen(true)}
              >
                Edit / Remove
              </button>
            </div>
          )}
        </div>

        {mode === 'live' && !liveSession && (
          <div className="alert">
            No broadcast check-in session is currently live. Switch to{' '}
            <strong>All-time community</strong> or check back during the next stream!
          </div>
        )}

        {banner && (
          <div className="alert alert-success" role="status">
            {banner}
          </div>
        )}

        <div className={`public-grid${selected ? ' has-selection' : ''}`}>
          <div className="map-stage">
            <FlatWorldMap
              theme={theme}
              places={places}
              countryCounts={countryCounts}
              stateCounts={stateCounts}
              selectedPlaceKey={selected?.place.placeKey}
              onSelectPlace={setSelected}
            />
          </div>

          {selected && (
            <aside className="card" aria-label="Selected region details">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', gap: '0.5rem' }}>
                <div>
                  <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.1rem' }}>
                    {selected.place.displayLabel}
                  </h2>
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <span className="badge">
                      {formatPrecisionLabel(selected.place.precision)}
                    </span>
                    {selectedTier && (
                      <span className="badge">
                        <span
                          className="color-swatch"
                          style={{ backgroundColor: selectedTier.color }}
                          aria-hidden="true"
                        />
                        {selected.count} {selected.count === 1 ? 'viewer' : 'viewers'} &middot; {selectedTier.label}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setSelected(null)}
                >
                  Close
                </button>
              </div>

              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
                {(['twitch', 'kick', 'youtube', 'tiktok', 'other'] as const).map((plat) =>
                  selected.platforms[plat] > 0 ? (
                    <span key={plat} className="stat-pill">
                      {plat}: {selected.platforms[plat]}
                    </span>
                  ) : null,
                )}
              </div>

              <div style={{ marginTop: '0.85rem' }}>
                {streamer.privacyMode ? (
                  <p className="hint">
                    Individual viewer names are hidden on the public map by the streamer.
                  </p>
                ) : selected.viewers.length === 0 ? (
                  <p className="hint">
                    Viewers in this region chose anonymous or private display.
                  </p>
                ) : (
                  <>
                    <h3 style={{ fontSize: '0.85rem', margin: '0 0 0.4rem', color: 'var(--text-muted)' }}>
                      Publicly recognized viewers
                    </h3>
                    <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'grid', gap: '0.25rem' }}>
                      {selected.viewers.map((v) => (
                        <li key={v.id}>
                          <span>{v.name}</span>{' '}
                          <span className="hint" style={{ display: 'inline' }}>
                            ({v.platform})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </aside>
          )}
        </div>

        <footer
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
            fontSize: '0.85rem',
            color: 'var(--text-muted)',
          }}
        >
          <span>
            Platforms: Twitch ({totals.platforms.twitch}) &middot; Kick ({totals.platforms.kick}) &middot; YouTube ({totals.platforms.youtube}) &middot; TikTok ({totals.platforms.tiktok})
          </span>
          <span>Click any pin to inspect counts &middot; Scroll to zoom, drag to pan</span>
        </footer>
      </main>

      <SubmitLocationDialog
        open={dialogOpen}
        slug={slug}
        maxPrecision={streamer.maxPrecision}
        requireApproval={streamer.requireApproval}
        liveSessionActive={Boolean(liveSession)}
        existingRegistration={myRegistration}
        viewerToken={viewerToken}
        onClose={() => setDialogOpen(false)}
        onSubmitted={(res) => {
          setBanner(res.message);
          let nextTok = viewerToken;
          if (res.viewerToken) {
            nextTok = res.viewerToken;
            setViewerToken(res.viewerToken);
            try {
              window.localStorage.setItem(viewerStorageKey(slug), res.viewerToken);
            } catch {
              // ignore storage errors
            }
          }
          loadMap();
          if (nextTok) {
            loadMyRegistration(nextTok);
          }
        }}
        onDeleted={() => {
          setMyRegistration(null);
          setViewerToken(null);
          try {
            window.localStorage.removeItem(viewerStorageKey(slug));
          } catch {
            // ignore storage errors
          }
          setBanner('Your map registration has been permanently deleted.');
          loadMap();
        }}
      />
      <AppFooter onNavigate={onNavigate} />
    </div>
  );
}
