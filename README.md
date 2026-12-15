# ChatMap

Open-source, multi-streamer interactive viewer map & live check-in system for **Twitch, Kick, YouTube, and TikTok** communities.

Viewers register once on your site with **per-viewer privacy tiers** (**Anonymous** default, **Private** for chat bot recognition without public display, or **Public**), optional multi-platform handles, and configurable location precision (default **Country + State/Region**). During live broadcasts, registered viewers check in with `!checkin` via **TownCrier** / **Streamer.bot** / **TikFinity** (or a 1-tap **"I'm watching today!"** button on the site for anonymous viewers) to populate both **All-Time Community** and **Today's Stream** maps in Horizontal (`16:9`) or Vertical (`9:16`) OBS overlays.

- **Docs & Setup Guide:** [github.com/mrpoundsign/ChatMap#readme](https://github.com/mrpoundsign/ChatMap#readme)
- **Bug Reports & Feature Requests:** [github.com/mrpoundsign/ChatMap/issues](https://github.com/mrpoundsign/ChatMap/issues)
- **Terms of Service & Privacy Notice:** [TERMS.md](TERMS.md) (also available in-app at `/terms`)

---

## Features

- **Per-Viewer Privacy Tiers & Self-Service:** Viewers choose **Anonymous** (default, region-only), **Private** (streamer/mods + `!checkin` bot only), or **Public** recognition, and can link Twitch, Kick, YouTube, and TikTok handles to one registration so they are never double-counted. Returning browsers get an automatic token (`localStorage`) to edit location/handles/privacy or delete their registration anytime.
- **All-Time Community vs. Today's Stream Modes:** View and stream both the cumulative community map and active broadcast check-ins (`?mode=all` or `?mode=live`), backed by **Stream Analytics** (returning viewers, monthly growth, platform & visibility breakdowns, most diverse broadcast).
- **TownCrier / Streamer.bot / TikFinity Bot API:** Per-streamer Bot API keys power `POST /api/bot/checkin` (`!checkin` + opt-in auto-chat check-in without ever revealing location in chat), `POST /api/bot/session/start` & `/end`, and `GET /api/bot/stats`.
- **Horizontal & Vertical Flat SVG Overlays + Delayed Milestones:** Zero WebGL/GPU overhead in OBS with `16:9` horizontal and `9:16` vertical (`?layout=vertical`) layouts, transparent ocean support, and privacy-delayed (`30s` default) **New Country / State Unlocked** celebration popups.
- **Configurable Precision Cap:** Streamers can cap viewer location detail (default **Country + State/Region**, or allow County / City) and optionally enable the **Physical Wall-Map Pin Checklist** (Country → State → City + CSV export).
- **Multi-Platform OAuth & User Account Page:** Streamers and moderators sign in via OAuth (**Twitch**, **YouTube (Google)**, **TikTok**, or **Kick** with OAuth 2.1 + PKCE) and manage their display name, connected streaming accounts, and maps from `/account`.
- **Custom Domains & Dual Deployment:** Streamer domains (`/`, `/join`, `/overlay`) via Cloudflare for SaaS or reverse proxy (with `/admin` and `/account` redirecting cleanly to the primary domain for OAuth), running on **Cloudflare Workers + D1** OR **Node.js 22+ / Docker / Podman**.

---

## Quick Start (Local Development — Zero External Accounts Needed)

Requires **Node.js 22+** (uses built-in `node:sqlite`).

**Windows PowerShell (one-liner with `DEV_AUTH=true`):**
```powershell
.\run-dev.ps1            # Auto-installs, auto-seeds if needed, and starts dev servers
.\run-dev.ps1 -Seed -Open # Re-seed sample data and open browser automatically
```

**macOS / Linux / Git Bash:**
```sh
npm install
cp .env.example .env      # Ensure DEV_AUTH=true for local quick-login
npm run seed              # Optional: seeds sample streamers, viewers, and pins
npm run dev               # Starts API (8787) + Vite UI (5173)
```

Open:
- **Home & Dev Sign-In:** `http://localhost:5173/`
- **Seeded Public Map:** `http://localhost:5173/m/cozy_stream`
- **Seeded Custom Domain Test:** `http://cozy.localhost:5173/` (works automatically in Chrome/Edge/Firefox!)
- **OBS Browser Source Overlay:** `http://localhost:5173/m/cozy_stream/overlay`
- **Dashboard (sign in as `cozy_stream` or `cozy_mod`):** `http://localhost:5173/m/cozy_stream/admin`

Run automated checks:
```sh
npm run typecheck
npm test
npm run build
```

---

## Option A: Deploy to Cloudflare Workers + D1 + Custom Domains ($0/mo Free Tier)

1. Create a D1 database and update `database_id` in [`wrangler.jsonc`](wrangler.jsonc):
   ```sh
   npx wrangler d1 create chatmap
   npx wrangler d1 migrations apply chatmap --remote
   ```
2. Configure whichever OAuth login providers you want to enable:
   - **Twitch:** `https://dev.twitch.tv/console/apps` → redirect URI `https://<your-domain>/api/auth/twitch/callback`
   - **YouTube (Google):** Google Cloud Console OAuth 2.0 Client → redirect URI `https://<your-domain>/api/auth/youtube/callback`
   - **TikTok:** TikTok Developer Portal (Login Kit) → redirect URI `https://<your-domain>/api/auth/tiktok/callback`
   - **Kick:** Kick Developer App (`user:read` scope, OAuth 2.1 + PKCE) → redirect URI `https://<your-domain>/api/auth/kick/callback`
3. Add Worker secrets for `SESSION_SECRET` and your enabled OAuth providers:
   ```sh
   npx wrangler secret put SESSION_SECRET
   npx wrangler secret put TWITCH_CLIENT_ID
   npx wrangler secret put TWITCH_CLIENT_SECRET
   # Optional:
   npx wrangler secret put YOUTUBE_CLIENT_ID
   npx wrangler secret put YOUTUBE_CLIENT_SECRET
   npx wrangler secret put TIKTOK_CLIENT_KEY
   npx wrangler secret put TIKTOK_CLIENT_SECRET
   npx wrangler secret put KICK_CLIENT_ID
   npx wrangler secret put KICK_CLIENT_SECRET
   ```
4. *(Optional)* Enable **Cloudflare for SaaS (Custom Hostnames)** (100 free custom domains) in your Cloudflare zone:
   - Create a proxied `AAAA` DNS record `fallback` pointing to `100::` and set it as your **Fallback Origin** under **SSL/TLS → Custom Hostnames**.
   - Create a proxied `CNAME` record `maps` pointing to `fallback.<your-domain>` as the `CNAME_TARGET` for streamers.
   - Add `CF_ZONE_ID` and `CF_API_TOKEN` (Zone SSL & Certificates: Edit) via `npx wrangler secret put`.
5. Build & deploy:
   ```sh
   npm run build:client
   npx wrangler deploy
   ```

---

## Option B: Self-Host with Docker / Podman

```sh
cp .env.example .env
# Edit .env: set DEV_AUTH=false, SESSION_SECRET, TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET, APP_BASE_URL
docker compose up -d --build
```

Data persists in `./data/chatmap.db`.

---

## Option C: Deploy on GCP VM (`cy-borger-server` / Rootless Podman Quadlet)

Template files live in [`deploy/gcp-cyborger/`](deploy/gcp-cyborger/):
1. On the VM, create Podman secrets once:
   ```sh
   printf '%s' 'YOUR_TWITCH_CLIENT_ID' | podman secret create chatmap_twitch_client_id -
   printf '%s' 'YOUR_TWITCH_CLIENT_SECRET' | podman secret create chatmap_twitch_client_secret -
   openssl rand -hex 32 | tr -d '\n' | podman secret create chatmap_session_secret -
   ```
2. Point your reverse proxy (e.g. Caddy/Nginx) for `chatmap.mrpoundsign.com` (and any custom domains) to `127.0.0.1:8104`.
3. From Windows PowerShell, run:
   ```powershell
   .\deploy\gcp-cyborger\deploy.ps1
   ```
