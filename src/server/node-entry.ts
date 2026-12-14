import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createApp } from './app.js';
import { NodeSqliteAdapter } from './db-node.js';
import type { AppEnv } from './env.js';

function loadDotEnvIfPresent(): void {
  const envPath = resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function readSecretOrEnv(key: string): string | undefined {
  const filePath = process.env[`${key}_FILE`];
  if (filePath && existsSync(filePath)) {
    return readFileSync(filePath, 'utf8').trim();
  }
  return process.env[key];
}

loadDotEnvIfPresent();

const dbPath = resolve(process.cwd(), process.env.CHATMAP_DB_PATH || './data/chatmap.db');
mkdirSync(dirname(dbPath), { recursive: true });
const db = NodeSqliteAdapter.openWithDefaultMigration(dbPath);

const runtimeEnv: AppEnv = {
  APP_BASE_URL: process.env.APP_BASE_URL,
  DEV_AUTH: process.env.DEV_AUTH,
  SESSION_SECRET: readSecretOrEnv('SESSION_SECRET'),
  TWITCH_CLIENT_ID: readSecretOrEnv('TWITCH_CLIENT_ID'),
  TWITCH_CLIENT_SECRET: readSecretOrEnv('TWITCH_CLIENT_SECRET'),
  YOUTUBE_CLIENT_ID: readSecretOrEnv('YOUTUBE_CLIENT_ID'),
  YOUTUBE_CLIENT_SECRET: readSecretOrEnv('YOUTUBE_CLIENT_SECRET'),
  TIKTOK_CLIENT_KEY: readSecretOrEnv('TIKTOK_CLIENT_KEY'),
  TIKTOK_CLIENT_SECRET: readSecretOrEnv('TIKTOK_CLIENT_SECRET'),
  KICK_CLIENT_ID: readSecretOrEnv('KICK_CLIENT_ID'),
  KICK_CLIENT_SECRET: readSecretOrEnv('KICK_CLIENT_SECRET'),
  CF_ZONE_ID: readSecretOrEnv('CF_ZONE_ID'),
  CF_API_TOKEN: readSecretOrEnv('CF_API_TOKEN'),
  CF_FALLBACK_ORIGIN: process.env.CF_FALLBACK_ORIGIN,
  CNAME_TARGET: process.env.CNAME_TARGET,
  TRUST_PROXY: process.env.TRUST_PROXY,
};

const app = createApp(
  () => db,
  () => runtimeEnv,
);

const clientDist = resolve(process.cwd(), 'dist', 'client');
if (existsSync(clientDist)) {
  app.use('/*', serveStatic({ root: './dist/client' }));
  app.get('*', (c) => {
    const indexPath = resolve(clientDist, 'index.html');
    if (!existsSync(indexPath)) {
      return c.text('Frontend assets missing', 404);
    }
    return c.html(readFileSync(indexPath, 'utf8'));
  });
}

const port = Number(process.env.PORT || 8787);
const hostname = process.env.HOST || '127.0.0.1';

serve(
  {
    fetch: app.fetch,
    port,
    hostname,
  },
  (info) => {
    console.log(
      `[chatmap] listening on http://${hostname}:${info.port} (db: ${dbPath}, devAuth: ${runtimeEnv.DEV_AUTH === 'true'})`,
    );
  },
);
