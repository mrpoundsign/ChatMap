import type { AuthProvider } from '../shared/types.js';
import type { AppEnv } from './env.js';

export interface OAuthProfile {
  provider: AuthProvider;
  providerUserId: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
}

const VALID_AUTH_PROVIDERS = new Set<AuthProvider>(['twitch', 'youtube', 'tiktok', 'kick']);

export function normalizeAuthProvider(input: unknown): AuthProvider | null {
  if (typeof input === 'string') {
    const clean = input.trim().toLowerCase() as AuthProvider;
    if (VALID_AUTH_PROVIDERS.has(clean)) return clean;
  }
  return null;
}

export function normalizeHandle(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 40);
}

export function getConfiguredProviders(env: AppEnv): Record<AuthProvider, boolean> {
  return {
    twitch: Boolean(env.TWITCH_CLIENT_ID?.trim() && env.TWITCH_CLIENT_SECRET?.trim()),
    youtube: Boolean(env.YOUTUBE_CLIENT_ID?.trim() && env.YOUTUBE_CLIENT_SECRET?.trim()),
    tiktok: Boolean(env.TIKTOK_CLIENT_KEY?.trim() && env.TIKTOK_CLIENT_SECRET?.trim()),
    kick: Boolean(env.KICK_CLIENT_ID?.trim() && env.KICK_CLIENT_SECRET?.trim()),
  };
}

export function buildAuthorizeUrl(
  provider: AuthProvider,
  env: AppEnv,
  opts: { redirectUri: string; state: string; codeChallenge: string },
): string {
  if (provider === 'twitch') {
    const u = new URL('https://id.twitch.tv/oauth2/authorize');
    u.searchParams.set('client_id', env.TWITCH_CLIENT_ID!);
    u.searchParams.set('redirect_uri', opts.redirectUri);
    u.searchParams.set('response_type', 'code');
    u.searchParams.set('scope', '');
    u.searchParams.set('state', opts.state);
    return u.toString();
  }

  if (provider === 'youtube') {
    const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    u.searchParams.set('client_id', env.YOUTUBE_CLIENT_ID!);
    u.searchParams.set('redirect_uri', opts.redirectUri);
    u.searchParams.set('response_type', 'code');
    u.searchParams.set(
      'scope',
      'openid profile https://www.googleapis.com/auth/youtube.readonly',
    );
    u.searchParams.set('code_challenge', opts.codeChallenge);
    u.searchParams.set('code_challenge_method', 'S256');
    u.searchParams.set('state', opts.state);
    u.searchParams.set('prompt', 'select_account');
    return u.toString();
  }

  if (provider === 'kick') {
    const u = new URL('https://id.kick.com/oauth/authorize');
    u.searchParams.set('client_id', env.KICK_CLIENT_ID!);
    u.searchParams.set('redirect_uri', opts.redirectUri);
    u.searchParams.set('response_type', 'code');
    u.searchParams.set('scope', 'user:read');
    u.searchParams.set('code_challenge', opts.codeChallenge);
    u.searchParams.set('code_challenge_method', 'S256');
    u.searchParams.set('state', opts.state);
    return u.toString();
  }

  // TikTok Login Kit v2
  const u = new URL('https://www.tiktok.com/v2/auth/authorize/');
  u.searchParams.set('client_key', env.TIKTOK_CLIENT_KEY!);
  u.searchParams.set('redirect_uri', opts.redirectUri);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'user.info.basic,user.info.profile');
  u.searchParams.set('code_challenge', opts.codeChallenge);
  u.searchParams.set('code_challenge_method', 'S256');
  u.searchParams.set('state', opts.state);
  return u.toString();
}

