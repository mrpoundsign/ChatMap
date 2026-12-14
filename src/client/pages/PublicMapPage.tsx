import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AuthSessionInfo,
  PlaceAggregate,
  PublicMapPayload,
} from '../../shared/types.js';
import { formatPrecisionLabel } from '../../shared/geoCodes.js';
import { resolveTier } from '../../shared/themes.js';
import { api } from '../api.js';
import { AppFooter } from '../components/AppFooter.js';
import { FlatWorldMap } from '../components/FlatWorldMap.js';
import { SubmitLocationDialog } from '../components/SubmitLocationDialog.js';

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
  const [data, setData] = useState<PublicMapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<PlaceAggregate | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [banner, setBanner] = useState('');
  const autoOpenedRef = useRef(false);

  const loadMap = useCallback(async () => {
    try {
      const payload = await api.getPublicMap(slug);
      setData(payload);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load map');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    autoOpenedRef.current = false;
    setLoading(true);
    loadMap();
  }, [loadMap]);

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

  const canManage =
    auth?.accessibleMaps.some((m) => m.slug === slug) ?? false;
  const basePath = isCustomDomain ? '' : `/m/${slug}`;

  if (loading) {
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

  const { streamer, theme, places, countryCounts, stateCounts, totals } = data;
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
              {streamer.privacyMode ? 'Privacy mode on (counts only)' : 'Community viewer map'}
            </p>
          </div>
        </div>

        <div className="stats-bar">
          <span className="stat-pill">{totals.viewers} viewers</span>
          <span className="stat-pill">{totals.cities} locations</span>
          <span className="stat-pill">{totals.countries} countries</span>
        </div>

        <div className="nav-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!streamer.submissionsOpen}
            onClick={() => setDialogOpen(true)}
          >
            {streamer.submissionsOpen ? '+ Add Your Pin' : 'Submissions Paused'}
          </button>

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
            <aside className="card" aria-label="Selected city details">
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
                {(['twitch', 'youtube', 'tiktok', 'kick', 'other'] as const).map((plat) =>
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
                ) : (
                  <>
                    <h3 style={{ fontSize: '0.85rem', margin: '0 0 0.4rem', color: 'var(--text-muted)' }}>
                      Viewers here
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
            Platforms: Twitch ({totals.platforms.twitch}) &middot; YouTube ({totals.platforms.youtube}) &middot; TikTok ({totals.platforms.tiktok}) &middot; Kick ({totals.platforms.kick})
          </span>
          <span>Click any pin to inspect city counts &middot; Scroll to zoom, drag to pan</span>
        </footer>
      </main>

      <SubmitLocationDialog
        open={dialogOpen}
        slug={slug}
        requireApproval={streamer.requireApproval}
        onClose={() => setDialogOpen(false)}
        onSubmitted={(res) => {
          setBanner(res.message);
          if (res.status === 'approved') {
            loadMap();
          }
        }}
      />
      <AppFooter onNavigate={onNavigate} />
    </div>
  );
}
