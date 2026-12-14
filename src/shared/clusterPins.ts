import type { PlaceAggregate } from './types.js';

export interface ProjectedPlace {
  agg: PlaceAggregate;
  cx: number;
  cy: number;
}

export interface ClusterBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export type ClusterLevel = 'country' | 'state' | 'local' | 'single';

export interface MapClusterNode {
  key: string;
  isCluster: boolean;
  level: ClusterLevel;
  cx: number;
  cy: number;
  count: number;
  label: string;
  members: PlaceAggregate[];
  bounds: ClusterBounds;
}

function formatList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} & ${items[1]}`;
  if (items.length === 3) return `${items[0]}, ${items[1]} & ${items[2]}`;
  return `${items[0]}, ${items[1]} + ${items.length - 2} more`;
}

function buildClusterLabel(
  members: PlaceAggregate[],
  level: ClusterLevel,
): string {
  const countries = new Map<string, number>();
  const stateLabels: string[] = [];
  const stateSeen = new Set<string>();

  for (const m of members) {
    const c = m.place.country || m.place.countryCode || 'Unknown';
    countries.set(c, (countries.get(c) ?? 0) + m.count);
    const s = m.place.stateCode || m.place.state;
    if (s && !stateSeen.has(s)) {
      stateSeen.add(s);
      stateLabels.push(s);
    }
  }

  if (countries.size === 1) {
    const first = members[0]!.place;
    if (level === 'country') {
      return `${first.country} (${members.length} locations)`;
    }

    if (stateLabels.length === 1 && (first.state || first.stateCode)) {
      const regionName = first.state || first.stateCode;
      const countryPart = first.countryCode === 'US' ? 'US' : first.country;
      return `${regionName}, ${countryPart} (${members.length} locations)`;
    }

    if (stateLabels.length >= 2) {
      const countryPart = first.countryCode === 'US' ? 'US' : first.country;
      return `${formatList(stateLabels)}, ${countryPart} (${members.length} locations)`;
    }

    const cityNames = Array.from(
      new Set(members.map((m) => m.place.city || m.place.displayLabel)),
    );
    if (cityNames.length <= 3) {
      return `${formatList(cityNames)}, ${first.country}`;
    }
    return `${first.country} (${members.length} locations)`;
  }

  const sortedCountries = Array.from(countries.entries()).sort((a, b) => b[1] - a[1]);
  const topCountry = sortedCountries[0]?.[0] ?? 'Region';
  const extra = countries.size - 1;
  return `${topCountry} + ${extra} ${extra === 1 ? 'country' : 'countries'} (${members.length} locations)`;
}

function makeSingleNode(item: ProjectedPlace): MapClusterNode {
  return {
    key: item.agg.place.placeKey,
    isCluster: false,
    level: 'single',
    cx: item.cx,
    cy: item.cy,
    count: item.agg.count,
    label: item.agg.place.displayLabel,
    members: [item.agg],
    bounds: {
      minX: item.cx,
      maxX: item.cx,
      minY: item.cy,
      maxY: item.cy,
    },
  };
}

function mergeGroup(
  key: string,
  group: ProjectedPlace[],
  level: ClusterLevel,
  overrideCenter?: { cx: number; cy: number },
): MapClusterNode {
  if (group.length === 1) {
    return makeSingleNode(group[0]!);
  }
  let totalWeight = 0;
  let sumX = 0;
  let sumY = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const members: PlaceAggregate[] = [];

  for (const item of group) {
    const w = Math.max(1, item.agg.count);
    totalWeight += w;
    sumX += item.cx * w;
    sumY += item.cy * w;
    if (item.cx < minX) minX = item.cx;
    if (item.cx > maxX) maxX = item.cx;
    if (item.cy < minY) minY = item.cy;
    if (item.cy > maxY) maxY = item.cy;
    members.push(item.agg);
  }

  members.sort((a, b) => b.count - a.count);
  return {
    key,
    isCluster: true,
    level,
    cx: overrideCenter ? overrideCenter.cx : sumX / totalWeight,
    cy: overrideCenter ? overrideCenter.cy : sumY / totalWeight,
    count: group.reduce((acc, item) => acc + item.agg.count, 0),
    label: buildClusterLabel(members, level),
    members,
    bounds: { minX, maxX, minY, maxY },
  };
}

function geoGroupMeta(
  agg: PlaceAggregate,
  zoomK: number,
): { key: string; level: ClusterLevel; countryCode: string } {
  const { place } = agg;
  const countryId = place.countryCode || place.country || 'unknown';
  const stateId = place.stateCode || place.state || '';

  if (zoomK < 1.35) {
    return { key: `country:${countryId}`, level: 'country', countryCode: place.countryCode };
  }

  if (zoomK < 2.6 && stateId) {
    return { key: `state:${countryId}:${stateId}`, level: 'state', countryCode: place.countryCode };
  }

  return { key: `pin:${place.placeKey}`, level: 'single', countryCode: place.countryCode };
}

export function clusterProjectedPlaces(
  items: ProjectedPlace[],
  zoomK: number,
  enabled: boolean,
  countryCentroids?: Record<string, { cx: number; cy: number }>,
): MapClusterNode[] {
  if (!enabled || items.length === 0) {
    return items.map(makeSingleNode);
  }

  // Stage 1: Country (<1.35) -> State/Region (<2.6) -> Individual (>=2.6)
  const groups = new Map<
    string,
    { items: ProjectedPlace[]; level: ClusterLevel; countryCode: string }
  >();
  for (const item of items) {
    const meta = geoGroupMeta(item.agg, zoomK);
    const existing = groups.get(meta.key);
    if (existing) existing.items.push(item);
    else groups.set(meta.key, { items: [item], level: meta.level, countryCode: meta.countryCode });
  }

  let nodes: MapClusterNode[] = [];
  for (const [key, entry] of groups.entries()) {
    const centroid =
      entry.level === 'country' && countryCentroids && entry.countryCode
        ? countryCentroids[entry.countryCode]
        : undefined;
    nodes.push(mergeGroup(key, entry.items, entry.level, centroid));
  }

  // Stage 2: Screen-space proximity merge to prevent overlapping pins
  const minScreenPx =
    zoomK < 1.35 ? 20 : zoomK < 2.6 ? 18 : zoomK < 4.8 ? 12 : 0;

  if (minScreenPx > 0 && nodes.length > 1) {
    nodes.sort((a, b) => b.count - a.count);
    const merged: Array<{ node: MapClusterNode; items: ProjectedPlace[] }> = [];
    const itemByKey = new Map(items.map((it) => [it.agg.place.placeKey, it]));

    for (const candidate of nodes) {
      const candidateItems = candidate.members
        .map((m) => itemByKey.get(m.place.placeKey))
        .filter((x): x is ProjectedPlace => Boolean(x));

      let target: { node: MapClusterNode; items: ProjectedPlace[] } | null = null;
      for (const existing of merged) {
        const distPx =
          Math.hypot(existing.node.cx - candidate.cx, existing.node.cy - candidate.cy) *
          zoomK;
        if (distPx < minScreenPx) {
          target = existing;
          break;
        }
      }

      if (target) {
        target.items.push(...candidateItems);
        const nextLevel: ClusterLevel =
          target.node.level === 'country' && candidate.level === 'country'
            ? 'local'
            : 'local';
        target.node = mergeGroup(
          `cluster:${target.items.map((i) => i.agg.place.placeKey).sort().join('|')}`,
          target.items,
          nextLevel,
        );
      } else {
        merged.push({ node: candidate, items: candidateItems });
      }
    }

    nodes = merged.map((m) => m.node);
  }

  // Render smaller pins first and larger hubs/clusters on top
  nodes.sort((a, b) => a.count - b.count);
  return nodes;
}

export function computeClusterExpandTransform(
  node: MapClusterNode,
  currentZoomK: number,
  svgW: number,
  svgH: number,
): { k: number; x: number; y: number } {
  const spanX = Math.max(16, node.bounds.maxX - node.bounds.minX);
  const spanY = Math.max(16, node.bounds.maxY - node.bounds.minY);
  const fitK = Math.min((svgW * 0.54) / spanX, (svgH * 0.54) / spanY);

  let k: number;
  if (currentZoomK < 1.35) {
    // Expand Country -> State/Region view
    k = Math.max(1.75, Math.min(2.35, fitK));
  } else if (currentZoomK < 2.6) {
    // Expand State/Region -> City view
    k = Math.max(2.9, Math.min(4.6, fitK));
  } else {
    // Expand local proximity cluster
    k = Math.max(Math.min(8, Math.max(5.2, currentZoomK * 1.75)), Math.min(8, fitK));
  }

  const centerX = (node.bounds.minX + node.bounds.maxX) / 2;
  const centerY = (node.bounds.minY + node.bounds.maxY) / 2;

  const rawX = svgW / 2 - centerX * k;
  const rawY = svgH / 2 - centerY * k;
  const minX = svgW - svgW * k;
  const minY = svgH - svgH * k;

  return {
    k,
    x: Math.min(0, Math.max(minX, rawX)),
    y: Math.min(0, Math.max(minY, rawY)),
  };
}
