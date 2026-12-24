import { useEffect, useMemo, useRef, useState } from 'react';
import type { MapDataMode, MilestoneEvent, PublicMapPayload } from '../../shared/types.js';
import { api } from '../api.js';
import { FlatWorldMap } from '../components/FlatWorldMap.js';

interface OverlayPageProps {
  slug: string;
}

export function OverlayPage({ slug }: OverlayPageProps) {
  const [data, setData] = useState<PublicMapPayload | null>(null);
  const [recentKeys, setRecentKeys] = useState<Set<string>>(new Set());
  const [activeMilestone, setActiveMilestone] = useState<MilestoneEvent | null>(null);
  const prevCountsRef = useRef<Map<string, number>>(new Map());
  const seenMilestonesRef = useRef<Set<string>>(new Set());
  const initialLoadedRef = useRef(false);

  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const mode: MapDataMode = params.get('mode') === 'live' ? 'live' : 'all';
  const verticalLayout = params.get('layout') === 'vertical';
  const showMilestones = params.get('milestones') !== '0';
  const pinsParam = params.get('pins');
  const forceTransparent = params.get('transparent') === '1';
  const hideHud = params.get('hud') === '0';
  const pollSeconds = Math.max(4, Math.min(60, Number(params.get('poll')) || 10));

  useEffect(() => {
    const isTransparent = forceTransparent || Boolean(data?.theme.transparentOcean);
    document.documentElement.classList.toggle('obs-transparent', isTransparent);
    return () => {
      document.documentElement.classList.remove('obs-transparent');
    };
  }, [forceTransparent, data?.theme.transparentOcean]);

  useEffect(() => {
    let active = true;
    initialLoadedRef.current = false;
    seenMilestonesRef.current = new Set();

    const load = async () => {
      try {
        const next = await api.getPublicMap(slug, mode);
        if (!active) return;

        const prevCounts = prevCountsRef.current;
        if (prevCounts.size > 0) {
          const changed = new Set<string>();
          for (const p of next.places) {
            const oldCount = prevCounts.get(p.place.placeKey) ?? 0;
            if (p.count > oldCount) {
              changed.add(p.place.placeKey);
            }
          }
          if (changed.size > 0) {
            setRecentKeys(changed);
            setTimeout(() => {
              if (active) setRecentKeys(new Set());
            }, 8000);
          }
        }

        const nextMap = new Map<string, number>();
        for (const p of next.places) {
          nextMap.set(p.place.placeKey, p.count);
        }
        prevCountsRef.current = nextMap;

        if (!initialLoadedRef.current) {
          for (const m of next.recentMilestones) {
            seenMilestonesRef.current.add(m.id);
          }
          initialLoadedRef.current = true;
        } else if (showMilestones) {
          const fresh = next.recentMilestones.find(
            (m) => !seenMilestonesRef.current.has(m.id),
          );
          for (const m of next.recentMilestones) {
            seenMilestonesRef.current.add(m.id);
          }
          if (fresh) {
            setActiveMilestone(fresh);
            setTimeout(() => {
              if (active) setActiveMilestone(null);
            }, 8000);
          }
        }

        setData(next);
      } catch {
        // Retry on next poll interval
      }
    };

    load();
    const timer = setInterval(load, pollSeconds * 1000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [slug, mode, showMilestones, pollSeconds]);

  if (!data) {
    return null;
  }

  const theme = {
    ...data.theme,
    ...(forceTransparent ? { transparentOcean: true } : {}),
    ...(pinsParam === '0' ? { showPins: false } : pinsParam === '1' ? { showPins: true } : {}),
  };

  const topRegions = data.places.slice(0, 5);

  if (verticalLayout) {
    return (
      <div
        style={{
          position: 'relative',
          width: '100vw',
          height: '100vh',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: theme.transparentOcean ? 'transparent' : theme.oceanColor,
        }}
      >
        {!hideHud && (
          <div
            style={{
              padding: '0.85rem',
              display: 'grid',
              gap: '0.45rem',
              background: 'rgba(11, 16, 27, 0.84)',
              color: '#f8fafc',
              borderBottom: '1px solid rgba(148, 163, 184, 0.25)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: '1rem' }}>{data.streamer.mapTitle}</strong>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  padding: '0.15rem 0.5rem',
                  borderRadius: '999px',
                  background: mode === 'live' ? 'rgba(34, 197, 94, 0.22)' : 'rgba(148, 163, 184, 0.2)',
                  border: '1px solid rgba(148, 163, 184, 0.35)',
                }}
              >
                {mode === 'live' ? "TODAY'S STREAM" : 'ALL-TIME'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.82rem' }}>
              <span>
                <strong>{data.totals.viewers}</strong> {mode === 'live' ? 'check-ins' : 'viewers'}
              </span>
              <span>&middot;</span>
              <span>
                <strong>{data.totals.countries}</strong> countries
              </span>
              <span>&middot;</span>
              <span>
                <strong>{data.totals.states}</strong> US states
              </span>
            </div>
          </div>
        )}

        <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          <FlatWorldMap
            theme={theme}
            places={data.places}
            countryCounts={data.countryCounts}
            stateCounts={data.stateCounts}
            recentPlaceKeys={recentKeys}
            overlayMode
            hideControls
            hideLegend={hideHud}
            heightStyle="100%"
          />

          {activeMilestone && (
            <div
              role="status"
              style={{
                position: 'absolute',
                bottom: '0.75rem',
                left: '0.75rem',
                right: '0.75rem',
                padding: '0.65rem 0.85rem',
                borderRadius: '0.65rem',
                background: 'rgba(109, 40, 217, 0.94)',
                color: '#ffffff',
                border: '1px solid rgba(255, 255, 255, 0.35)',
                boxShadow: '0 10px 24px rgba(0, 0, 0, 0.45)',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{activeMilestone.label}</div>
              {activeMilestone.detail && (
                <div style={{ fontSize: '0.8rem', opacity: 0.9 }}>{activeMilestone.detail}</div>
              )}
            </div>
          )}
        </div>

        {!hideHud && topRegions.length > 0 && (
          <div
            style={{
              padding: '0.65rem 0.85rem',
              background: 'rgba(11, 16, 27, 0.84)',
              color: '#f8fafc',
              borderTop: '1px solid rgba(148, 163, 184, 0.25)',
              display: 'flex',
              gap: '0.5rem',
              flexWrap: 'wrap',
              fontSize: '0.78rem',
            }}
          >
            <strong style={{ opacity: 0.8 }}>Top regions:</strong>
            {topRegions.map((p) => (
              <span key={p.place.placeKey}>
                {p.place.displayLabel} ({p.count})
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      <FlatWorldMap
        theme={theme}
        places={data.places}
        countryCounts={data.countryCounts}
        stateCounts={data.stateCounts}
        recentPlaceKeys={recentKeys}
        overlayMode
        hideControls
        hideLegend={hideHud}
        heightStyle="100vh"
      />

      {!hideHud && (
        <div
          style={{
            position: 'absolute',
            top: '0.75rem',
            left: '0.75rem',
            display: 'flex',
            gap: '0.5rem',
            alignItems: 'center',
            padding: '0.4rem 0.75rem',
            borderRadius: '0.6rem',
            background: 'rgba(11, 16, 27, 0.78)',
            color: '#f8fafc',
            border: '1px solid rgba(148, 163, 184, 0.3)',
            fontSize: '0.88rem',
            fontWeight: 700,
          }}
        >
          <span>{data.streamer.mapTitle}</span>
          <span>&middot;</span>
          <span>{mode === 'live' ? "Today's Stream" : 'All-Time'}</span>
          <span>&middot;</span>
          <span>
            {data.totals.viewers} {mode === 'live' ? 'check-ins' : 'viewers'}
          </span>
          <span>&middot;</span>
          <span>{data.totals.countries} countries</span>
          {data.totals.states > 0 && (
            <>
              <span>&middot;</span>
              <span>{data.totals.states} states</span>
            </>
          )}
        </div>
      )}

      {activeMilestone && (
        <div
          role="status"
          style={{
            position: 'absolute',
            top: '0.75rem',
            right: '0.75rem',
            maxWidth: '340px',
            padding: '0.7rem 0.95rem',
            borderRadius: '0.65rem',
            background: 'rgba(109, 40, 217, 0.94)',
            color: '#ffffff',
            border: '1px solid rgba(255, 255, 255, 0.35)',
            boxShadow: '0 10px 24px rgba(0, 0, 0, 0.45)',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{activeMilestone.label}</div>
          {activeMilestone.detail && (
            <div style={{ fontSize: '0.8rem', opacity: 0.9 }}>{activeMilestone.detail}</div>
          )}
        </div>
      )}
    </div>
  );
}
