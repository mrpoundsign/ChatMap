import type {
  AdminAnalyticsPayload,
  AdminOverviewPayload,
  AuthProvider,
  AuthSessionInfo,
  CustomDomainInfo,
  LocationPrecision,
  MapDataMode,
  PhysicalPinRow,
  PlaceRecord,
  PublicMapPayload,
  StreamSessionSummary,
  SubmissionRow,
  TenantResolution,
  ViewerHandleEntry,
  ViewerRegistrationInfo,
  ViewerVisibility,
} from '../shared/types.js';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getTenant: () => requestJson<TenantResolution>('/api/tenant'),
  getMe: () => requestJson<AuthSessionInfo>('/api/auth/me'),
  devLogin: (
    login: string,
    provider: AuthProvider = 'twitch',
    displayName?: string,
  ) =>
    requestJson<{ ok: boolean; provider: AuthProvider; handle: string }>(
      '/api/auth/dev-login',
      {
        method: 'POST',
        body: JSON.stringify({ login, provider, displayName }),
      },
    ),
  devLink: (provider: AuthProvider, handle: string, displayName?: string) =>
    requestJson<{ ok: boolean; provider: AuthProvider; handle: string }>(
      '/api/auth/dev-link',
      {
        method: 'POST',
        body: JSON.stringify({ provider, handle, displayName }),
      },
    ),
  unlinkIdentity: (provider: AuthProvider, providerUserId?: string) =>
    requestJson<{ ok: boolean }>(
      `/api/auth/identities/${encodeURIComponent(provider)}${
        providerUserId ? `?providerUserId=${encodeURIComponent(providerUserId)}` : ''
      }`,
      { method: 'DELETE' },
    ),
  updateAccount: (displayName: string) =>
    requestJson<{ ok: boolean; displayName: string }>('/api/account', {
      method: 'PATCH',
      body: JSON.stringify({ displayName }),
    }),
  createMyMap: () =>
    requestJson<{ ok: boolean; slug: string }>('/api/account/map', {
      method: 'POST',
    }),
  logout: () => requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  geocode: (q: string, precision: LocationPrecision = 'city') =>
    requestJson<{ results: PlaceRecord[] }>(
      `/api/geocode?q=${encodeURIComponent(q)}&precision=${encodeURIComponent(precision)}`,
    ),

  getPublicMap: (slug: string, mode: MapDataMode = 'all') =>
    requestJson<PublicMapPayload>(
      `/api/maps/${encodeURIComponent(slug)}?mode=${encodeURIComponent(mode)}`,
    ),

  submitLocation: (
    slug: string,
    body: {
      viewerName?: string;
      platform?: string;
      visibility?: ViewerVisibility;
      handles?: ViewerHandleEntry[];
      autoCheckin?: boolean;
      checkInNow?: boolean;
      precision?: LocationPrecision;
      place?: PlaceRecord;
      city?: string;
      county?: string;
      state?: string;
      country?: string;
    },
  ) =>
    requestJson<{
      id: string;
      status: string;
      visibility: ViewerVisibility;
      place: PlaceRecord;
      viewerToken: string;
      checkedInLive: boolean;
      message: string;
    }>(`/api/maps/${encodeURIComponent(slug)}/submissions`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getMyRegistration: (slug: string, viewerToken: string) =>
    requestJson<ViewerRegistrationInfo>(
      `/api/maps/${encodeURIComponent(slug)}/viewer/me`,
      { headers: { 'X-Viewer-Token': viewerToken } },
    ),

  updateMyRegistration: (
    slug: string,
    viewerToken: string,
    body: {
      viewerName?: string;
      platform?: string;
      visibility?: ViewerVisibility;
      handles?: ViewerHandleEntry[];
      autoCheckin?: boolean;
      precision?: LocationPrecision;
      place?: PlaceRecord;
      city?: string;
      county?: string;
      state?: string;
      country?: string;
    },
  ) =>
    requestJson<{ registration: ViewerRegistrationInfo; message: string }>(
      `/api/maps/${encodeURIComponent(slug)}/viewer/me`,
      {
        method: 'PATCH',
        headers: { 'X-Viewer-Token': viewerToken },
        body: JSON.stringify(body),
      },
    ),

  deleteMyRegistration: (slug: string, viewerToken: string) =>
    requestJson<{ ok: boolean }>(
      `/api/maps/${encodeURIComponent(slug)}/viewer/me`,
      {
        method: 'DELETE',
        headers: { 'X-Viewer-Token': viewerToken },
      },
    ),

  checkInViewer: (slug: string, viewerToken: string) =>
    requestJson<{
      ok: boolean;
      alreadyCheckedIn: boolean;
      sessionId: string;
      message: string;
    }>(`/api/maps/${encodeURIComponent(slug)}/viewer/checkin`, {
      method: 'POST',
      headers: { 'X-Viewer-Token': viewerToken },
    }),

  getAdminOverview: (slug: string) =>
    requestJson<AdminOverviewPayload>(
      `/api/admin/${encodeURIComponent(slug)}/overview`,
    ),

  getSubmissions: (slug: string, status?: string) =>
    requestJson<{ submissions: SubmissionRow[] }>(
      `/api/admin/${encodeURIComponent(slug)}/submissions${status ? `?status=${encodeURIComponent(status)}` : ''}`,
    ),

  patchSubmission: (
    slug: string,
    id: string,
    body: {
      status?: string;
      viewerName?: string;
      platform?: string;
      precision?: LocationPrecision;
      place?: PlaceRecord;
      city?: string;
      county?: string;
      state?: string;
      country?: string;
    },
  ) =>
    requestJson<{ ok: boolean }>(
      `/api/admin/${encodeURIComponent(slug)}/submissions/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(body) },
    ),

  bulkSubmissions: (slug: string, ids: string[], status: string) =>
    requestJson<{ ok: boolean; updated: number }>(
      `/api/admin/${encodeURIComponent(slug)}/submissions/bulk`,
      { method: 'POST', body: JSON.stringify({ ids, status }) },
    ),

  deleteSubmission: (slug: string, id: string) =>
    requestJson<{ ok: boolean }>(
      `/api/admin/${encodeURIComponent(slug)}/submissions/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ),

  getPhysicalPins: (slug: string) =>
    requestJson<{ pins: PhysicalPinRow[] }>(
      `/api/admin/${encodeURIComponent(slug)}/physical-pins`,
    ),

  savePhysicalPin: (
    slug: string,
    placeKey: string,
    pinnedCount: number,
    pinNote = '',
  ) =>
    requestJson<{ ok: boolean; pinnedCount: number; pinnedAt: string | null }>(
      `/api/admin/${encodeURIComponent(slug)}/physical-pins/${encodeURIComponent(placeKey)}`,
      { method: 'PUT', body: JSON.stringify({ pinnedCount, pinNote }) },
    ),

  saveSettings: (
    slug: string,
    body: {
      mapTitle?: string;
      slug?: string;
      privacyMode?: boolean;
      requireApproval?: boolean;
      submissionsOpen?: boolean;
      physicalMapEnabled?: boolean;
      maxPrecision?: LocationPrecision;
      milestoneDelaySeconds?: number;
      theme?: unknown;
    },
  ) =>
    requestJson<{ ok: boolean; slug: string }>(
      `/api/admin/${encodeURIComponent(slug)}/settings`,
      { method: 'PATCH', body: JSON.stringify(body) },
    ),

  startStreamSession: (slug: string, title = '') =>
    requestJson<{ ok: boolean; session: StreamSessionSummary }>(
      `/api/admin/${encodeURIComponent(slug)}/sessions/start`,
      { method: 'POST', body: JSON.stringify({ title }) },
    ),

  endStreamSession: (slug: string) =>
    requestJson<{ ok: boolean; session: StreamSessionSummary }>(
      `/api/admin/${encodeURIComponent(slug)}/sessions/end`,
      { method: 'POST' },
    ),

  getAnalytics: (slug: string) =>
    requestJson<AdminAnalyticsPayload>(
      `/api/admin/${encodeURIComponent(slug)}/analytics`,
    ),

  generateBotKey: (slug: string) =>
    requestJson<{ ok: boolean; apiKey: string; prefix: string }>(
      `/api/admin/${encodeURIComponent(slug)}/bot-key`,
      { method: 'POST' },
    ),

  revokeBotKey: (slug: string) =>
    requestJson<{ ok: boolean }>(
      `/api/admin/${encodeURIComponent(slug)}/bot-key`,
      { method: 'DELETE' },
    ),

  addModerator: (slug: string, provider: AuthProvider, handle: string) =>
    requestJson<{ ok: boolean; provider: AuthProvider; handle: string }>(
      `/api/admin/${encodeURIComponent(slug)}/moderators`,
      { method: 'POST', body: JSON.stringify({ provider, handle }) },
    ),

  removeModerator: (slug: string, provider: AuthProvider, handle: string) =>
    requestJson<{ ok: boolean }>(
      `/api/admin/${encodeURIComponent(slug)}/moderators/${encodeURIComponent(provider)}/${encodeURIComponent(handle)}`,
      { method: 'DELETE' },
    ),

  setCustomDomain: (slug: string, domain: string) =>
    requestJson<CustomDomainInfo>(
      `/api/admin/${encodeURIComponent(slug)}/custom-domain`,
      { method: 'PUT', body: JSON.stringify({ domain }) },
    ),

  refreshCustomDomainStatus: (slug: string) =>
    requestJson<CustomDomainInfo>(
      `/api/admin/${encodeURIComponent(slug)}/custom-domain/status`,
    ),

  deleteCustomDomain: (slug: string) =>
    requestJson<{ ok: boolean }>(
      `/api/admin/${encodeURIComponent(slug)}/custom-domain`,
      { method: 'DELETE' },
    ),
};
