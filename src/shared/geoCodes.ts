import type { LocationPrecision, PlaceRecord } from './types.js';

export const PRECISION_META: Record<
  LocationPrecision,
  {
    shortLabel: string;
    title: string;
    equivalents: string;
    searchPlaceholder: string;
    searchHint: string;
  }
> = {
  city: {
    shortLabel: 'City',
    title: 'City / Town',
    equivalents: 'City, town, or municipality',
    searchPlaceholder: 'Search city (e.g. Austin, TX or London, UK)...',
    searchHint: 'Start typing your city or nearest town',
  },
  county: {
    shortLabel: 'County / District',
    title: 'County / District',
    equivalents: 'County, parish, borough, district, or metro',
    searchPlaceholder: 'Search county or district (e.g. King County, WA or Cornwall)...',
    searchHint: 'Start typing your county, parish, borough, or district',
  },
  state: {
    shortLabel: 'State / Region',
    title: 'State / Region',
    equivalents: 'State, province, prefecture, or territory',
    searchPlaceholder: 'Search state, province, or region (e.g. Texas, Ontario, Bavaria)...',
    searchHint: 'Start typing your state, province, prefecture, or region',
  },
  country: {
    shortLabel: 'Country',
    title: 'Country Only',
    equivalents: 'Country / nation only (most private)',
    searchPlaceholder: 'Search country (e.g. United States, Canada, Japan)...',
    searchHint: 'Start typing your country name',
  },
};

export function formatPrecisionLabel(precision: LocationPrecision): string {
  return PRECISION_META[precision]?.shortLabel ?? 'City';
}

export const PRECISION_RANK: Record<LocationPrecision, number> = {
  country: 1,
  state: 2,
  county: 3,
  city: 4,
};

export function clampPrecision(
  requested: LocationPrecision,
  maxAllowed: LocationPrecision,
): LocationPrecision {
  return PRECISION_RANK[requested] <= PRECISION_RANK[maxAllowed]
    ? requested
    : maxAllowed;
}

export function allowedPrecisions(
  maxAllowed: LocationPrecision,
): LocationPrecision[] {
  const rank = PRECISION_RANK[maxAllowed];
  return (['city', 'county', 'state', 'country'] as const).filter(
    (p) => PRECISION_RANK[p] <= rank,
  );
}

// ISO-3166-1 numeric ID (used by world-atlas/countries-110m.json) -> ISO-3166-1 alpha-2
export const ISO_NUMERIC_TO_ALPHA2: Record<string, string> = {
  '004': 'AF', '008': 'AL', '012': 'DZ', '020': 'AD', '024': 'AO',
  '032': 'AR', '051': 'AM', '036': 'AU', '040': 'AT', '031': 'AZ',
  '044': 'BS', '048': 'BH', '050': 'BD', '052': 'BB', '112': 'BY',
  '056': 'BE', '084': 'BZ', '204': 'BJ', '064': 'BT', '068': 'BO',
  '070': 'BA', '072': 'BW', '076': 'BR', '096': 'BN', '100': 'BG',
  '854': 'BF', '108': 'BI', '116': 'KH', '120': 'CM', '124': 'CA',
  '140': 'CF', '148': 'TD', '152': 'CL', '156': 'CN', '170': 'CO',
  '180': 'CD', '178': 'CG', '188': 'CR', '384': 'CI', '191': 'HR',
  '192': 'CU', '196': 'CY', '203': 'CZ', '208': 'DK', '262': 'DJ',
  '214': 'DO', '218': 'EC', '818': 'EG', '222': 'SV', '232': 'ER',
  '233': 'EE', '231': 'ET', '242': 'FJ', '246': 'FI', '250': 'FR',
  '266': 'GA', '270': 'GM', '268': 'GE', '276': 'DE', '288': 'GH',
  '300': 'GR', '304': 'GL', '320': 'GT', '324': 'GN', '328': 'GY',
  '332': 'HT', '340': 'HN', '348': 'HU', '352': 'IS', '356': 'IN',
  '360': 'ID', '364': 'IR', '368': 'IQ', '372': 'IE', '376': 'IL',
  '380': 'IT', '388': 'JM', '392': 'JP', '400': 'JO', '398': 'KZ',
  '404': 'KE', '410': 'KR', '408': 'KP', '414': 'KW', '417': 'KG',
  '418': 'LA', '428': 'LV', '422': 'LB', '426': 'LS', '430': 'LR',
  '434': 'LY', '440': 'LT', '442': 'LU', '450': 'MG', '454': 'MW',
  '458': 'MY', '466': 'ML', '478': 'MR', '484': 'MX', '498': 'MD',
  '496': 'MN', '499': 'ME', '504': 'MA', '508': 'MZ', '104': 'MM',
  '516': 'NA', '524': 'NP', '528': 'NL', '554': 'NZ', '558': 'NI',
  '562': 'NE', '566': 'NG', '807': 'MK', '578': 'NO', '512': 'OM',
  '586': 'PK', '591': 'PA', '598': 'PG', '600': 'PY', '604': 'PE',
  '608': 'PH', '616': 'PL', '620': 'PT', '630': 'PR', '634': 'QA',
  '642': 'RO', '643': 'RU', '646': 'RW', '682': 'SA', '686': 'SN',
  '688': 'RS', '694': 'SL', '702': 'SG', '703': 'SK', '705': 'SI',
  '706': 'SO', '710': 'ZA', '728': 'SS', '724': 'ES', '144': 'LK',
  '729': 'SD', '740': 'SR', '752': 'SE', '756': 'CH', '760': 'SY',
  '158': 'TW', '762': 'TJ', '834': 'TZ', '764': 'TH', '768': 'TG',
  '780': 'TT', '788': 'TN', '792': 'TR', '795': 'TM', '800': 'UG',
  '804': 'UA', '784': 'AE', '826': 'GB', '840': 'US', '858': 'UY',
  '860': 'UZ', '862': 'VE', '704': 'VN', '887': 'YE', '894': 'ZM',
  '716': 'ZW',
};

