import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatPrecisionLabel } from '../../shared/geoCodes.js';
import { MAP_PRESETS } from '../../shared/themes.js';
import type {
  AdminAnalyticsPayload,
  AdminOverviewPayload,
  AuthProvider,
  AuthSessionInfo,
  LocationPrecision,
  MapDataMode,
  MapPresetId,
  MapTheme,
  MapTier,
  MapViewPreset,
  PhysicalPinRow,
  PinStyle,
  Platform,
  PublicMapPayload,
  SubmissionRow,
} from '../../shared/types.js';
import { api } from '../api.js';
import { AppFooter } from '../components/AppFooter.js';
import { FlatWorldMap } from '../components/FlatWorldMap.js';
import {
  ShareLinksDialog,
  buildShareUrls,
} from '../components/ShareLinksDialog.js';
import { useDialogLightDismiss } from '../utils/dialogHelpers.js';

interface AdminDashboardProps {
  slug: string;
  isCustomDomain: boolean;
  auth: AuthSessionInfo | null;
  onRefreshAuth: () => Promise<void>;
  onNavigate: (path: string) => void;
}

type AdminTab = 'queue' | 'analytics' | 'physical' | 'customizer' | 'settings';

const PROVIDER_LABELS: Record<AuthProvider, string> = {
  twitch: 'Twitch',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  kick: 'Kick',
};

