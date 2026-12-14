import { useEffect, useMemo, useRef, useState } from 'react';
import type { PublicMapPayload } from '../../shared/types.js';
import { api } from '../api.js';
import { FlatWorldMap } from '../components/FlatWorldMap.js';

interface OverlayPageProps {
  slug: string;
}

export function OverlayPage({ slug }: OverlayPageProps) {
  const [data, setData] = useState<PublicMapPayload | null>(null);
  const [recentKeys, setRecentKeys] = useState<Set<string>>(new Set());
  const prevCountsRef = useRef<Map<string, number>>(new Map());

  const params = useMemo(() => new URLSearchParams(window.location.search), []);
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
    const load = async () => {
      try {
        const next = await api.getPublicMap(slug);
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
  }, [slug, pollSeconds]);

  if (!data) {
    return null;
  }

  const theme = forceTransparent
    ? { ...data.theme, transparentOcean: true }
    : data.theme;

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
          <span>{data.totals.viewers} viewers</span>
          <span>&middot;</span>
          <span>{data.totals.countries} countries</span>
        </div>
      )}
    </div>
  );
}