// US State FIPS ID (used by us-atlas/states-10m.json) -> 2-letter postal code
export const US_FIPS_TO_POSTAL: Record<string, string> = {
  '01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA',
  '08': 'CO', '09': 'CT', '10': 'DE', '11': 'DC', '12': 'FL',
  '13': 'GA', '15': 'HI', '16': 'ID', '17': 'IL', '18': 'IN',
  '19': 'IA', '20': 'KS', '21': 'KY', '22': 'LA', '23': 'ME',
  '24': 'MD', '25': 'MA', '26': 'MI', '27': 'MN', '28': 'MS',
  '29': 'MO', '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH',
  '34': 'NJ', '35': 'NM', '36': 'NY', '37': 'NC', '38': 'ND',
  '39': 'OH', '40': 'OK', '41': 'OR', '42': 'PA', '44': 'RI',
  '45': 'SC', '46': 'SD', '47': 'TN', '48': 'TX', '49': 'UT',
  '50': 'VT', '51': 'VA', '53': 'WA', '54': 'WV', '55': 'WI',
  '56': 'WY',
};

export const US_STATE_NAMES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
  CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia',
  FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
  ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada',
  NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
  OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina',
  SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont',
  VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

const US_NAME_TO_CODE: Record<string, string> = Object.fromEntries(
  Object.entries(US_STATE_NAMES).map(([code, name]) => [name.toLowerCase(), code]),
);

export function normalizeUsStateCode(input: string | undefined | null): string {
  if (!input) return '';
  const trimmed = input.trim();
  const upper = trimmed.toUpperCase();
  if (US_STATE_NAMES[upper]) return upper;
  const byName = US_NAME_TO_CODE[trimmed.toLowerCase()];
  if (byName) return byName;
  return '';
}

const COUNTRY_NAME_TO_CODE: Record<string, string> = {
  'united states': 'US',
  'united states of america': 'US',
  'usa': 'US',
  'us': 'US',
  'u.s.': 'US',
  'u.s.a.': 'US',
  'america': 'US',
  'canada': 'CA',
  'ca': 'CA',
  'united kingdom': 'GB',
  'uk': 'GB',
  'gb': 'GB',
  'great britain': 'GB',
  'england': 'GB',
  'scotland': 'GB',
  'wales': 'GB',
  'australia': 'AU',
  'au': 'AU',
  'germany': 'DE',
  'de': 'DE',
  'deutschland': 'DE',
  'france': 'FR',
  'fr': 'FR',
  'japan': 'JP',
  'jp': 'JP',
  'brazil': 'BR',
  'brasil': 'BR',
  'br': 'BR',
  'mexico': 'MX',
  'mx': 'MX',
  'spain': 'ES',
  'es': 'ES',
  'italy': 'IT',
  'it': 'IT',
  'netherlands': 'NL',
  'nl': 'NL',
  'sweden': 'SE',
  'se': 'SE',
  'norway': 'NO',
  'no': 'NO',
  'finland': 'FI',
  'fi': 'FI',
  'denmark': 'DK',
  'dk': 'DK',
  'poland': 'PL',
  'pl': 'PL',
  'ireland': 'IE',
  'ie': 'IE',
  'new zealand': 'NZ',
  'nz': 'NZ',
  'south korea': 'KR',
  'korea': 'KR',
  'kr': 'KR',
  'philippines': 'PH',
  'ph': 'PH',
  'india': 'IN',
  'in': 'IN',
  'singapore': 'SG',
  'sg': 'SG',
  'argentina': 'AR',
  'ar': 'AR',
  'chile': 'CL',
  'cl': 'CL',
  'colombia': 'CO',
  'co': 'CO',
  'portugal': 'PT',
  'pt': 'PT',
  'switzerland': 'CH',
  'ch': 'CH',
  'austria': 'AT',
  'at': 'AT',
  'belgium': 'BE',
  'be': 'BE',
};

