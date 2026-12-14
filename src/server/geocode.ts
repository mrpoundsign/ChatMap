import {
  FALLBACK_CITIES,
  FALLBACK_COUNTIES,
  FALLBACK_COUNTRIES,
  FALLBACK_REGIONS,
  US_STATE_NAMES,
  makePlaceKey,
  normalizeCountryCode,
  normalizeUsStateCode,
} from '../shared/geoCodes.js';
import type { LocationPrecision, PlaceRecord } from '../shared/types.js';
import type { SqlDb } from './db.js';

const VALID_PRECISIONS = new Set<LocationPrecision>([
  'city',
  'county',
  'state',
  'country',
]);

export function normalizePrecision(input: unknown): LocationPrecision {
  if (typeof input === 'string') {
    const clean = input.trim().toLowerCase() as LocationPrecision;
    if (VALID_PRECISIONS.has(clean)) return clean;
  }
  return 'city';
}

interface PlaceDbRow extends Record<string, unknown> {
  place_key: string;
  precision: string | null;
  city: string;
  county: string | null;
  state: string;
  state_code: string;
  country: string;
  country_code: string;
  display_label: string;
  lat: number;
  lng: number;
}

function rowToPlace(row: PlaceDbRow): PlaceRecord {
  return {
    placeKey: row.place_key,
    precision: normalizePrecision(row.precision),
    city: row.city,
    county: row.county ?? '',
    state: row.state,
    stateCode: row.state_code,
    country: row.country,
    countryCode: row.country_code,
    displayLabel: row.display_label,
    lat: Number(row.lat),
    lng: Number(row.lng),
  };
}

export function buildDisplayLabel(parts: {
  precision: LocationPrecision;
  city?: string;
  county?: string;
  state?: string;
  stateCode?: string;
  country: string;
  countryCode?: string;
}): string {
  if (parts.precision === 'country') {
    return parts.country;
  }
  if (parts.precision === 'state') {
    const region = parts.state || parts.stateCode || 'Region';
    return parts.countryCode === 'US'
      ? `${region}, US`
      : `${region}, ${parts.country}`;
  }
  if (parts.precision === 'county') {
    const county = parts.county || 'District';
    if (parts.stateCode && parts.countryCode === 'US') {
      return `${county}, ${parts.stateCode}, US`;
    }
    if (parts.state) {
      return `${county}, ${parts.state}, ${parts.country}`;
    }
    return `${county}, ${parts.country}`;
  }
  const city = parts.city || 'Unknown';
  if (parts.stateCode && parts.countryCode === 'US') {
    return `${city}, ${parts.stateCode}, US`;
  }
  if (parts.state) {
    return `${city}, ${parts.state}, ${parts.country}`;
  }
  return `${city}, ${parts.country}`;
}

export function normalizePlaceInput(raw: {
  precision?: LocationPrecision;
  city?: string;
  county?: string;
  state?: string;
  stateCode?: string;
  country: string;
  countryCode?: string;
  lat: number;
  lng: number;
}): PlaceRecord {
  const precision = normalizePrecision(raw.precision);
  const countryRaw = raw.country.trim().slice(0, 80);
  const countryCode =
    normalizeCountryCode(raw.countryCode) || normalizeCountryCode(countryRaw);
  const country =
    countryCode === 'US'
      ? 'United States'
      : countryRaw || countryCode || 'Unknown';

  let stateCode = '';
  let state = '';
  let county = '';
  let city = '';

  if (precision !== 'country') {
    state = (raw.state ?? '').trim().slice(0, 80);
    if (countryCode === 'US') {
      stateCode = normalizeUsStateCode(raw.stateCode || state);
      if (stateCode && US_STATE_NAMES[stateCode]) {
        state = US_STATE_NAMES[stateCode]!;
      }
    } else if (raw.stateCode) {
      stateCode = raw.stateCode.trim().toUpperCase().slice(0, 8);
    }
  }

  if (precision === 'county' || precision === 'city') {
    county = (raw.county ?? '').trim().slice(0, 80);
  }

  if (precision === 'city') {
    city = (raw.city ?? '').trim().slice(0, 80);
  }

  const placeKey = makePlaceKey({
    precision,
    city,
    county,
    stateCode,
    state,
    countryCode,
    country,
  });

  return {
    placeKey,
    precision,
    city,
    county,
    state,
    stateCode,
    country,
    countryCode,
    displayLabel: buildDisplayLabel({
      precision,
      city,
      county,
      state,
      stateCode,
      country,
      countryCode,
    }),
    lat: Number(raw.lat),
    lng: Number(raw.lng),
  };
}

