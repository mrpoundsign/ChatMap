import type { MapPresetId, MapTheme, MapTier, MapViewPreset, PinStyle } from './types.js';

export const MAP_PRESETS: Record<
  Exclude<MapPresetId, 'custom'>,
  { name: string; description: string; theme: MapTheme }
> = {
  obsidian: {
    name: 'Obsidian Neon',
    description: 'Deep studio slate with crisp teal borders and vibrant pushpins.',
    theme: {
      presetId: 'obsidian',
      oceanColor: '#0b1220',
      transparentOcean: false,
      landColor: '#1b263b',
      borderColor: '#3b4d6b',
      graticuleColor: '#1e2c45',
      showGraticule: true,
      showUsStates: true,
      choroplethEnabled: true,
      choroplethLowColor: '#233b59',
      choroplethHighColor: '#0ea5e9',
      pinStyle: 'pushpin',
      defaultView: 'world',
      clusterPins: true,
      showPins: true,
      tiers: [
        { minCount: 1, label: '1 viewer', color: '#38bdf8' },
        { minCount: 2, label: '2–4 viewers', color: '#34d399' },
        { minCount: 5, label: '5–9 viewers', color: '#fbbf24' },
        { minCount: 10, label: '10+ viewers', color: '#f43f5e' },
      ],
    },
  },
  corkboard: {
    name: 'Cozy Corkboard',
    description: 'Warm vintage wall-map palette designed to mirror physical pushpins.',
    theme: {
      presetId: 'corkboard',
      oceanColor: '#cfe5ef',
      transparentOcean: false,
      landColor: '#f3e7cf',
      borderColor: '#9e8564',
      graticuleColor: '#b7d2df',
      showGraticule: true,
      showUsStates: true,
      choroplethEnabled: true,
      choroplethLowColor: '#ebd4ab',
      choroplethHighColor: '#d97706',
      pinStyle: 'pushpin',
      defaultView: 'world',
      clusterPins: true,
      showPins: true,
      tiers: [
        { minCount: 1, label: '1 viewer (Blue)', color: '#2563eb' },
        { minCount: 2, label: '2–4 viewers (Green)', color: '#16a34a' },
        { minCount: 5, label: '5–9 viewers (Gold)', color: '#eab308' },
        { minCount: 10, label: '10+ viewers (Red)', color: '#dc2626' },
      ],
    },
  },
  pastel: {
    name: 'Soft Pastel',
    description: 'Light, cozy stream palette with gentle lavender and coral tones.',
    theme: {
      presetId: 'pastel',
      oceanColor: '#e8f1fb',
      transparentOcean: false,
      landColor: '#fff7ed',
      borderColor: '#cbb79e',
      graticuleColor: '#d7e5f6',
      showGraticule: false,
      showUsStates: true,
      choroplethEnabled: true,
      choroplethLowColor: '#fde68a',
      choroplethHighColor: '#ec4899',
      pinStyle: 'badge',
      defaultView: 'world',
      clusterPins: true,
      showPins: true,
      tiers: [
        { minCount: 1, label: '1 viewer', color: '#60a5fa' },
        { minCount: 2, label: '2–4 viewers', color: '#a78bfa' },
        { minCount: 5, label: '5–9 viewers', color: '#f472b6' },
        { minCount: 10, label: '10+ viewers', color: '#fb7185' },
      ],
    },
  },
  twitch_midnight: {
    name: 'Twitch Midnight',
    description: 'High-contrast violet & electric magenta tuned for dark overlays.',
    theme: {
      presetId: 'twitch_midnight',
      oceanColor: '#0e0a1a',
      transparentOcean: false,
      landColor: '#21183b',
      borderColor: '#503d85',
      graticuleColor: '#2a1f4b',
      showGraticule: true,
      showUsStates: true,
      choroplethEnabled: true,
      choroplethLowColor: '#3b2478',
      choroplethHighColor: '#a855f7',
      pinStyle: 'dot',
      defaultView: 'world',
      clusterPins: true,
      showPins: true,
      tiers: [
        { minCount: 1, label: '1 viewer', color: '#c084fc' },
        { minCount: 2, label: '2–4 viewers', color: '#22d3ee' },
        { minCount: 5, label: '5–9 viewers', color: '#facc15' },
        { minCount: 10, label: '10+ viewers', color: '#f43f5e' },
      ],
    },
  },
  transparent_obs: {
    name: 'Transparent OBS',
    description: 'No ocean background so landmasses float cleanly over your stream scene.',
    theme: {
      presetId: 'transparent_obs',
      oceanColor: '#000000',
      transparentOcean: true,
      landColor: '#1f2937',
      borderColor: '#64748b',
      graticuleColor: '#334155',
      showGraticule: false,
      showUsStates: true,
      choroplethEnabled: true,
      choroplethLowColor: '#334155',
      choroplethHighColor: '#10b981',
      pinStyle: 'pushpin',
      defaultView: 'world',
      clusterPins: true,
      showPins: true,
      tiers: [
        { minCount: 1, label: '1 viewer', color: '#38bdf8' },
        { minCount: 2, label: '2–4 viewers', color: '#22c55e' },
        { minCount: 5, label: '5–9 viewers', color: '#f59e0b' },
        { minCount: 10, label: '10+ viewers', color: '#ef4444' },
      ],
    },
  },
};