export function normalizeCountryCode(input: string | undefined | null): string {
  if (!input) return '';
  const clean = input.trim().toLowerCase();
  if (COUNTRY_NAME_TO_CODE[clean]) return COUNTRY_NAME_TO_CODE[clean]!;
  if (/^[a-z]{2}$/i.test(input.trim())) return input.trim().toUpperCase();
  return '';
}

export function slugifyPart(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function makePlaceKey(parts: {
  precision?: LocationPrecision;
  city?: string;
  county?: string;
  stateCode?: string;
  state?: string;
  countryCode?: string;
  country: string;
}): string {
  const precision = parts.precision ?? 'city';
  const c = slugifyPart(parts.countryCode || parts.country || 'unknown');
  const s = slugifyPart(parts.stateCode || parts.state || '');
  const county = slugifyPart(parts.county || '');
  const city = slugifyPart(parts.city || '');
  if (precision === 'country') return `country:${c}`;
  if (precision === 'state') return `state:${[c, s || 'region'].join(':')}`;
  if (precision === 'county') {
    return `county:${[c, s, county || 'district'].filter(Boolean).join(':')}`;
  }
  return [c, s, city || 'unknown'].filter(Boolean).join(':');
}

function city(
  cityName: string,
  state: string,
  stateCode: string,
  country: string,
  countryCode: string,
  lat: number,
  lng: number,
): PlaceRecord {
  const displayLabel = stateCode
    ? `${cityName}, ${stateCode}, ${countryCode}`
    : state
      ? `${cityName}, ${state}, ${country}`
      : `${cityName}, ${country}`;
  return {
    placeKey: makePlaceKey({
      precision: 'city',
      city: cityName,
      stateCode,
      state,
      countryCode,
      country,
    }),
    precision: 'city',
    city: cityName,
    county: '',
    state,
    stateCode,
    country,
    countryCode,
    displayLabel,
    lat,
    lng,
  };
}

function countyPlace(
  countyName: string,
  state: string,
  stateCode: string,
  country: string,
  countryCode: string,
  lat: number,
  lng: number,
): PlaceRecord {
  const displayLabel =
    countryCode === 'US' && stateCode
      ? `${countyName}, ${stateCode}, US`
      : state
        ? `${countyName}, ${state}, ${country}`
        : `${countyName}, ${country}`;
  return {
    placeKey: makePlaceKey({
      precision: 'county',
      county: countyName,
      stateCode,
      state,
      countryCode,
      country,
    }),
    precision: 'county',
    city: '',
    county: countyName,
    state,
    stateCode,
    country,
    countryCode,
    displayLabel,
    lat,
    lng,
  };
}

function regionPlace(
  state: string,
  stateCode: string,
  country: string,
  countryCode: string,
  lat: number,
  lng: number,
): PlaceRecord {
  return {
    placeKey: makePlaceKey({
      precision: 'state',
      stateCode,
      state,
      countryCode,
      country,
    }),
    precision: 'state',
    city: '',
    county: '',
    state,
    stateCode,
    country,
    countryCode,
    displayLabel: `${state}, ${country}`,
    lat,
    lng,
  };
}

function countryPlace(
  country: string,
  countryCode: string,
  lat: number,
  lng: number,
): PlaceRecord {
  return {
    placeKey: makePlaceKey({
      precision: 'country',
      countryCode,
      country,
    }),
    precision: 'country',
    city: '',
    county: '',
    state: '',
    stateCode: '',
    country,
    countryCode,
    displayLabel: country,
    lat,
    lng,
  };
}

// Curated offline city dataset so autocomplete & offline fallback work instantaneously without external API calls.
export const FALLBACK_CITIES: PlaceRecord[] = [
  city('Seattle', 'Washington', 'WA', 'United States', 'US', 47.6062, -122.3321),
  city('Portland', 'Oregon', 'OR', 'United States', 'US', 45.5152, -122.6784),
  city('San Francisco', 'California', 'CA', 'United States', 'US', 37.7749, -122.4194),
  city('Los Angeles', 'California', 'CA', 'United States', 'US', 34.0522, -118.2437),
  city('San Diego', 'California', 'CA', 'United States', 'US', 32.7157, -117.1611),
  city('Phoenix', 'Arizona', 'AZ', 'United States', 'US', 33.4484, -112.074),
  city('Denver', 'Colorado', 'CO', 'United States', 'US', 39.7392, -104.9903),
  city('Salt Lake City', 'Utah', 'UT', 'United States', 'US', 40.7608, -111.891),
  city('Las Vegas', 'Nevada', 'NV', 'United States', 'US', 36.1699, -115.1398),
  city('Austin', 'Texas', 'TX', 'United States', 'US', 30.2672, -97.7431),
  city('Dallas', 'Texas', 'TX', 'United States', 'US', 32.7767, -96.797),
  city('Houston', 'Texas', 'TX', 'United States', 'US', 29.7604, -95.3698),
  city('Chicago', 'Illinois', 'IL', 'United States', 'US', 41.8781, -87.6298),
  city('Minneapolis', 'Minnesota', 'MN', 'United States', 'US', 44.9778, -93.265),
  city('Detroit', 'Michigan', 'MI', 'United States', 'US', 42.3314, -83.0458),
  city('Nashville', 'Tennessee', 'TN', 'United States', 'US', 36.1627, -86.7816),
  city('Atlanta', 'Georgia', 'GA', 'United States', 'US', 33.749, -84.388),
  city('Miami', 'Florida', 'FL', 'United States', 'US', 25.7617, -80.1918),
  city('Orlando', 'Florida', 'FL', 'United States', 'US', 28.5383, -81.3792),
  city('Charlotte', 'North Carolina', 'NC', 'United States', 'US', 35.2271, -80.8431),
  city('Washington', 'District of Columbia', 'DC', 'United States', 'US', 38.9072, -77.0369),
  city('Philadelphia', 'Pennsylvania', 'PA', 'United States', 'US', 39.9526, -75.1652),
  city('New York', 'New York', 'NY', 'United States', 'US', 40.7128, -74.006),
  city('Boston', 'Massachusetts', 'MA', 'United States', 'US', 42.3601, -71.0589),
  city('Honolulu', 'Hawaii', 'HI', 'United States', 'US', 21.3069, -157.8583),
  city('Anchorage', 'Alaska', 'AK', 'United States', 'US', 61.2181, -149.9003),
  city('Vancouver', 'British Columbia', 'BC', 'Canada', 'CA', 49.2827, -123.1207),
  city('Calgary', 'Alberta', 'AB', 'Canada', 'CA', 51.0447, -114.0719),
  city('Toronto', 'Ontario', 'ON', 'Canada', 'CA', 43.6532, -79.3832),
  city('Montreal', 'Quebec', 'QC', 'Canada', 'CA', 45.5017, -73.5673),
  city('Mexico City', 'CDMX', '', 'Mexico', 'MX', 19.4326, -99.1332),
  city('Guadalajara', 'Jalisco', '', 'Mexico', 'MX', 20.6597, -103.3496),
  city('Bogota', 'Cundinamarca', '', 'Colombia', 'CO', 4.711, -74.0721),
  city('Lima', 'Lima', '', 'Peru', 'PE', -12.0464, -77.0428),
  city('Santiago', 'Santiago', '', 'Chile', 'CL', -33.4489, -70.6693),
  city('Buenos Aires', 'Buenos Aires', '', 'Argentina', 'AR', -34.6037, -58.3816),
  city('Sao Paulo', 'Sao Paulo', '', 'Brazil', 'BR', -23.5505, -46.6333),
  city('Rio de Janeiro', 'Rio de Janeiro', '', 'Brazil', 'BR', -22.9068, -43.1729),
  city('London', 'England', '', 'United Kingdom', 'GB', 51.5072, -0.1276),
  city('Manchester', 'England', '', 'United Kingdom', 'GB', 53.4808, -2.2426),
  city('Edinburgh', 'Scotland', '', 'United Kingdom', 'GB', 55.9533, -3.1883),
  city('Dublin', 'Leinster', '', 'Ireland', 'IE', 53.3498, -6.2603),
  city('Paris', 'Ile-de-France', '', 'France', 'FR', 48.8566, 2.3522),
  city('Lyon', 'Auvergne-Rhone-Alpes', '', 'France', 'FR', 45.764, 4.8357),
  city('Madrid', 'Madrid', '', 'Spain', 'ES', 40.4168, -3.7038),
  city('Barcelona', 'Catalonia', '', 'Spain', 'ES', 41.3874, 2.1686),
  city('Lisbon', 'Lisbon', '', 'Portugal', 'PT', 38.7223, -9.1393),
  city('Amsterdam', 'North Holland', '', 'Netherlands', 'NL', 52.3676, 4.9041),
  city('Brussels', 'Brussels', '', 'Belgium', 'BE', 50.8503, 4.3517),
  city('Berlin', 'Berlin', '', 'Germany', 'DE', 52.52, 13.405),
  city('Munich', 'Bavaria', '', 'Germany', 'DE', 48.1351, 11.582),
  city('Hamburg', 'Hamburg', '', 'Germany', 'DE', 53.5511, 9.9937),
  city('Zurich', 'Zurich', '', 'Switzerland', 'CH', 47.3769, 8.5417),
  city('Vienna', 'Vienna', '', 'Austria', 'AT', 48.2082, 16.3738),
  city('Rome', 'Lazio', '', 'Italy', 'IT', 41.9028, 12.4964),
  city('Milan', 'Lombardy', '', 'Italy', 'IT', 45.4642, 9.19),
  city('Oslo', 'Oslo', '', 'Norway', 'NO', 59.9139, 10.7522),
  city('Stockholm', 'Stockholm', '', 'Sweden', 'SE', 59.3293, 18.0686),
  city('Copenhagen', 'Capital Region', '', 'Denmark', 'DK', 55.6761, 12.5683),
  city('Helsinki', 'Uusimaa', '', 'Finland', 'FI', 60.1699, 24.9384),
  city('Warsaw', 'Masovia', '', 'Poland', 'PL', 52.2297, 21.0122),
  city('Prague', 'Prague', '', 'Czechia', 'CZ', 50.0755, 14.4378),
  city('Athens', 'Attica', '', 'Greece', 'GR', 37.9838, 23.7275),
  city('Istanbul', 'Istanbul', '', 'Turkey', 'TR', 41.0082, 28.9784),
  city('Cairo', 'Cairo', '', 'Egypt', 'EG', 30.0444, 31.2357),
  city('Cape Town', 'Western Cape', '', 'South Africa', 'ZA', -33.9249, 18.4241),
  city('Lagos', 'Lagos', '', 'Nigeria', 'NG', 6.5244, 3.3792),
  city('Dubai', 'Dubai', '', 'United Arab Emirates', 'AE', 25.2048, 55.2708),
  city('Mumbai', 'Maharashtra', '', 'India', 'IN', 19.076, 72.8777),
  city('Bengaluru', 'Karnataka', '', 'India', 'IN', 12.9716, 77.5946),
  city('Bangkok', 'Bangkok', '', 'Thailand', 'TH', 13.7563, 100.5018),
  city('Singapore', 'Singapore', '', 'Singapore', 'SG', 1.3521, 103.8198),
  city('Manila', 'Metro Manila', '', 'Philippines', 'PH', 14.5995, 120.9842),
  city('Jakarta', 'Jakarta', '', 'Indonesia', 'ID', -6.2088, 106.8456),
  city('Taipei', 'Taipei', '', 'Taiwan', 'TW', 25.033, 121.5654),
  city('Seoul', 'Seoul', '', 'South Korea', 'KR', 37.5665, 126.978),
  city('Tokyo', 'Tokyo', '', 'Japan', 'JP', 35.6762, 139.6503),
  city('Osaka', 'Osaka', '', 'Japan', 'JP', 34.6937, 135.5023),
  city('Sydney', 'New South Wales', 'NSW', 'Australia', 'AU', -33.8688, 151.2093),
  city('Melbourne', 'Victoria', 'VIC', 'Australia', 'AU', -37.8136, 144.9631),
  city('Auckland', 'Auckland', '', 'New Zealand', 'NZ', -36.8485, 174.7633),
];

export const FALLBACK_COUNTIES: PlaceRecord[] = [
  countyPlace('King County', 'Washington', 'WA', 'United States', 'US', 47.4913, -121.8364),
  countyPlace('Pierce County', 'Washington', 'WA', 'United States', 'US', 47.0392, -122.1422),
  countyPlace('Multnomah County', 'Oregon', 'OR', 'United States', 'US', 45.5469, -122.4167),
  countyPlace('Los Angeles County', 'California', 'CA', 'United States', 'US', 34.3083, -118.225),
  countyPlace('Orange County', 'California', 'CA', 'United States', 'US', 33.7175, -117.8311),
  countyPlace('San Diego County', 'California', 'CA', 'United States', 'US', 33.0282, -116.7702),
  countyPlace('Santa Clara County', 'California', 'CA', 'United States', 'US', 37.2325, -121.6962),
  countyPlace('Maricopa County', 'Arizona', 'AZ', 'United States', 'US', 33.3484, -112.4912),
  countyPlace('Clark County', 'Nevada', 'NV', 'United States', 'US', 36.2152, -115.0138),
  countyPlace('Travis County', 'Texas', 'TX', 'United States', 'US', 30.3347, -97.7819),
  countyPlace('Harris County', 'Texas', 'TX', 'United States', 'US', 29.8573, -95.3924),
  countyPlace('Dallas County', 'Texas', 'TX', 'United States', 'US', 32.7667, -96.7779),
  countyPlace('Cook County', 'Illinois', 'IL', 'United States', 'US', 41.8414, -87.8166),
  countyPlace('Hennepin County', 'Minnesota', 'MN', 'United States', 'US', 45.0044, -93.4754),
  countyPlace('Wayne County', 'Michigan', 'MI', 'United States', 'US', 42.2817, -83.2602),
  countyPlace('Fulton County', 'Georgia', 'GA', 'United States', 'US', 33.7902, -84.467),
  countyPlace('Miami-Dade County', 'Florida', 'FL', 'United States', 'US', 25.6112, -80.499),
  countyPlace('Kings County (Brooklyn)', 'New York', 'NY', 'United States', 'US', 40.6501, -73.9496),
  countyPlace('Queens County', 'New York', 'NY', 'United States', 'US', 40.7282, -73.7949),
  countyPlace('Suffolk County', 'Massachusetts', 'MA', 'United States', 'US', 42.333, -71.0695),
  countyPlace('Cornwall', 'England', '', 'United Kingdom', 'GB', 50.266, -5.0527),
  countyPlace('Greater Manchester', 'England', '', 'United Kingdom', 'GB', 53.505, -2.31),
  countyPlace('Yorkshire', 'England', '', 'United Kingdom', 'GB', 53.9591, -1.0815),
  countyPlace('Peel Region', 'Ontario', 'ON', 'Canada', 'CA', 43.65, -79.73),
  countyPlace('Metro Vancouver', 'British Columbia', 'BC', 'Canada', 'CA', 49.25, -122.95),
];

export const FALLBACK_REGIONS: PlaceRecord[] = [
  regionPlace('Alabama', 'AL', 'United States', 'US', 32.8067, -86.7911),
  regionPlace('Alaska', 'AK', 'United States', 'US', 61.3707, -152.4044),
  regionPlace('Arizona', 'AZ', 'United States', 'US', 33.7298, -111.4312),
  regionPlace('Arkansas', 'AR', 'United States', 'US', 34.9697, -92.3731),
  regionPlace('California', 'CA', 'United States', 'US', 36.1162, -119.6816),
  regionPlace('Colorado', 'CO', 'United States', 'US', 39.0598, -105.3111),
  regionPlace('Connecticut', 'CT', 'United States', 'US', 41.5978, -72.7554),
  regionPlace('Delaware', 'DE', 'United States', 'US', 39.3185, -75.5071),
  regionPlace('District of Columbia', 'DC', 'United States', 'US', 38.8974, -77.0268),
  regionPlace('Florida', 'FL', 'United States', 'US', 27.7663, -81.6868),
  regionPlace('Georgia', 'GA', 'United States', 'US', 33.0406, -83.6431),
  regionPlace('Hawaii', 'HI', 'United States', 'US', 21.0943, -157.4983),
  regionPlace('Idaho', 'ID', 'United States', 'US', 44.2405, -114.4788),
  regionPlace('Illinois', 'IL', 'United States', 'US', 40.3495, -88.9861),
  regionPlace('Indiana', 'IN', 'United States', 'US', 39.8494, -86.2583),
  regionPlace('Iowa', 'IA', 'United States', 'US', 42.0115, -93.2105),
  regionPlace('Kansas', 'KS', 'United States', 'US', 38.5266, -96.7265),
  regionPlace('Kentucky', 'KY', 'United States', 'US', 37.6681, -84.6701),
  regionPlace('Louisiana', 'LA', 'United States', 'US', 31.1695, -91.8678),
  regionPlace('Maine', 'ME', 'United States', 'US', 44.6939, -69.3819),
  regionPlace('Maryland', 'MD', 'United States', 'US', 39.0639, -76.8021),
  regionPlace('Massachusetts', 'MA', 'United States', 'US', 42.2302, -71.5301),
  regionPlace('Michigan', 'MI', 'United States', 'US', 43.3266, -84.5361),
  regionPlace('Minnesota', 'MN', 'United States', 'US', 45.6945, -93.9002),
  regionPlace('Mississippi', 'MS', 'United States', 'US', 32.7416, -89.6787),
  regionPlace('Missouri', 'MO', 'United States', 'US', 38.4561, -92.2884),
  regionPlace('Montana', 'MT', 'United States', 'US', 46.9219, -110.4544),
  regionPlace('Nebraska', 'NE', 'United States', 'US', 41.1254, -98.2681),
  regionPlace('Nevada', 'NV', 'United States', 'US', 38.3135, -117.0554),
  regionPlace('New Hampshire', 'NH', 'United States', 'US', 43.4525, -71.5639),
  regionPlace('New Jersey', 'NJ', 'United States', 'US', 40.2989, -74.521),
  regionPlace('New Mexico', 'NM', 'United States', 'US', 34.8405, -106.2485),
  regionPlace('New York', 'NY', 'United States', 'US', 42.1657, -74.9481),
  regionPlace('North Carolina', 'NC', 'United States', 'US', 35.6301, -79.8064),
  regionPlace('North Dakota', 'ND', 'United States', 'US', 47.5289, -99.784),
  regionPlace('Ohio', 'OH', 'United States', 'US', 40.3888, -82.7649),
  regionPlace('Oklahoma', 'OK', 'United States', 'US', 35.5653, -96.9289),
  regionPlace('Oregon', 'OR', 'United States', 'US', 44.572, -122.0709),
  regionPlace('Pennsylvania', 'PA', 'United States', 'US', 40.5908, -77.2098),
  regionPlace('Rhode Island', 'RI', 'United States', 'US', 41.6809, -71.5118),
  regionPlace('South Carolina', 'SC', 'United States', 'US', 33.8569, -80.945),
  regionPlace('South Dakota', 'SD', 'United States', 'US', 44.2998, -99.4388),
  regionPlace('Tennessee', 'TN', 'United States', 'US', 35.7478, -86.6923),
  regionPlace('Texas', 'TX', 'United States', 'US', 31.0545, -97.5635),
  regionPlace('Utah', 'UT', 'United States', 'US', 40.15, -111.8624),
  regionPlace('Vermont', 'VT', 'United States', 'US', 44.0459, -72.7107),
  regionPlace('Virginia', 'VA', 'United States', 'US', 37.7693, -78.17),
  regionPlace('Washington', 'WA', 'United States', 'US', 47.4009, -121.4905),
  regionPlace('West Virginia', 'WV', 'United States', 'US', 38.4912, -80.9545),
  regionPlace('Wisconsin', 'WI', 'United States', 'US', 44.2685, -89.6165),
  regionPlace('Wyoming', 'WY', 'United States', 'US', 42.756, -107.3025),
  regionPlace('Ontario', 'ON', 'Canada', 'CA', 51.2538, -85.3232),
  regionPlace('Quebec', 'QC', 'Canada', 'CA', 52.9399, -73.5491),
  regionPlace('British Columbia', 'BC', 'Canada', 'CA', 53.7267, -127.6476),
  regionPlace('Alberta', 'AB', 'Canada', 'CA', 53.9333, -116.5765),
  regionPlace('Manitoba', 'MB', 'Canada', 'CA', 53.7609, -98.8139),
  regionPlace('Nova Scotia', 'NS', 'Canada', 'CA', 44.682, -63.7443),
  regionPlace('England', '', 'United Kingdom', 'GB', 52.3555, -1.1743),
  regionPlace('Scotland', '', 'United Kingdom', 'GB', 56.4907, -4.2026),
  regionPlace('Wales', '', 'United Kingdom', 'GB', 52.1307, -3.7837),
  regionPlace('Northern Ireland', '', 'United Kingdom', 'GB', 54.7877, -6.4923),
  regionPlace('New South Wales', 'NSW', 'Australia', 'AU', -31.2532, 146.9211),
  regionPlace('Victoria', 'VIC', 'Australia', 'AU', -36.8495, 144.362),
  regionPlace('Queensland', 'QLD', 'Australia', 'AU', -22.5752, 144.0848),
  regionPlace('Bavaria', '', 'Germany', 'DE', 48.7904, 11.4979),
  regionPlace('North Rhine-Westphalia', '', 'Germany', 'DE', 51.4332, 7.6616),
  regionPlace('Ile-de-France', '', 'France', 'FR', 48.8499, 2.637),
  regionPlace('Catalonia', '', 'Spain', 'ES', 41.5912, 1.5209),
  regionPlace('Tokyo Prefecture', '', 'Japan', 'JP', 35.6895, 139.6917),
  regionPlace('Osaka Prefecture', '', 'Japan', 'JP', 34.6863, 135.52),
  regionPlace('Sao Paulo', '', 'Brazil', 'BR', -22.2587, -48.6348),
];

export const FALLBACK_COUNTRIES: PlaceRecord[] = [
  countryPlace('United States', 'US', 39.8283, -98.5795),
  countryPlace('Canada', 'CA', 56.1304, -106.3468),
  countryPlace('Mexico', 'MX', 23.6345, -102.5528),
  countryPlace('United Kingdom', 'GB', 55.3781, -3.436),
  countryPlace('Ireland', 'IE', 53.1424, -7.6921),
  countryPlace('France', 'FR', 46.2276, 2.2137),
  countryPlace('Germany', 'DE', 51.1657, 10.4515),
  countryPlace('Spain', 'ES', 40.4637, -3.7492),
  countryPlace('Portugal', 'PT', 39.3999, -8.2245),
  countryPlace('Italy', 'IT', 41.8719, 12.5674),
  countryPlace('Netherlands', 'NL', 52.1326, 5.2913),
  countryPlace('Belgium', 'BE', 50.5039, 4.4699),
  countryPlace('Switzerland', 'CH', 46.8182, 8.2275),
  countryPlace('Austria', 'AT', 47.5162, 14.5501),
  countryPlace('Poland', 'PL', 51.9194, 19.1451),
  countryPlace('Czechia', 'CZ', 49.8175, 15.473),
  countryPlace('Denmark', 'DK', 56.2639, 9.5018),
  countryPlace('Norway', 'NO', 60.472, 8.4689),
  countryPlace('Sweden', 'SE', 60.1282, 18.6435),
  countryPlace('Finland', 'FI', 61.9241, 25.7482),
  countryPlace('Greece', 'GR', 39.0742, 21.8243),
  countryPlace('Turkey', 'TR', 38.9637, 35.2433),
  countryPlace('Ukraine', 'UA', 48.3794, 31.1656),
  countryPlace('Romania', 'RO', 45.9432, 24.9668),
  countryPlace('Brazil', 'BR', -14.235, -51.9253),
  countryPlace('Argentina', 'AR', -38.4161, -63.6167),
  countryPlace('Chile', 'CL', -35.6751, -71.543),
  countryPlace('Colombia', 'CO', 4.5709, -74.2973),
  countryPlace('Peru', 'PE', -9.19, -75.0152),
  countryPlace('Australia', 'AU', -25.2744, 133.7751),
  countryPlace('New Zealand', 'NZ', -40.9006, 174.886),
  countryPlace('Japan', 'JP', 36.2048, 138.2529),
  countryPlace('South Korea', 'KR', 35.9078, 127.7669),
  countryPlace('Taiwan', 'TW', 23.6978, 120.9605),
  countryPlace('Singapore', 'SG', 1.3521, 103.8198),
  countryPlace('Philippines', 'PH', 12.8797, 121.774),
  countryPlace('Thailand', 'TH', 15.87, 100.9925),
  countryPlace('Vietnam', 'VN', 14.0583, 108.2772),
  countryPlace('Indonesia', 'ID', -0.7893, 113.9213),
  countryPlace('Malaysia', 'MY', 4.2105, 101.9758),
  countryPlace('India', 'IN', 20.5937, 78.9629),
  countryPlace('United Arab Emirates', 'AE', 23.4241, 53.8478),
  countryPlace('South Africa', 'ZA', -30.5595, 22.9375),
  countryPlace('Nigeria', 'NG', 9.082, 8.6753),
  countryPlace('Egypt', 'EG', 26.8206, 30.8025),
  countryPlace('Kenya', 'KE', -0.0236, 37.9062),
];