export async function upsertPlace(
  db: SqlDb,
  place: PlaceRecord,
): Promise<PlaceRecord> {
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO places (
      place_key, precision, city, county, state, state_code, country, country_code, display_label, lat, lng, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(place_key) DO UPDATE SET
      precision = excluded.precision,
      county = excluded.county,
      display_label = excluded.display_label,
      lat = excluded.lat,
      lng = excluded.lng`,
    [
      place.placeKey,
      place.precision,
      place.city,
      place.county,
      place.state,
      place.stateCode,
      place.country,
      place.countryCode,
      place.displayLabel,
      place.lat,
      place.lng,
      now,
    ],
  );
  return place;
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    city?: string;
    town?: string;
    village?: string;
    county?: string;
    district?: string;
    state?: string;
    country?: string;
    countrycode?: string;
    type?: string;
  };
}

async function queryPhoton(
  query: string,
  precision: LocationPrecision,
  limit = 6,
): Promise<PlaceRecord[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const layerParam =
      precision === 'country'
        ? '&layer=country'
        : precision === 'state'
          ? '&layer=state'
          : precision === 'county'
            ? '&layer=county&layer=district'
            : '';
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=${limit}&lang=en${layerParam}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'ChatMap/0.1' },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { features?: PhotonFeature[] };
    const out: PlaceRecord[] = [];
    for (const feat of data.features ?? []) {
      const coords = feat.geometry?.coordinates;
      const props = feat.properties;
      if (!coords || coords.length < 2 || !props) continue;
      const country = props.country || (precision === 'country' ? props.name || '' : '');
      if (!country) continue;

      if (precision === 'country') {
        out.push(
          normalizePlaceInput({
            precision,
            country,
            countryCode: props.countrycode ?? '',
            lat: Number(coords[1]),
            lng: Number(coords[0]),
          }),
        );
        continue;
      }

      if (precision === 'state') {
        const state = props.state || props.name || '';
        if (!state) continue;
        out.push(
          normalizePlaceInput({
            precision,
            state,
            country,
            countryCode: props.countrycode ?? '',
            lat: Number(coords[1]),
            lng: Number(coords[0]),
          }),
        );
        continue;
      }

      if (precision === 'county') {
        const county = props.county || props.district || props.name || '';
        if (!county) continue;
        out.push(
          normalizePlaceInput({
            precision,
            county,
            state: props.state ?? '',
            country,
            countryCode: props.countrycode ?? '',
            lat: Number(coords[1]),
            lng: Number(coords[0]),
          }),
        );
        continue;
      }

      const city =
        props.city || props.town || props.village || props.name || '';
      if (!city) continue;
      out.push(
        normalizePlaceInput({
          precision: 'city',
          city,
          county: props.county || props.district || '',
          state: props.state ?? '',
          country,
          countryCode: props.countrycode ?? '',
          lat: Number(coords[1]),
          lng: Number(coords[0]),
        }),
      );
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

interface NominatimItem {
  lat?: string;
  lon?: string;
  name?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    county?: string;
    state_district?: string;
    district?: string;
    state?: string;
    region?: string;
    country?: string;
    country_code?: string;
  };
}

async function queryNominatim(
  query: string,
  precision: LocationPrecision,
  limit = 5,
): Promise<PlaceRecord[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const featureParam =
      precision === 'country'
        ? '&featureType=country'
        : precision === 'state'
          ? '&featureType=state'
          : '';
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=${limit}${featureParam}&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'ChatMap/0.1 (self-hosted)' },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as NominatimItem[];
    const out: PlaceRecord[] = [];
    for (const item of data) {
      const addr = item.address;
      if (!addr || !item.lat || !item.lon) continue;
      const country = addr.country || '';
      if (!country) continue;

      if (precision === 'country') {
        out.push(
          normalizePlaceInput({
            precision,
            country,
            countryCode: addr.country_code ?? '',
            lat: Number(item.lat),
            lng: Number(item.lon),
          }),
        );
        continue;
      }

      if (precision === 'state') {
        const state = addr.state || addr.region || item.name || '';
        if (!state) continue;
        out.push(
          normalizePlaceInput({
            precision,
            state,
            country,
            countryCode: addr.country_code ?? '',
            lat: Number(item.lat),
            lng: Number(item.lon),
          }),
        );
        continue;
      }

      if (precision === 'county') {
        const county =
          addr.county ||
          addr.state_district ||
          addr.district ||
          addr.municipality ||
          item.name ||
          '';
        if (!county) continue;
        out.push(
          normalizePlaceInput({
            precision,
            county,
            state: addr.state ?? '',
            country,
            countryCode: addr.country_code ?? '',
            lat: Number(item.lat),
            lng: Number(item.lon),
          }),
        );
        continue;
      }

      const city =
        addr.city ||
        addr.town ||
        addr.village ||
        addr.municipality ||
        item.name ||
        '';
      if (!city) continue;
      out.push(
        normalizePlaceInput({
          precision: 'city',
          city,
          county: addr.county || addr.district || '',
          state: addr.state ?? '',
          country,
          countryCode: addr.country_code ?? '',
          lat: Number(item.lat),
          lng: Number(item.lon),
        }),
      );
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function getFallbackDataset(precision: LocationPrecision): PlaceRecord[] {
  if (precision === 'country') return FALLBACK_COUNTRIES;
  if (precision === 'state') return FALLBACK_REGIONS;
  if (precision === 'county') return FALLBACK_COUNTIES;
  return FALLBACK_CITIES;
}

function searchFallbackPlaces(
  query: string,
  precision: LocationPrecision,
): PlaceRecord[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const dataset = getFallbackDataset(precision);
  return dataset
    .filter((item) => {
      return (
        item.city.toLowerCase().includes(q) ||
        item.county.toLowerCase().includes(q) ||
        item.state.toLowerCase().includes(q) ||
        item.stateCode.toLowerCase() === q ||
        item.country.toLowerCase().includes(q) ||
        item.countryCode.toLowerCase() === q ||
        item.displayLabel.toLowerCase().includes(q)
      );
    })
    .slice(0, 8);
}

export async function searchPlaces(
  db: SqlDb,
  query: string,
  options?: { precision?: LocationPrecision; allowRemote?: boolean },
): Promise<PlaceRecord[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  const precision = normalizePrecision(options?.precision);

  const dedup = new Map<string, PlaceRecord>();
  const addUnique = (items: PlaceRecord[]) => {
    for (const item of items) {
      if (!dedup.has(item.placeKey)) {
        dedup.set(item.placeKey, item);
      }
    }
  };

  const like = `%${clean}%`;
  const cached = await db.all<PlaceDbRow>(
    `SELECT place_key, precision, city, county, state, state_code, country, country_code, display_label, lat, lng
     FROM places
     WHERE precision = ? AND (city LIKE ? OR county LIKE ? OR state LIKE ? OR display_label LIKE ?)
     ORDER BY display_label ASC
     LIMIT 6`,
    [precision, like, like, like, like],
  );
  addUnique(cached.map(rowToPlace));
  addUnique(searchFallbackPlaces(clean, precision));

  if (options?.allowRemote !== false && dedup.size < 5) {
    const photon = await queryPhoton(clean, precision, 6);
    addUnique(photon);
    if (dedup.size === 0) {
      const nominatim = await queryNominatim(clean, precision, 5);
      addUnique(nominatim);
    }
  }

  return Array.from(dedup.values()).slice(0, 8);
}

export async function resolveOrCreatePlace(
  db: SqlDb,
  input: {
    precision?: LocationPrecision;
    place?: Partial<PlaceRecord>;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
    allowRemote?: boolean;
  },
): Promise<PlaceRecord | null> {
  const precision = normalizePrecision(input.precision ?? input.place?.precision);

  // 1. Pre-selected place with valid coordinates
  if (
    input.place &&
    typeof input.place.country === 'string' &&
    typeof input.place.lat === 'number' &&
    typeof input.place.lng === 'number' &&
    Number.isFinite(input.place.lat) &&
    Number.isFinite(input.place.lng)
  ) {
    const normalized = normalizePlaceInput({
      precision,
      city: input.place.city ?? '',
      county: input.place.county ?? '',
      state: input.place.state ?? '',
      stateCode: input.place.stateCode ?? '',
      country: input.place.country,
      countryCode: input.place.countryCode ?? '',
      lat: input.place.lat,
      lng: input.place.lng,
    });
    return upsertPlace(db, normalized);
  }

  const city = (input.city ?? '').trim();
  const county = (input.county ?? '').trim();
  const state = (input.state ?? '').trim();
  const country = (input.country ?? '').trim();

  if (!country) return null;
  if (precision === 'city' && !city) return null;
  if (precision === 'county' && !county) return null;
  if (precision === 'state' && !state) return null;

  // 2. Check normalized key in places table or fallback dataset
  const provisional = normalizePlaceInput({
    precision,
    city,
    county,
    state,
    country,
    lat: 0,
    lng: 0,
  });

  const existing = await db.first<PlaceDbRow>(
    `SELECT place_key, precision, city, county, state, state_code, country, country_code, display_label, lat, lng
     FROM places WHERE place_key = ?`,
    [provisional.placeKey],
  );
  if (existing) return rowToPlace(existing);

  const fallbacks = getFallbackDataset(precision);
  const fallbackMatch = fallbacks.find((item) => {
    if (item.placeKey === provisional.placeKey) return true;
    const sameCountry =
      !provisional.countryCode || item.countryCode === provisional.countryCode;
    if (!sameCountry) return false;
    if (precision === 'country') {
      return (
        item.country.toLowerCase() === provisional.country.toLowerCase() ||
        item.countryCode === provisional.countryCode
      );
    }
    if (precision === 'state') {
      return (
        item.state.toLowerCase() === provisional.state.toLowerCase() ||
        (Boolean(provisional.stateCode) && item.stateCode === provisional.stateCode)
      );
    }
    if (precision === 'county') {
      return item.county.toLowerCase() === provisional.county.toLowerCase();
    }
    return item.city.toLowerCase() === provisional.city.toLowerCase();
  });
  if (fallbackMatch) {
    return upsertPlace(db, fallbackMatch);
  }

  // 3. Remote geocode lookup
  if (input.allowRemote !== false) {
    const queryStr =
      precision === 'country'
        ? country
        : precision === 'state'
          ? [state, country].filter(Boolean).join(', ')
          : precision === 'county'
            ? [county, state, country].filter(Boolean).join(', ')
            : [city, state, country].filter(Boolean).join(', ');

    const results = (await queryPhoton(queryStr, precision, 3)).concat(
      await queryNominatim(queryStr, precision, 3),
    );
    const best = results[0];
    if (best) {
      const merged = normalizePlaceInput({
        precision,
        city: best.city || city,
        county: best.county || county,
        state: best.state || state,
        stateCode: best.stateCode || provisional.stateCode,
        country: best.country || country,
        countryCode: best.countryCode || provisional.countryCode,
        lat: best.lat,
        lng: best.lng,
      });
      return upsertPlace(db, merged);
    }
  }

  return null;
}