export function AdminDashboard({
  slug,
  isCustomDomain,
  auth,
  onRefreshAuth,
  onNavigate,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('queue');
  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalyticsPayload | null>(null);
  const [publicMap, setPublicMap] = useState<PublicMapPayload | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [physicalPins, setPhysicalPins] = useState<PhysicalPinRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Queue state
  const [statusFilter, setStatusFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [queueSearch, setQueueSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingSub, setEditingSub] = useState<SubmissionRow | null>(null);

  // Physical checklist state
  const [pinFilter, setPinFilter] = useState<'action' | 'unpinned' | 'changed' | 'all'>('action');
  const [pinNotes, setPinNotes] = useState<Record<string, string>>({});

  // Customizer state
  const [draftTheme, setDraftTheme] = useState<MapTheme | null>(null);

  // Settings state
  const [mapTitle, setMapTitle] = useState('');
  const [slugInput, setSlugInput] = useState('');
  const [privacyMode, setPrivacyMode] = useState(false);
  const [requireApproval, setRequireApproval] = useState(true);
  const [submissionsOpen, setSubmissionsOpen] = useState(true);
  const [physicalMapEnabled, setPhysicalMapEnabled] = useState(false);
  const [maxPrecision, setMaxPrecision] = useState<LocationPrecision>('state');
  const [milestoneDelaySeconds, setMilestoneDelaySeconds] = useState(30);
  const [revealedBotKey, setRevealedBotKey] = useState('');
  const [modProvider, setModProvider] = useState<AuthProvider>('twitch');
  const [modInput, setModInput] = useState('');
  const [domainInput, setDomainInput] = useState('');
  const [obsTransparent, setObsTransparent] = useState(false);
  const [obsHideHud, setObsHideHud] = useState(false);
  const [obsMode, setObsMode] = useState<MapDataMode>('all');
  const [obsLayout, setObsLayout] = useState<'horizontal' | 'vertical'>('horizontal');
  const [obsMilestones, setObsMilestones] = useState(true);
  const [shareOpen, setShareOpen] = useState(false);

  const basePath = isCustomDomain ? '' : `/m/${slug}`;

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, an, mapData, subsRes, pinsRes] = await Promise.all([
        api.getAdminOverview(slug),
        api.getAnalytics(slug),
        api.getPublicMap(slug),
        api.getSubmissions(slug, statusFilter === 'all' ? undefined : statusFilter),
        api.getPhysicalPins(slug),
      ]);
      setOverview(ov);
      setAnalytics(an);
      setPublicMap(mapData);
      setSubmissions(subsRes.submissions);
      setPhysicalPins(pinsRes.pins);
      setDraftTheme(ov.theme);
      setMapTitle(ov.streamer.mapTitle);
      setSlugInput(ov.streamer.slug);
      setPrivacyMode(ov.streamer.privacyMode);
      setRequireApproval(ov.streamer.requireApproval);
      setSubmissionsOpen(ov.streamer.submissionsOpen);
      setPhysicalMapEnabled(ov.streamer.physicalMapEnabled);
      setMaxPrecision(ov.streamer.maxPrecision);
      setMilestoneDelaySeconds(ov.streamer.milestoneDelaySeconds);
      if (!ov.streamer.physicalMapEnabled) {
        setTab((prev) => (prev === 'physical' ? 'queue' : prev));
      }
      setDomainInput(ov.customDomain.domain ?? '');
      const notesObj: Record<string, string> = {};
      for (const p of pinsRes.pins) {
        notesObj[p.place.placeKey] = p.pinNote;
      }
      setPinNotes(notesObj);
      setSelectedIds(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [slug, statusFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  const filteredSubmissions = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    if (!q) return submissions;
    return submissions.filter(
      (s) =>
        s.viewerName.toLowerCase().includes(q) ||
        s.place.displayLabel.toLowerCase().includes(q) ||
        s.platform.toLowerCase().includes(q),
    );
  }, [submissions, queueSearch]);

  const filteredPins = useMemo(() => {
    return physicalPins.filter((p) => {
      if (pinFilter === 'action') return p.pinStatus !== 'synced';
      if (pinFilter === 'unpinned') return p.pinStatus === 'unpinned';
      if (pinFilter === 'changed') {
        return p.pinStatus === 'color_changed' || p.pinStatus === 'count_changed';
      }
      return true;
    });
  }, [physicalPins, pinFilter]);

  const handleRowStatus = async (id: string, status: 'approved' | 'rejected') => {
    await api.patchSubmission(slug, id, { status });
    notify(status === 'approved' ? 'Pin approved!' : 'Submission rejected.');
    await loadAll();
  };

  const handleBulk = async (status: 'approved' | 'rejected') => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    await api.bulkSubmissions(slug, ids, status);
    notify(`Updated ${ids.length} submissions.`);
    await loadAll();
  };

  const handleDeleteSubmission = async (id: string) => {
    await api.deleteSubmission(slug, id);
    notify('Submission deleted.');
    await loadAll();
  };

  const handlePinSave = async (row: PhysicalPinRow, nextPinnedCount: number) => {
    const note = pinNotes[row.place.placeKey] ?? row.pinNote;
    await api.savePhysicalPin(slug, row.place.placeKey, nextPinnedCount, note);
    notify(
      nextPinnedCount > 0
        ? `Marked ${row.place.city} pinned (${nextPinnedCount})`
        : `Unpinned ${row.place.city}`,
    );
    await loadAll();
  };

  const handleSaveTheme = async () => {
    if (!draftTheme) return;
    await api.saveSettings(slug, { theme: draftTheme });
    notify('Saved map color theme!');
    await loadAll();
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.saveSettings(slug, {
      mapTitle,
      slug: slugInput,
      privacyMode,
      requireApproval,
      submissionsOpen,
      physicalMapEnabled,
      maxPrecision,
      milestoneDelaySeconds,
    });
    notify('Settings saved!');
    await onRefreshAuth();
    if (res.slug !== slug && !isCustomDomain) {
      onNavigate(`/m/${res.slug}/admin`);
    } else {
      await loadAll();
    }
  };

  if (loading && !overview) {
    return (
      <div className="app-shell container">
        <div className="card">Loading dashboard...</div>
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div className="app-shell container">
        <div className="card" style={{ display: 'grid', gap: '0.75rem' }}>
          <h1 style={{ margin: 0, fontSize: '1.25rem' }}>Streamer &amp; Mod Dashboard</h1>
          <div className="alert alert-error" role="alert">
            {error}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {auth?.configuredProviders.twitch && (
              <a
                className="btn btn-primary"
                href={`/api/auth/twitch?returnTo=${encodeURIComponent(`${basePath}/admin`)}`}
              >
                Sign in with Twitch
              </a>
            )}
            {auth?.configuredProviders.youtube && (
              <a
                className="btn btn-primary"
                href={`/api/auth/youtube?returnTo=${encodeURIComponent(`${basePath}/admin`)}`}
              >
                Sign in with YouTube
              </a>
            )}
            {auth?.configuredProviders.tiktok && (
              <a
                className="btn btn-primary"
                href={`/api/auth/tiktok?returnTo=${encodeURIComponent(`${basePath}/admin`)}`}
              >
                Sign in with TikTok
              </a>
            )}
            {auth?.configuredProviders.kick && (
              <a
                className="btn btn-primary"
                href={`/api/auth/kick?returnTo=${encodeURIComponent(`${basePath}/admin`)}`}
              >
                Sign in with Kick
              </a>
            )}
            <a
              className="btn"
              href={basePath || '/'}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(basePath || '/');
              }}
            >
              Back to Map
            </a>
            {!isCustomDomain && (
              <a
                className="btn"
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/');
                }}
              >
                Home / Dev Login
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!overview) return null;

  const isOwner = overview.role === 'owner';
  const shareUrls = buildShareUrls(
    overview.streamer.slug,
    overview.customDomain.domain,
    Boolean(overview.customDomain.domain),
  );
  const overlayQuery = [
    obsMode === 'live' ? 'mode=live' : '',
    obsLayout === 'vertical' ? 'layout=vertical' : '',
    obsTransparent ? 'transparent=1' : '',
    obsHideHud ? 'hud=0' : '',
    !obsMilestones ? 'milestones=0' : '',
  ]
    .filter(Boolean)
    .join('&');
  const overlayUrl = `${window.location.origin}${basePath}/overlay${overlayQuery ? `?${overlayQuery}` : ''}`;

  return (
    <div className="app-shell">
      <header className="topbar no-print">
        <div className="brand-group">
          <div className="avatar" aria-hidden="true">
            {overview.streamer.displayName.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <h1 className="brand-title">{overview.streamer.mapTitle} — Dashboard</h1>
            <p className="brand-subtitle">
              Role: <strong>{overview.role}</strong> &middot; /m/{overview.streamer.slug}
            </p>
          </div>
        </div>

        <div className="nav-actions">
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => setShareOpen(true)}
          >
            Share Links &amp; QR
          </button>
          <a
            className="btn btn-sm"
            href={basePath || '/'}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(basePath || '/');
            }}
          >
            Public Map
          </a>
          <a
            className="btn btn-sm"
            href={`${basePath}/overlay`}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(`${basePath}/overlay`);
            }}
          >
            OBS Overlay
          </a>
          {!isCustomDomain && (
            <>
              <a
                className="btn btn-sm"
                href="/account"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('/account');
                }}
              >
                Account
              </a>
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
            </>
          )}
        </div>
      </header>

      <main className="container" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {toast && (
          <div className="alert alert-success no-print" role="status">
            {toast}
          </div>
        )}

        <div
          className="card no-print"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.65rem',
            padding: '0.75rem 1rem',
          }}
        >
          <div>
            {overview.liveSession ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className="badge badge-success">LIVE STREAM CHECK-IN ACTIVE</span>
                <strong>{overview.liveSession.checkins}</strong> check-ins &middot;{' '}
                <strong>{overview.liveSession.countries}</strong> countries &middot;{' '}
                <strong>{overview.liveSession.states}</strong> states
              </div>
            ) : (
              <div>
                <strong>Today&apos;s Stream Check-In is Offline</strong>{' '}
                <span className="hint" style={{ display: 'inline' }}>
                  Start a live session manually or let TownCrier / Streamer.bot open one when you go live.
                </span>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            {overview.liveSession ? (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={async () => {
                  await api.endStreamSession(slug);
                  notify('Ended live stream check-in session.');
                  await loadAll();
                }}
              >
                End Stream Check-In
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={async () => {
                  await api.startStreamSession(slug);
                  notify('Started live stream check-in session!');
                  await loadAll();
                }}
              >
                Start Stream Check-In
              </button>
            )}
          </div>
        </div>

        <div className="tabs no-print" role="tablist" aria-label="Dashboard sections">
          <button
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={tab === 'queue'}
            onClick={() => setTab('queue')}
          >
            Approval Queue
            <span className="badge badge-warn">{overview.counts.pending}</span>
          </button>

          <button
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={tab === 'analytics'}
            onClick={() => setTab('analytics')}
          >
            Analytics &amp; Sessions
          </button>

          {overview.streamer.physicalMapEnabled && (
            <button
              type="button"
              role="tab"
              className="tab-btn"
              aria-selected={tab === 'physical'}
              onClick={() => setTab('physical')}
            >
              Physical Map Checklist
              <span className="badge badge-danger">{overview.counts.needsPinAction}</span>
            </button>
          )}

          {isOwner && (
            <>
              <button
                type="button"
                role="tab"
                className="tab-btn"
                aria-selected={tab === 'customizer'}
                onClick={() => setTab('customizer')}
              >
                Map Customizer
              </button>
              <button
                type="button"
                role="tab"
                className="tab-btn"
                aria-selected={tab === 'settings'}
                onClick={() => setTab('settings')}
              >
                Settings &amp; Custom Domain
              </button>
            </>
          )}
        </div>

        {/* TAB 1: APPROVAL QUEUE */}
        {tab === 'queue' && (
          <section className="card" style={{ display: 'grid', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                {(['pending', 'approved', 'rejected', 'all'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`btn btn-sm${statusFilter === st ? ' btn-primary' : ''}`}
                    onClick={() => setStatusFilter(st)}
                  >
                    {st[0]!.toUpperCase() + st.slice(1)} (
                    {st === 'all'
                      ? overview.counts.pending + overview.counts.approved + overview.counts.rejected
                      : overview.counts[st]}
                    )
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="search"
                  className="input"
                  style={{ width: '220px' }}
                  placeholder="Filter name or city..."
                  aria-label="Filter submissions"
                  value={queueSearch}
                  onChange={(e) => setQueueSearch(e.target.value)}
                />
                {selectedIds.size > 0 && (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => handleBulk('approved')}
                    >
                      Approve ({selectedIds.size})
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => handleBulk('rejected')}
                    >
                      Reject ({selectedIds.size})
                    </button>
                  </>
                )}
              </div>
            </div>

            {filteredSubmissions.length === 0 ? (
              <p className="hint">No submissions match this filter.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>
                        <input
                          type="checkbox"
                          aria-label="Select all visible submissions"
                          checked={
                            filteredSubmissions.length > 0 &&
                            filteredSubmissions.every((s) => selectedIds.has(s.id))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds(new Set(filteredSubmissions.map((s) => s.id)));
                            } else {
                              setSelectedIds(new Set());
                            }
                          }}
                        />
                      </th>
                      <th>Viewer</th>
                      <th>Privacy</th>
                      <th>Handles / Platform</th>
                      <th>Location</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSubmissions.map((sub) => (
                      <tr key={sub.id}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Select ${sub.viewerName || 'anonymous'} in ${sub.place.displayLabel}`}
                            checked={selectedIds.has(sub.id)}
                            onChange={(e) => {
                              const next = new Set(selectedIds);
                              if (e.target.checked) next.add(sub.id);
                              else next.delete(sub.id);
                              setSelectedIds(next);
                            }}
                          />
                        </td>
                        <td>
                          {sub.viewerName || <span className="hint">Anonymous</span>}
                          {sub.autoCheckin && (
                            <div>
                              <span className="badge">auto !checkin</span>
                            </div>
                          )}
                        </td>
                        <td>
                          <span className="badge">{sub.visibility}</span>
                        </td>
                        <td>
                          {sub.handles.length > 0 ? (
                            <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                              {sub.handles.map((h) => (
                                <span key={`${h.platform}:${h.handle}`} className="badge">
                                  {h.platform}:{h.handle}
                                </span>
                              ))}
                            </div>
                          ) : (
                            sub.platform
                          )}
                        </td>
                        <td>
                          {sub.place.displayLabel}{' '}
                          <span className="badge">
                            {formatPrecisionLabel(sub.place.precision)}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              sub.status === 'approved'
                                ? 'badge-success'
                                : sub.status === 'rejected'
                                  ? 'badge-danger'
                                  : 'badge-warn'
                            }`}
                          >
                            {sub.status}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                            {sub.status !== 'approved' && (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                onClick={() => handleRowStatus(sub.id, 'approved')}
                              >
                                Approve
                              </button>
                            )}
                            {sub.status !== 'rejected' && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => handleRowStatus(sub.id, 'rejected')}
                              >
                                Reject
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setEditingSub(sub)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-danger"
                              onClick={() => handleDeleteSubmission(sub.id)}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB: ANALYTICS & STREAM SESSIONS */}
        {tab === 'analytics' && analytics && (
          <section style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ display: 'grid', gap: '0.75rem', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))' }}>
              <div className="card">
                <div className="hint">Total Registered</div>
                <strong style={{ fontSize: '1.5rem' }}>{analytics.allTime.totalRegistered}</strong>
              </div>
              <div className="card">
                <div className="hint">Countries / US States</div>
                <strong style={{ fontSize: '1.5rem' }}>
                  {analytics.allTime.countries} / {analytics.allTime.states}
                </strong>
              </div>
              <div className="card">
                <div className="hint">New Last 30 Days</div>
                <strong style={{ fontSize: '1.5rem' }}>{analytics.allTime.newLast30Days}</strong>
              </div>
              <div className="card">
                <div className="hint">Returning Viewers (2+)</div>
                <strong style={{ fontSize: '1.5rem' }}>{analytics.allTime.returningViewers}</strong>
              </div>
              <div className="card">
                <div className="hint">Lifetime Check-Ins</div>
                <strong style={{ fontSize: '1.5rem' }}>{analytics.allTime.lifetimeCheckins}</strong>
              </div>
              <div className="card">
                <div className="hint">Auto Check-In Opt-In</div>
                <strong style={{ fontSize: '1.5rem' }}>{analytics.allTime.autoCheckinOptIn}</strong>
              </div>
            </div>

            <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))' }}>
              <div className="card" style={{ display: 'grid', gap: '0.5rem' }}>
                <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Privacy Tier Breakdown</h2>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <span className="stat-pill">Anonymous: {analytics.allTime.visibility.anonymous}</span>
                  <span className="stat-pill">Private: {analytics.allTime.visibility.private}</span>
                  <span className="stat-pill">Public: {analytics.allTime.visibility.public}</span>
                </div>
                <h3 style={{ margin: '0.4rem 0 0', fontSize: '0.95rem' }}>Viewership by Platform</h3>
                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <span className="stat-pill">Twitch: {analytics.allTime.platforms.twitch}</span>
                  <span className="stat-pill">Kick: {analytics.allTime.platforms.kick}</span>
                  <span className="stat-pill">YouTube: {analytics.allTime.platforms.youtube}</span>
                  <span className="stat-pill">TikTok: {analytics.allTime.platforms.tiktok}</span>
                  <span className="stat-pill">Other: {analytics.allTime.platforms.other}</span>
                </div>
              </div>

              <div className="card" style={{ display: 'grid', gap: '0.5rem' }}>
                <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Most Diverse Broadcast</h2>
                {analytics.mostDiverseSession ? (
                  <p style={{ margin: 0 }}>
                    <strong>{analytics.mostDiverseSession.countries} countries</strong> &amp;{' '}
                    <strong>{analytics.mostDiverseSession.states} US states</strong> ({analytics.mostDiverseSession.checkins} check-ins)
                    <span className="hint">
                      Started {new Date(analytics.mostDiverseSession.startedAt).toLocaleString()}
                    </span>
                  </p>
                ) : (
                  <p className="hint" style={{ margin: 0 }}>
                    Start a stream check-in session to track per-broadcast diversity.
                  </p>
                )}

                {analytics.monthlyGrowth.length > 0 && (
                  <>
                    <h3 style={{ margin: '0.4rem 0 0', fontSize: '0.95rem' }}>Monthly Growth</h3>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      {analytics.monthlyGrowth.map((m) => (
                        <span key={m.month} className="badge">
                          {m.month}: +{m.registrations} regs / {m.checkins} check-ins
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="card" style={{ display: 'grid', gap: '0.65rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Recent Stream Sessions</h2>
              {analytics.recentSessions.length === 0 ? (
                <p className="hint" style={{ margin: 0 }}>No stream check-in sessions recorded yet.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Started</th>
                        <th>Status</th>
                        <th>Check-Ins</th>
                        <th>Countries</th>
                        <th>US States</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.recentSessions.map((s) => (
                        <tr key={s.id}>
                          <td>{new Date(s.startedAt).toLocaleString()}</td>
                          <td>
                            <span className={`badge ${s.status === 'live' ? 'badge-success' : ''}`}>
                              {s.status}
                            </span>
                          </td>
                          <td>{s.checkins}</td>
                          <td>{s.countries}</td>
                          <td>{s.states}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 2: PHYSICAL WALL-MAP PIN CHECKLIST */}
        {tab === 'physical' && overview.streamer.physicalMapEnabled && (
          <section className="card" style={{ display: 'grid', gap: '0.9rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.15rem' }}>
                  Physical Wall-Map Pin Checklist
                </h2>
                <p className="hint" style={{ margin: '0.2rem 0 0' }}>
                  Grouped Country &rarr; State &rarr; City. Viewer names always appear here for you
                  even if Public Privacy Mode is turned on.
                </p>
              </div>

              <div className="nav-actions no-print">
                <a
                  className="btn btn-sm"
                  href={`/api/admin/${encodeURIComponent(slug)}/export.csv`}
                >
                  Download CSV
                </a>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => window.print()}
                >
                  Print Checklist
                </button>
              </div>
            </div>

            <div className="no-print" style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {(
                [
                  ['action', 'Needs Pin / Update'],
                  ['unpinned', 'Unpinned Only'],
                  ['changed', 'Color or Count Changed'],
                  ['all', 'All Locations'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`btn btn-sm${pinFilter === key ? ' btn-primary' : ''}`}
                  onClick={() => setPinFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            {filteredPins.length === 0 ? (
              <p className="hint">
                {pinFilter === 'action'
                  ? 'All physical pins on your wall map are up to date!'
                  : 'No locations match this filter.'}
              </p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Country / Region / City</th>
                      <th>Viewers (Approved)</th>
                      <th>Recommended Pushpin</th>
                      <th>Physical Status</th>
                      <th className="no-print">Notes &amp; Mark Pinned</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPins.map((row) => (
                      <tr key={row.place.placeKey}>
                        <td>
                          <strong>
                            {row.place.city ||
                              row.place.county ||
                              row.place.state ||
                              row.place.country}
                          </strong>{' '}
                          <span className="badge">
                            {formatPrecisionLabel(row.place.precision)}
                          </span>
                          <div className="hint">
                            {[row.place.state || row.place.stateCode, row.place.country]
                              .filter(Boolean)
                              .join(', ')}
                          </div>
                        </td>
                        <td>
                          <strong>{row.approvedCount}</strong> total
                          <div className="hint">
                            {row.viewers
                              .map((v) => `${v.name} (${v.platform})`)
                              .join(', ')}
                          </div>
                        </td>
                        <td>
                          <span className="badge">
                            <span
                              className="color-swatch"
                              style={{ backgroundColor: row.currentTier.color }}
                              aria-hidden="true"
                            />
                            {row.currentTier.label}
                          </span>
                        </td>
                        <td>
                          {row.pinStatus === 'unpinned' && (
                            <span className="badge badge-danger">Needs Pin</span>
                          )}
                          {row.pinStatus === 'color_changed' && (
                            <span className="badge badge-warn">
                              Swap Pin Color: {row.pinnedCount} &rarr; {row.approvedCount}
                            </span>
                          )}
                          {row.pinStatus === 'count_changed' && (
                            <span className="badge badge-warn">
                              Update Count: {row.pinnedCount} &rarr; {row.approvedCount}
                            </span>
                          )}
                          {row.pinStatus === 'synced' && (
                            <span className="badge badge-success">
                              Pinned ({row.pinnedCount})
                            </span>
                          )}
                        </td>
                        <td className="no-print">
                          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
                            <input
                              type="text"
                              className="input"
                              style={{ width: '150px', padding: '0.3rem 0.45rem', fontSize: '0.82rem' }}
                              placeholder="Wall map note..."
                              aria-label={`Note for ${row.place.displayLabel}`}
                              value={pinNotes[row.place.placeKey] ?? ''}
                              onChange={(e) =>
                                setPinNotes((prev) => ({
                                  ...prev,
                                  [row.place.placeKey]: e.target.value,
                                }))
                              }
                            />
                            {row.pinStatus !== 'synced' ? (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                onClick={() => handlePinSave(row, row.approvedCount)}
                              >
                                Mark Pinned ({row.approvedCount})
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => handlePinSave(row, 0)}
                              >
                                Unpin
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 3: FLAT MAP CUSTOMIZER */}
        {tab === 'customizer' && isOwner && draftTheme && (
          <section className="customizer-grid">
            <div className="card" style={{ display: 'grid', gap: '0.85rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Colorize Your Flat Map</h2>
                <button type="button" className="btn btn-sm btn-primary" onClick={handleSaveTheme}>
                  Save Style
                </button>
              </div>

              <div>
                <strong style={{ fontSize: '0.85rem' }}>One-Click Presets</strong>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.4rem' }}>
                  {(Object.keys(MAP_PRESETS) as Array<Exclude<MapPresetId, 'custom'>>).map(
                    (presetKey) => (
                      <button
                        key={presetKey}
                        type="button"
                        className={`btn btn-sm${draftTheme.presetId === presetKey ? ' btn-primary' : ''}`}
                        onClick={() => setDraftTheme({ ...MAP_PRESETS[presetKey].theme })}
                      >
                        {MAP_PRESETS[presetKey].name}
                      </button>
                    ),
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gap: '0.5rem' }}>
                <label className="color-row">
                  <span>Transparent Ocean (for OBS)</span>
                  <input
                    type="checkbox"
                    checked={draftTheme.transparentOcean}
                    onChange={(e) =>
                      setDraftTheme({
                        ...draftTheme,
                        presetId: 'custom',
                        transparentOcean: e.target.checked,
                      })
                    }
                  />
                </label>

                {!draftTheme.transparentOcean && (
                  <label className="color-row">
                    <span>Ocean Color</span>
                    <input
                      type="color"
                      className="color-input"
                      value={draftTheme.oceanColor}
                      onChange={(e) =>
                        setDraftTheme({
                          ...draftTheme,
                          presetId: 'custom',
                          oceanColor: e.target.value,
                        })
                      }
                    />
                  </label>
                )}

                <label className="color-row">
                  <span>Landmass Color</span>
                  <input
                    type="color"
                    className="color-input"
                    value={draftTheme.landColor}
                    onChange={(e) =>
                      setDraftTheme({
                        ...draftTheme,
                        presetId: 'custom',
                        landColor: e.target.value,
                      })
                    }
                  />
                </label>

                <label className="color-row">
                  <span>Border Color</span>
                  <input
                    type="color"
                    className="color-input"
                    value={draftTheme.borderColor}
                    onChange={(e) =>
                      setDraftTheme({
                        ...draftTheme,
                        presetId: 'custom',
                        borderColor: e.target.value,
                      })
                    }
                  />
                </label>

                <label className="color-row">
                  <span>Collapse Region Pins When Zoomed Out</span>
                  <input
                    type="checkbox"
                    checked={draftTheme.clusterPins}
                    onChange={(e) =>
                      setDraftTheme({
                        ...draftTheme,
                        presetId: 'custom',
                        clusterPins: e.target.checked,
                      })
                    }
                  />
                </label>

                <label className="color-row">
                  <span>Show US State Borders</span>
                  <input
                    type="checkbox"
                    checked={draftTheme.showUsStates}
                    onChange={(e) =>
                      setDraftTheme({
                        ...draftTheme,
                        presetId: 'custom',
                        showUsStates: e.target.checked,
                      })
                    }
                  />
                </label>

                <label className="color-row">
                  <span>Show Atlas Gridlines</span>
                  <input
                    type="checkbox"
                    checked={draftTheme.showGraticule}
                    onChange={(e) =>
                      setDraftTheme({
                        ...draftTheme,
                        presetId: 'custom',
                        showGraticule: e.target.checked,
                      })
                    }
                  />
                </label>

                <label className="color-row">
                  <span>Shade Regions by Viewer Count</span>
                  <input
                    type="checkbox"
                    checked={draftTheme.choroplethEnabled}
                    onChange={(e) =>
                      setDraftTheme({
                        ...draftTheme,
                        presetId: 'custom',
                        choroplethEnabled: e.target.checked,
                      })
                    }
                  />
                </label>

                {draftTheme.choroplethEnabled && (
                  <>
                    <label className="color-row">
                      <span>Region Shade (Low)</span>
                      <input
                        type="color"
                        className="color-input"
                        value={draftTheme.choroplethLowColor}
                        onChange={(e) =>
                          setDraftTheme({
                            ...draftTheme,
                            presetId: 'custom',
                            choroplethLowColor: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="color-row">
                      <span>Region Shade (High)</span>
                      <input
                        type="color"
                        className="color-input"
                        value={draftTheme.choroplethHighColor}
                        onChange={(e) =>
                          setDraftTheme({
                            ...draftTheme,
                            presetId: 'custom',
                            choroplethHighColor: e.target.value,
                          })
                        }
                      />
                    </label>
                  </>
                )}

                <div className="field">
                  <label htmlFor="pin-style-select">Pin Style</label>
                  <select
                    id="pin-style-select"
                    className="select"
                    value={draftTheme.pinStyle}
                    onChange={(e) =>
                      setDraftTheme({
                        ...draftTheme,
                        presetId: 'custom',
                        pinStyle: e.target.value as PinStyle,
                      })
                    }
                  >
                    <option value="pushpin">Pushpin (Wall-Map Style)</option>
                    <option value="dot">Clean Dot</option>
                    <option value="badge">Numbered Count Badge</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="default-view-select">Default Map Framing</label>
                  <select
                    id="default-view-select"
                    className="select"
                    value={draftTheme.defaultView}
                    onChange={(e) =>
                      setDraftTheme({
                        ...draftTheme,
                        presetId: 'custom',
                        defaultView: e.target.value as MapViewPreset,
                      })
                    }
                  >
                    <option value="world">World</option>
                    <option value="north_america">North America</option>
                    <option value="europe">Europe</option>
                    <option value="asia_pacific">Asia-Pacific</option>
                    <option value="south_america">South America</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gap: '0.45rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '0.85rem' }}>Viewer Count Color Tiers</strong>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={draftTheme.tiers.length >= 8}
                    onClick={() => {
                      const last = draftTheme.tiers[draftTheme.tiers.length - 1];
                      const nextMin = (last?.minCount ?? 1) + 5;
                      const nextTiers: MapTier[] = [
                        ...draftTheme.tiers,
                        { minCount: nextMin, label: `${nextMin}+ viewers`, color: '#f43f5e' },
                      ];
                      setDraftTheme({ ...draftTheme, presetId: 'custom', tiers: nextTiers });
                    }}
                  >
                    + Tier
                  </button>
                </div>
                {draftTheme.tiers.map((tier, idx) => (
                  <div
                    key={idx}
                    style={{ display: 'grid', gridTemplateColumns: '64px 1fr 44px auto', gap: '0.35rem', alignItems: 'center' }}
                  >
                    <input
                      type="number"
                      min={1}
                      className="input"
                      aria-label={`Tier ${idx + 1} minimum count`}
                      disabled={idx === 0}
                      value={tier.minCount}
                      onChange={(e) => {
                        const next = draftTheme.tiers.map((t, i) =>
                          i === idx ? { ...t, minCount: Math.max(1, Number(e.target.value) || 1) } : t,
                        );
                        setDraftTheme({ ...draftTheme, presetId: 'custom', tiers: next });
                      }}
                    />
                    <input
                      type="text"
                      className="input"
                      aria-label={`Tier ${idx + 1} label`}
                      value={tier.label}
                      onChange={(e) => {
                        const next = draftTheme.tiers.map((t, i) =>
                          i === idx ? { ...t, label: e.target.value } : t,
                        );
                        setDraftTheme({ ...draftTheme, presetId: 'custom', tiers: next });
                      }}
                    />
                    <input
                      type="color"
                      className="color-input"
                      aria-label={`Tier ${idx + 1} color`}
                      value={tier.color}
                      onChange={(e) => {
                        const next = draftTheme.tiers.map((t, i) =>
                          i === idx ? { ...t, color: e.target.value } : t,
                        );
                        setDraftTheme({ ...draftTheme, presetId: 'custom', tiers: next });
                      }}
                    />
                    {idx > 0 ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => {
                          const next = draftTheme.tiers.filter((_, i) => i !== idx);
                          setDraftTheme({ ...draftTheme, presetId: 'custom', tiers: next });
                        }}
                      >
                        x
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="card" style={{ display: 'grid', gap: '0.65rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>Live Map Preview</strong>
                <span className="hint">Updates instantly before saving</span>
              </div>
              <FlatWorldMap
                theme={draftTheme}
                places={publicMap?.places ?? []}
                countryCounts={publicMap?.countryCounts ?? {}}
                stateCounts={publicMap?.stateCounts ?? {}}
                heightStyle="480px"
              />
            </div>
          </section>
        )}

        {/* TAB 4: SETTINGS, MODS & CUSTOM DOMAIN */}
        {tab === 'settings' && isOwner && (
          <section style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))' }}>
            <form className="card" style={{ display: 'grid', gap: '0.8rem' }} onSubmit={handleSaveSettings}>
              <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Map &amp; Moderation Settings</h2>

              <div className="field">
                <label htmlFor="settings-title">Map Title</label>
                <input
                  id="settings-title"
                  className="input"
                  required
                  maxLength={80}
                  value={mapTitle}
                  onChange={(e) => setMapTitle(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="settings-slug">Public URL Slug</label>
                <span className="hint">Used in /m/{slugInput}</span>
                <input
                  id="settings-slug"
                  className="input"
                  required
                  value={slugInput}
                  onChange={(e) => setSlugInput(e.target.value.toLowerCase())}
                />
              </div>

              <div className="field">
                <label htmlFor="settings-max-precision">Maximum Viewer Location Detail</label>
                <span className="hint">
                  Cap how specific viewer locations can be (recommended: Country + State/Region for
                  viewer privacy).
                </span>
                <select
                  id="settings-max-precision"
                  className="select"
                  value={maxPrecision}
                  onChange={(e) => setMaxPrecision(e.target.value as LocationPrecision)}
                >
                  <option value="country">Country Only</option>
                  <option value="state">Country + State / Region (Recommended)</option>
                  <option value="county">Up to County / District</option>
                  <option value="city">Up to City / Town</option>
                </select>
              </div>

              <div className="field">
                <label htmlFor="settings-milestone-delay">
                  Milestone Celebration Delay (seconds)
                </label>
                <span className="hint">
                  Delays &ldquo;New Country / State Unlocked&rdquo; OBS popups (default 30s) so
                  locations aren&apos;t linked to a viewer who just checked in.
                </span>
                <input
                  id="settings-milestone-delay"
                  type="number"
                  min={0}
                  max={300}
                  className="input"
                  value={milestoneDelaySeconds}
                  onChange={(e) => setMilestoneDelaySeconds(Number(e.target.value) || 0)}
                />
              </div>

              <label className="color-row">
                <span>Require Mod Approval for public usernames (anon &amp; private post immediately)</span>
                <input
                  type="checkbox"
                  checked={requireApproval}
                  onChange={(e) => setRequireApproval(e.target.checked)}
                />
              </label>

              <label className="color-row">
                <span>Public Privacy Mode (hide viewer names publicly)</span>
                <input
                  type="checkbox"
                  checked={privacyMode}
                  onChange={(e) => setPrivacyMode(e.target.checked)}
                />
              </label>

              <label className="color-row">
                <span>Submissions Open</span>
                <input
                  type="checkbox"
                  checked={submissionsOpen}
                  onChange={(e) => setSubmissionsOpen(e.target.checked)}
                />
              </label>

              <div className="field">
                <label className="color-row" htmlFor="settings-physical-map">
                  <span>Enable Physical Wall-Map Pin Checklist</span>
                  <input
                    id="settings-physical-map"
                    type="checkbox"
                    checked={physicalMapEnabled}
                    onChange={(e) => setPhysicalMapEnabled(e.target.checked)}
                  />
                </label>
                <span className="hint">
                  Adds a checklist tab (grouped by Country &rarr; State &rarr; City) to help you
                  place real pushpins on a physical map behind you on stream and notifies you when
                  a city&apos;s viewer count crosses into a new pin color tier.
                </span>
              </div>

              <button type="submit" className="btn btn-primary">
                Save Settings
              </button>
            </form>

            <div style={{ display: 'grid', gap: '1rem' }}>
              <div className="card" style={{ display: 'grid', gap: '0.7rem' }}>
                <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Viewer Share Links</h2>
                <p className="hint" style={{ margin: 0 }}>
                  Give chat the <strong>/join</strong> link to jump straight into adding their pin.
                </p>
                <div className="field">
                  <label htmlFor="settings-join-url">Direct Add-Pin Link</label>
                  <div style={{ display: 'flex', gap: '0.45rem' }}>
                    <input
                      id="settings-join-url"
                      type="text"
                      readOnly
                      className="input"
                      value={shareUrls.joinUrl}
                    />
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => {
                        navigator.clipboard?.writeText(shareUrls.joinUrl);
                        notify('Copied direct /join link!');
                      }}
                    >
                      Copy
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="settings-map-url">Public Map Link</label>
                  <div style={{ display: 'flex', gap: '0.45rem' }}>
                    <input
                      id="settings-map-url"
                      type="text"
                      readOnly
                      className="input"
                      value={shareUrls.mapUrl}
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        navigator.clipboard?.writeText(shareUrls.mapUrl);
                        notify('Copied public map link!');
                      }}
                    >
                      Copy
                    </button>
                  </div>
                </div>
                <div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setShareOpen(true)}
                  >
                    Open QR Code &amp; Chat Command
                  </button>
                </div>
              </div>

              <div className="card" style={{ display: 'grid', gap: '0.7rem' }}>
                <h2 style={{ margin: 0, fontSize: '1.1rem' }}>OBS Browser Source URL</h2>
                <div className="field">
                  <label htmlFor="obs-mode-select">Map Mode</label>
                  <select
                    id="obs-mode-select"
                    className="select"
                    value={obsMode}
                    onChange={(e) => setObsMode(e.target.value as MapDataMode)}
                  >
                    <option value="all">All-Time Community Map</option>
                    <option value="live">Today&apos;s Stream Check-Ins</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="obs-layout-select">Layout Orientation</label>
                  <select
                    id="obs-layout-select"
                    className="select"
                    value={obsLayout}
                    onChange={(e) => setObsLayout(e.target.value as 'horizontal' | 'vertical')}
                  >
                    <option value="horizontal">Horizontal (16:9 Stream)</option>
                    <option value="vertical">Vertical (9:16 TikTok / Shorts)</option>
                  </select>
                </div>
                <label className="color-row">
                  <span>Force Transparent Background</span>
                  <input
                    type="checkbox"
                    checked={obsTransparent}
                    onChange={(e) => setObsTransparent(e.target.checked)}
                  />
                </label>
                <label className="color-row">
                  <span>Hide Title &amp; Legend HUD</span>
                  <input
                    type="checkbox"
                    checked={obsHideHud}
                    onChange={(e) => setObsHideHud(e.target.checked)}
                  />
                </label>
                <label className="color-row">
                  <span>Show New Country / State Milestone Celebrations</span>
                  <input
                    type="checkbox"
                    checked={obsMilestones}
                    onChange={(e) => setObsMilestones(e.target.checked)}
                  />
                </label>
                <input
                  type="text"
                  readOnly
                  className="input"
                  aria-label="OBS overlay URL"
                  value={overlayUrl}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(overlayUrl);
                    notify('Copied OBS overlay URL!');
                  }}
                >
                  Copy OBS URL
                </button>
              </div>

              <div className="card" style={{ display: 'grid', gap: '0.7rem' }}>
                <h2 style={{ margin: 0, fontSize: '1.1rem' }}>
                  Bot &amp; TownCrier Integration (<code>!checkin</code>)
                </h2>
                <p className="hint" style={{ margin: 0 }}>
                  Connect TownCrier, Streamer.bot, or TikFinity so chatters can type{' '}
                  <code>!checkin</code> across Twitch, Kick, YouTube, and TikTok without revealing
                  their location in chat.
                </p>

                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  {overview.streamer.botKeyPrefix ? (
                    <span className="badge badge-success">
                      Key active: <code>{overview.streamer.botKeyPrefix}...</code>
                    </span>
                  ) : (
                    <span className="hint" style={{ display: 'inline' }}>
                      No Bot API key generated yet
                    </span>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={async () => {
                      const res = await api.generateBotKey(slug);
                      setRevealedBotKey(res.apiKey);
                      notify('Generated new Bot API key! Copy it now.');
                      await loadAll();
                    }}
                  >
                    {overview.streamer.botKeyPrefix ? 'Rotate API Key' : 'Generate API Key'}
                  </button>
                  {overview.streamer.botKeyPrefix && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={async () => {
                        await api.revokeBotKey(slug);
                        setRevealedBotKey('');
                        notify('Bot API key revoked.');
                        await loadAll();
                      }}
                    >
                      Revoke
                    </button>
                  )}
                </div>

                {revealedBotKey && (
                  <div className="alert alert-success" style={{ display: 'grid', gap: '0.4rem' }}>
                    <strong>Copy your Bot API key (shown once):</strong>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <input type="text" readOnly className="input" value={revealedBotKey} />
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          navigator.clipboard?.writeText(revealedBotKey);
                          notify('Copied Bot API key!');
                        }}
                      >
                        Copy
                      </button>
                    </div>
                  </div>
                )}

                <div className="hint" style={{ display: 'grid', gap: '0.25rem' }}>
                  <div>
                    <strong>Check-in:</strong>{' '}
                    <code>POST {window.location.origin}/api/bot/checkin</code>
                  </div>
                  <div>
                    <strong>Stream Start / End:</strong>{' '}
                    <code>POST /api/bot/session/start</code> &amp; <code>/api/bot/session/end</code>
                  </div>
                  <div>
                    <strong>Header:</strong>{' '}
                    <code>Authorization: Bearer &lt;BOT_API_KEY&gt;</code>
                  </div>
                </div>
              </div>

              <div className="card" style={{ display: 'grid', gap: '0.7rem' }}>
                <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Connected Streaming Platforms</h2>
                <p className="hint" style={{ margin: 0 }}>
                  Connect multiple streaming accounts (Twitch, YouTube, TikTok, Kick) on your
                  User Account page so you can sign in with any of them to manage this map.
                </p>

                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  {overview.linkedIdentities.map((id) => (
                    <span
                      key={`${id.provider}:${id.providerUserId}`}
                      className="badge badge-success"
                    >
                      {PROVIDER_LABELS[id.provider]}: @{id.handle}
                    </span>
                  ))}
                </div>

                <div>
                  <a
                    className="btn btn-sm btn-primary"
                    href="/account"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/account');
                    }}
                  >
                    Manage Connected Platforms
                  </a>
                </div>
              </div>

              <div className="card" style={{ display: 'grid', gap: '0.7rem' }}>
                <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Channel Moderators</h2>
                <p className="hint" style={{ margin: 0 }}>
                  Mods from Twitch, YouTube, TikTok, or Kick can sign in with their linked platform
                  to approve pins and manage the checklist.
                </p>
                <form
                  style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!modInput.trim()) return;
                    try {
                      await api.addModerator(slug, modProvider, modInput);
                      setModInput('');
                      notify('Moderator added.');
                      await loadAll();
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Failed to add moderator');
                    }
                  }}
                >
                  <select
                    className="select"
                    style={{ width: '120px' }}
                    aria-label="Moderator platform"
                    value={modProvider}
                    onChange={(e) => setModProvider(e.target.value as AuthProvider)}
                  >
                    <option value="twitch">Twitch</option>
                    <option value="youtube">YouTube</option>
                    <option value="tiktok">TikTok</option>
                    <option value="kick">Kick</option>
                  </select>
                  <input
                    className="input"
                    style={{ flex: 1, minWidth: '150px' }}
                    placeholder="channel_handle"
                    aria-label="Moderator username or handle"
                    value={modInput}
                    onChange={(e) => setModInput(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary btn-sm">
                    Add Mod
                  </button>
                </form>

                {overview.moderators.length === 0 ? (
                  <span className="hint">No moderators added yet.</span>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'grid', gap: '0.35rem' }}>
                    {overview.moderators.map((m) => (
                      <li
                        key={`${m.provider}:${m.handle}`}
                        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                      >
                        <span>
                          <span className="badge">{m.provider}</span> {m.handle}
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={async () => {
                            await api.removeModerator(slug, m.provider, m.handle);
                            notify('Moderator removed.');
                            await loadAll();
                          }}
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="card" style={{ display: 'grid', gap: '0.7rem' }}>
                <h2 style={{ margin: 0, fontSize: '1.1rem' }}>Custom Domain</h2>
                <p className="hint" style={{ margin: 0 }}>
                  Point your own domain (e.g. <code>map.yourchannel.com</code> or local{' '}
                  <code>cozy.localhost</code>) via a CNAME record to{' '}
                  <code>{overview.customDomain.cnameTarget}</code>. Viewer links (<code>/</code>,{' '}
                  <code>/join</code>, <code>/overlay</code>) stay on your custom domain;{' '}
                  <code>/admin</code> automatically redirects to the main ChatMap domain for OAuth
                  sign-in.
                </p>
                <form
                  style={{ display: 'flex', gap: '0.45rem' }}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await api.setCustomDomain(slug, domainInput);
                      notify('Custom domain saved!');
                      await loadAll();
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Custom domain error');
                    }
                  }}
                >
                  <input
                    className="input"
                    placeholder="map.yourchannel.com"
                    aria-label="Custom domain hostname"
                    value={domainInput}
                    onChange={(e) => setDomainInput(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary btn-sm">
                    Save Domain
                  </button>
                </form>

                {overview.customDomain.domain && (
                  <div className="alert" style={{ display: 'grid', gap: '0.35rem' }}>
                    <div>
                      <strong>Domain:</strong> {overview.customDomain.domain} (
                      <span className="badge">{overview.customDomain.status}</span>)
                    </div>
                    <div>
                      <strong>DNS CNAME:</strong> {overview.customDomain.domain} &rarr;{' '}
                      <code>{overview.customDomain.cnameTarget}</code>
                    </div>
                    {overview.customDomain.txtName && overview.customDomain.txtValue && (
                      <div>
                        <strong>SSL TXT:</strong> <code>{overview.customDomain.txtName}</code> ={' '}
                        <code>{overview.customDomain.txtValue}</code>
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.25rem' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={async () => {
                          await api.refreshCustomDomainStatus(slug);
                          await loadAll();
                        }}
                      >
                        Refresh Status
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={async () => {
                          await api.deleteCustomDomain(slug);
                          setDomainInput('');
                          notify('Custom domain removed.');
                          await loadAll();
                        }}
                      >
                        Disconnect
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}
      </main>

      <ShareLinksDialog
        open={shareOpen}
        slug={overview.streamer.slug}
        customDomain={overview.customDomain.domain}
        mapTitle={overview.streamer.mapTitle}
        onClose={() => setShareOpen(false)}
        onCopied={(msg) => notify(msg)}
      />

      <EditSubmissionDialog
        submission={editingSub}
        onClose={() => setEditingSub(null)}
        onSave={async (id, patch) => {
          await api.patchSubmission(slug, id, patch);
          setEditingSub(null);
          notify('Submission updated.');
          await loadAll();
        }}
      />
      <AppFooter onNavigate={onNavigate} />
    </div>
  );
}

function EditSubmissionDialog({
  submission,
  onClose,
  onSave,
}: {
  submission: SubmissionRow | null;
  onClose: () => void;
  onSave: (
    id: string,
    patch: {
      viewerName: string;
      platform: Platform;
      precision: LocationPrecision;
      city: string;
      county: string;
      state: string;
      country: string;
    },
  ) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [viewerName, setViewerName] = useState('');
  const [platform, setPlatform] = useState<Platform>('twitch');
  const [precision, setPrecision] = useState<LocationPrecision>('city');
  const [city, setCity] = useState('');
  const [county, setCounty] = useState('');
  const [state, setState] = useState('');
  const [country, setCountry] = useState('');
  const [saving, setSaving] = useState(false);

  useDialogLightDismiss(dialogRef, onClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (submission) {
      setViewerName(submission.viewerName);
      setPlatform(submission.platform);
      setPrecision(submission.place.precision);
      setCity(submission.place.city);
      setCounty(submission.place.county);
      setState(submission.place.state);
      setCountry(submission.place.country);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [submission]);

  return (
    <dialog
      ref={dialogRef}
      className="chatmap-dialog"
      aria-labelledby="edit-sub-title"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <h1 id="edit-sub-title">Edit Submission</h1>
        <button type="button" className="btn btn-sm" onClick={onClose}>
          Close
        </button>
      </div>
      {submission && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              await onSave(submission.id, {
                viewerName,
                platform,
                precision,
                city,
                county,
                state,
                country,
              });
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="dialog-body">
            <div className="field">
              <label htmlFor="edit-viewer">Viewer Name</label>
              <input
                id="edit-viewer"
                className="input"
                value={viewerName}
                onChange={(e) => setViewerName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="edit-platform">Platform</label>
              <select
                id="edit-platform"
                className="select"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as Platform)}
              >
                <option value="twitch">Twitch</option>
                <option value="youtube">YouTube</option>
                <option value="tiktok">TikTok</option>
                <option value="kick">Kick</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="edit-precision">Detail Level</label>
              <select
                id="edit-precision"
                className="select"
                value={precision}
                onChange={(e) => setPrecision(e.target.value as LocationPrecision)}
              >
                <option value="city">City / Town</option>
                <option value="county">County / District</option>
                <option value="state">State / Region</option>
                <option value="country">Country Only</option>
              </select>
            </div>
            {precision === 'city' && (
              <div className="field">
                <label htmlFor="edit-city">City</label>
                <input
                  id="edit-city"
                  className="input"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </div>
            )}
            {precision === 'county' && (
              <div className="field">
                <label htmlFor="edit-county">County / District</label>
                <input
                  id="edit-county"
                  className="input"
                  required
                  value={county}
                  onChange={(e) => setCounty(e.target.value)}
                />
              </div>
            )}
            {precision !== 'country' && (
              <div className="field">
                <label htmlFor="edit-state">State / Region</label>
                <input
                  id="edit-state"
                  className="input"
                  required={precision === 'state'}
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                />
              </div>
            )}
            <div className="field">
              <label htmlFor="edit-country">Country</label>
              <input
                id="edit-country"
                className="input"
                required
                value={country}
                onChange={(e) => setCountry(e.target.value)}
              />
            </div>
          </div>
          <div className="dialog-footer">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
