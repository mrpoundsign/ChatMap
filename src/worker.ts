import { createApp } from './server/app.js';
import { D1Adapter } from './server/db.js';
import type { AppEnv } from './server/env.js';

interface WorkerBindings extends AppEnv {
  DB: D1Database;
  ASSETS: Fetcher;
}

const api = createApp(
  (c) => new D1Adapter((c.env as WorkerBindings).DB),
  (c) => c.env as WorkerBindings,
);

export default {
  async fetch(
    request: Request,
    env: WorkerBindings,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return api.fetch(request, env, ctx);
    }
    const assetRes = await env.ASSETS.fetch(request);
    if (assetRes.status !== 404) {
      return assetRes;
    }
    // SPA fallback for client routes (/m/:slug, /overlay, /admin)
    return env.ASSETS.fetch(new Request(new URL('/index.html', url.origin), request));
  },
};