export const DEFAULT_THEME: MapTheme = MAP_PRESETS.obsidian.theme;

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const VALID_PRESETS = new Set<MapPresetId>([
  'obsidian',
  'corkboard',
  'pastel',
  'twitch_midnight',
  'transparent_obs',
  'custom',
]);

const VALID_PIN_STYLES = new Set<PinStyle>(['dot', 'pushpin', 'badge']);

const VALID_VIEWS = new Set<MapViewPreset>([
  'world',
  'north_america',
  'europe',
  'asia_pacific',
  'south_america',
]);

function validHex(value: unknown, fallback: string): string {
  if (typeof value === 'string' && HEX_COLOR_RE.test(value.trim())) {
    return value.trim().toLowerCase();
  }
  return fallback;
}

export function sanitizeTheme(raw: unknown): MapTheme {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Partial<MapTheme>;
  const base = DEFAULT_THEME;

  const presetId: MapPresetId =
    typeof input.presetId === 'string' && VALID_PRESETS.has(input.presetId as MapPresetId)
      ? (input.presetId as MapPresetId)
      : 'custom';

  const pinStyle: PinStyle =
    typeof input.pinStyle === 'string' && VALID_PIN_STYLES.has(input.pinStyle as PinStyle)
      ? (input.pinStyle as PinStyle)
      : base.pinStyle;

  const defaultView: MapViewPreset =
    typeof input.defaultView === 'string' && VALID_VIEWS.has(input.defaultView as MapViewPreset)
      ? (input.defaultView as MapViewPreset)
      : base.defaultView;

  let tiers: MapTier[] = [];
  if (Array.isArray(input.tiers)) {
    const seenMin = new Set<number>();
    for (const item of input.tiers) {
      if (!item || typeof item !== 'object') continue;
      const minRaw = Number((item as Partial<MapTier>).minCount);
      if (!Number.isFinite(minRaw) || minRaw < 1) continue;
      const minCount = Math.floor(minRaw);
      if (seenMin.has(minCount)) continue;
      seenMin.add(minCount);
      const label =
        typeof (item as Partial<MapTier>).label === 'string' &&
        (item as Partial<MapTier>).label!.trim().length > 0
          ? (item as Partial<MapTier>).label!.trim().slice(0, 40)
          : `${minCount}+ viewers`;
      const color = validHex((item as Partial<MapTier>).color, '#38bdf8');
      tiers.push({ minCount, label, color });
    }
  }

  tiers.sort((a, b) => a.minCount - b.minCount);
  if (tiers.length === 0) {
    tiers = base.tiers.map((t) => ({ ...t }));
  } else if (tiers[0]!.minCount !== 1) {
    tiers[0] = { ...tiers[0]!, minCount: 1 };
  }

  return {
    presetId,
    oceanColor: validHex(input.oceanColor, base.oceanColor),
    transparentOcean: Boolean(input.transparentOcean),
    landColor: validHex(input.landColor, base.landColor),
    borderColor: validHex(input.borderColor, base.borderColor),
    graticuleColor: validHex(input.graticuleColor, base.graticuleColor),
    showGraticule:
      typeof input.showGraticule === 'boolean' ? input.showGraticule : base.showGraticule,
    showUsStates:
      typeof input.showUsStates === 'boolean' ? input.showUsStates : base.showUsStates,
    choroplethEnabled:
      typeof input.choroplethEnabled === 'boolean'
        ? input.choroplethEnabled
        : base.choroplethEnabled,
    choroplethLowColor: validHex(input.choroplethLowColor, base.choroplethLowColor),
    choroplethHighColor: validHex(input.choroplethHighColor, base.choroplethHighColor),
    pinStyle,
    defaultView,
    clusterPins: typeof input.clusterPins === 'boolean' ? input.clusterPins : true,
    showPins: typeof input.showPins === 'boolean' ? input.showPins : true,
    tiers: tiers.slice(0, 8),
  };
}

export function resolveTier(
  count: number,
  tiers: MapTier[],
): { tier: MapTier; index: number } {
  const safeTiers = tiers.length > 0 ? tiers : DEFAULT_THEME.tiers;
  let chosenIndex = 0;
  for (let i = 0; i < safeTiers.length; i++) {
    if (count >= safeTiers[i]!.minCount) {
      chosenIndex = i;
    }
  }
  return { tier: safeTiers[chosenIndex]!, index: chosenIndex };
}

export function interpolateHex(hexA: string, hexB: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const parse = (hex: string): [number, number, number] => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return [30, 41, 59];
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  };
  const [r1, g1, b1] = parse(hexA);
  const [r2, g2, b2] = parse(hexB);
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