export async function exchangeOAuthCode(
  provider: AuthProvider,
  env: AppEnv,
  opts: { code: string; redirectUri: string; codeVerifier?: string | null },
): Promise<OAuthProfile> {
  if (provider === 'twitch') {
    const tokenRes = await fetch('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.TWITCH_CLIENT_ID!,
        client_secret: env.TWITCH_CLIENT_SECRET!,
        code: opts.code,
        grant_type: 'authorization_code',
        redirect_uri: opts.redirectUri,
      }),
    });
    if (!tokenRes.ok) throw new Error('Failed to exchange Twitch OAuth token');
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) throw new Error('Twitch access token missing');

    const userRes = await fetch('https://api.twitch.tv/helix/users', {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        'Client-Id': env.TWITCH_CLIENT_ID!,
      },
    });
    if (!userRes.ok) throw new Error('Failed to fetch Twitch user profile');
    const userJson = (await userRes.json()) as {
      data?: Array<{
        id: string;
        login: string;
        display_name: string;
        profile_image_url: string;
      }>;
    };
    const u = userJson.data?.[0];
    if (!u) throw new Error('Twitch user profile empty');
    return {
      provider: 'twitch',
      providerUserId: u.id,
      handle: normalizeHandle(u.login),
      displayName: u.display_name || u.login,
      avatarUrl: u.profile_image_url || '',
    };
  }

  if (provider === 'youtube') {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.YOUTUBE_CLIENT_ID!,
        client_secret: env.YOUTUBE_CLIENT_SECRET!,
        code: opts.code,
        grant_type: 'authorization_code',
        redirect_uri: opts.redirectUri,
        ...(opts.codeVerifier ? { code_verifier: opts.codeVerifier } : {}),
      }),
    });
    if (!tokenRes.ok) throw new Error('Failed to exchange Google OAuth token');
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) throw new Error('Google access token missing');

    // Fetch Google OIDC profile (guaranteed) + YouTube channel handle/title if user has a channel
    const oidcRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!oidcRes.ok) throw new Error('Failed to fetch Google userinfo');
    const oidc = (await oidcRes.json()) as {
      sub?: string;
      name?: string;
      picture?: string;
    };

    let ytId = oidc.sub || '';
    let handle = normalizeHandle(oidc.name || 'youtube-user');
    let displayName = oidc.name || 'YouTube Creator';
    let avatarUrl = oidc.picture || '';

    const ytRes = await fetch(
      'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
      { headers: { Authorization: `Bearer ${tokenData.access_token}` } },
    ).catch(() => null);

    if (ytRes?.ok) {
      const ytJson = (await ytRes.json()) as {
        items?: Array<{
          id?: string;
          snippet?: {
            title?: string;
            customUrl?: string;
            thumbnails?: { default?: { url?: string }; medium?: { url?: string } };
          };
        }>;
      };
      const ch = ytJson.items?.[0];
      if (ch?.id) {
        ytId = ch.id;
        displayName = ch.snippet?.title || displayName;
        handle = normalizeHandle(ch.snippet?.customUrl || ch.snippet?.title || handle);
        avatarUrl =
          ch.snippet?.thumbnails?.medium?.url ||
          ch.snippet?.thumbnails?.default?.url ||
          avatarUrl;
      }
    }

    if (!ytId) throw new Error('YouTube/Google user ID missing');
    return {
      provider: 'youtube',
      providerUserId: ytId,
      handle: handle || `yt_${ytId.slice(0, 12)}`,
      displayName,
      avatarUrl,
    };
  }

  if (provider === 'kick') {
    const tokenRes = await fetch('https://id.kick.com/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: env.KICK_CLIENT_ID!,
        client_secret: env.KICK_CLIENT_SECRET!,
        code: opts.code,
        redirect_uri: opts.redirectUri,
        ...(opts.codeVerifier ? { code_verifier: opts.codeVerifier } : {}),
      }),
    });
    if (!tokenRes.ok) throw new Error('Failed to exchange Kick OAuth token');
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) throw new Error('Kick access token missing');

    const userRes = await fetch('https://api.kick.com/public/v1/users', {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/json',
      },
    });
    if (!userRes.ok) throw new Error('Failed to fetch Kick user profile');
    const userJson = (await userRes.json()) as {
      data?: Array<{
        user_id?: number | string;
        name?: string;
        profile_picture?: string;
      }>;
    };
    const u = userJson.data?.[0];
    if (!u || u.user_id === undefined || u.user_id === null) {
      throw new Error('Kick user profile missing user_id');
    }
    const providerUserId = String(u.user_id);
    return {
      provider: 'kick',
      providerUserId,
      handle: normalizeHandle(u.name || '') || `kick_${providerUserId}`,
      displayName: u.name || 'Kick Creator',
      avatarUrl: u.profile_picture || '',
    };
  }

  // TikTok Login Kit v2
  const tokenRes = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_key: env.TIKTOK_CLIENT_KEY!,
      client_secret: env.TIKTOK_CLIENT_SECRET!,
      code: opts.code,
      grant_type: 'authorization_code',
      redirect_uri: opts.redirectUri,
      ...(opts.codeVerifier ? { code_verifier: opts.codeVerifier } : {}),
    }),
  });
  if (!tokenRes.ok) throw new Error('Failed to exchange TikTok OAuth token');
  const tokenData = (await tokenRes.json()) as {
    access_token?: string;
    open_id?: string;
  };
  if (!tokenData.access_token) throw new Error('TikTok access token missing');

  const userRes = await fetch(
    'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url,username',
    {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    },
  );
  if (!userRes.ok) throw new Error('Failed to fetch TikTok user profile');
  const userJson = (await userRes.json()) as {
    data?: {
      user?: {
        open_id?: string;
        username?: string;
        display_name?: string;
        avatar_url?: string;
      };
    };
  };
  const ttUser = userJson.data?.user;
  const openId = ttUser?.open_id || tokenData.open_id;
  if (!openId) throw new Error('TikTok open_id missing');
  const displayName = ttUser?.display_name || ttUser?.username || 'TikTok Creator';
  const handle = normalizeHandle(ttUser?.username || displayName) || `tt_${openId.slice(0, 10)}`;

  return {
    provider: 'tiktok',
    providerUserId: openId,
    handle,
    displayName,
    avatarUrl: ttUser?.avatar_url || '',
  };
}
