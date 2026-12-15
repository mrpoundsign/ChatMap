export type Platform = 'twitch' | 'youtube' | 'tiktok' | 'kick' | 'other';

export type SubmissionStatus = 'pending' | 'approved' | 'rejected';

export type PinStyle = 'dot' | 'pushpin' | 'badge';

export type MapViewPreset =
  | 'world'
  | 'north_america'
  | 'europe'
  | 'asia_pacific'
  | 'south_america';

export type MapPresetId =
  | 'obsidian'
  | 'corkboard'
  | 'pastel'
  | 'twitch_midnight'
  | 'transparent_obs'
  | 'custom';

export interface MapTier {
  minCount: number;
  label: string;
  color: string;
}

export interface MapTheme {
  presetId: MapPresetId;
  oceanColor: string;
  transparentOcean: boolean;
  landColor: string;
  borderColor: string;
  graticuleColor: string;
  showGraticule: boolean;
  showUsStates: boolean;
  choroplethEnabled: boolean;
  choroplethLowColor: string;
  choroplethHighColor: string;
  pinStyle: PinStyle;
  defaultView: MapViewPreset;
  clusterPins: boolean;
  tiers: MapTier[];
}

export type LocationPrecision = 'city' | 'county' | 'state' | 'country';

export type ViewerVisibility = 'anonymous' | 'private' | 'public';

export type MapDataMode = 'all' | 'live';

export interface ViewerHandleEntry {
  platform: AuthProvider;
  handle: string;
}

export interface ViewerRegistrationInfo {
  id: string;
  status: SubmissionStatus;
  visibility: ViewerVisibility;
  viewerName: string;
  platform: Platform;
  handles: ViewerHandleEntry[];
  autoCheckin: boolean;
  place: PlaceRecord;
  createdAt: string;
  updatedAt: string;
  checkedInCurrentSession: boolean;
  lifetimeCheckins: number;
}

export interface StreamSessionSummary {
  id: string;
  title: string;
  status: 'live' | 'ended';
  startedAt: string;
  endedAt: string | null;
  checkins: number;
  countries: number;
  states: number;
}

export interface MilestoneEvent {
  id: string;
  kind: 'new_country' | 'new_state' | 'country_milestone' | 'state_milestone';
  label: string;
  detail: string;
  visibleAfter: string;
  createdAt: string;
}

export interface AdminAnalyticsPayload {
  allTime: {
    totalRegistered: number;
    approved: number;
    countries: number;
    states: number;
    platforms: Record<Platform, number>;
    visibility: Record<ViewerVisibility, number>;
    newLast30Days: number;
    returningViewers: number;
    lifetimeCheckins: number;
    autoCheckinOptIn: number;
  };
  liveSession: StreamSessionSummary | null;
  recentSessions: StreamSessionSummary[];
  mostDiverseSession: StreamSessionSummary | null;
  monthlyGrowth: Array<{
    month: string;
    registrations: number;
    checkins: number;
  }>;
}

export interface PlaceRecord {
  placeKey: string;
  precision: LocationPrecision;
  city: string;
  county: string;
  state: string;
  stateCode: string;
  country: string;
  countryCode: string;
  displayLabel: string;
  lat: number;
  lng: number;
}

export interface PublicViewerEntry {
  id: string;
  name: string;
  platform: Platform;
  createdAt: string;
}

export interface PlaceAggregate {
  place: PlaceRecord;
  count: number;
  platforms: Record<Platform, number>;
  viewers: PublicViewerEntry[];
  latestApprovedAt: string;
}

export interface StreamerPublicInfo {
  slug: string;
  displayName: string;
  avatarUrl: string;
  mapTitle: string;
  privacyMode: boolean;
  requireApproval: boolean;
  submissionsOpen: boolean;
  maxPrecision: LocationPrecision;
  customDomain: string | null;
}

export interface PublicMapPayload {
  streamer: StreamerPublicInfo;
  mode: MapDataMode;
  liveSession: StreamSessionSummary | null;
  recentMilestones: MilestoneEvent[];
  theme: MapTheme;
  places: PlaceAggregate[];
  countryCounts: Record<string, number>;
  stateCounts: Record<string, number>;
  totals: {
    viewers: number;
    cities: number;
    countries: number;
    states: number;
    platforms: Record<Platform, number>;
  };
  updatedAt: string;
}

export type PhysicalPinStatus =
  | 'unpinned'
  | 'color_changed'
  | 'count_changed'
  | 'synced';

export interface PhysicalPinRow {
  place: PlaceRecord;
  approvedCount: number;
  pinnedCount: number;
  pinNote: string;
  pinnedAt: string | null;
  currentTier: MapTier;
  pinnedTier: MapTier | null;
  pinStatus: PhysicalPinStatus;
  viewers: PublicViewerEntry[];
}

export interface SubmissionRow {
  id: string;
  viewerName: string;
  platform: Platform;
  visibility: ViewerVisibility;
  handles: ViewerHandleEntry[];
  autoCheckin: boolean;
  status: SubmissionStatus;
  place: PlaceRecord;
  createdAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
}

export type AuthProvider = 'twitch' | 'youtube' | 'tiktok' | 'kick';

export interface LinkedIdentity {
  provider: AuthProvider;
  providerUserId: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  linkedAt: string;
}

export interface ModeratorInfo {
  provider: AuthProvider;
  handle: string;
  addedAt: string;
}

export interface CustomDomainInfo {
  domain: string | null;
  cfHostnameId: string | null;
  status: string;
  cnameTarget: string;
  txtName: string | null;
  txtValue: string | null;
  mode: 'cloudflare' | 'manual';
}

export interface AdminOverviewPayload {
  streamer: StreamerPublicInfo & {
    ownerHandle: string;
    physicalMapEnabled: boolean;
    milestoneDelaySeconds: number;
    botKeyPrefix: string | null;
  };
  role: 'owner' | 'moderator';
  liveSession: StreamSessionSummary | null;
  theme: MapTheme;
  counts: {
    pending: number;
    approved: number;
    rejected: number;
    needsPinAction: number;
  };
  moderators: ModeratorInfo[];
  linkedIdentities: LinkedIdentity[];
  customDomain: CustomDomainInfo;
}

export interface AuthStreamerSummary {
  slug: string;
  displayName: string;
  avatarUrl: string;
  mapTitle: string;
  role: 'owner' | 'moderator';
}

export interface DevUserSummary {
  provider: AuthProvider;
  handle: string;
  displayName: string;
  slug: string;
}

export interface AuthSessionInfo {
  authenticated: boolean;
  devAuthEnabled: boolean;
  configuredProviders: Record<AuthProvider, boolean>;
  user: {
    id: string;
    displayName: string;
    avatarUrl: string;
    identities: LinkedIdentity[];
  } | null;
  accessibleMaps: AuthStreamerSummary[];
  devUsers?: DevUserSummary[];
}

export interface TenantResolution {
  isCustomDomain: boolean;
  slug?: string;
  displayName?: string;
  mapTitle?: string;
  primaryBaseUrl?: string;
}
