import type { StreamPlatform } from '../shared/types.js';
import type { AppEnv } from './env.js';

export interface DiscordProfile {
  discordId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  verified: boolean;
}

const VALID_STREAM_PLATFORMS = new Set<StreamPlatform>([
  'twitch',
  'youtube',
  'tiktok',
  'kick',
]);

export function normalizeStreamPlatform(input: unknown): StreamPlatform | null {
  if (typeof input === 'string') {
    const clean = input.trim().toLowerCase() as StreamPlatform;
    if (VALID_STREAM_PLATFORMS.has(clean)) return clean;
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

export function isDiscordConfigured(env: AppEnv): boolean {
  return Boolean(
    env.DISCORD_CLIENT_ID?.trim() && env.DISCORD_CLIENT_SECRET?.trim(),
  );
}

export function buildDiscordAuthorizeUrl(
  env: AppEnv,
  opts: { redirectUri: string; state: string; codeChallenge: string },
): string {
  const u = new URL('https://discord.com/oauth2/authorize');
  u.searchParams.set('client_id', env.DISCORD_CLIENT_ID!);
  u.searchParams.set('redirect_uri', opts.redirectUri);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'identify email');
  u.searchParams.set('code_challenge', opts.codeChallenge);
  u.searchParams.set('code_challenge_method', 'S256');
  u.searchParams.set('state', opts.state);
  return u.toString();
}

export async function exchangeDiscordOAuthCode(
  env: AppEnv,
  opts: { code: string; redirectUri: string; codeVerifier?: string | null },
): Promise<DiscordProfile> {
  const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID!,
      client_secret: env.DISCORD_CLIENT_SECRET!,
      grant_type: 'authorization_code',
      code: opts.code,
      redirect_uri: opts.redirectUri,
      ...(opts.codeVerifier ? { code_verifier: opts.codeVerifier } : {}),
    }),
  });
  if (!tokenRes.ok) {
    throw new Error('Failed to exchange Discord OAuth token');
  }
  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    throw new Error('Discord access token missing');
  }

  const userRes = await fetch('https://discord.com/api/v10/users/@me', {
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      Accept: 'application/json',
    },
  });
  if (!userRes.ok) {
    throw new Error('Failed to fetch Discord user profile');
  }
  const u = (await userRes.json()) as {
    id?: string;
    username?: string;
    global_name?: string | null;
    avatar?: string | null;
    verified?: boolean;
  };
  if (!u.id) {
    throw new Error('Discord user profile missing id');
  }

  const username = normalizeHandle(u.username || '') || `discord_${u.id}`;
  const displayName = (u.global_name || u.username || username).slice(0, 48);
  const avatarUrl = u.avatar
    ? `https://cdn.discordapp.com/avatars/${encodeURIComponent(u.id)}/${encodeURIComponent(u.avatar)}.png?size=128`
    : '';

  return {
    discordId: u.id,
    username,
    displayName,
    avatarUrl,
    verified: u.verified === true,
  };
}
