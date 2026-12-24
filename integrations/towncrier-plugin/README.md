# ChatMap TownCrier WASM Plugin

Zero-dependency **WASI WebAssembly plugin** (`towncrier-chatmap.wasm`) integrating [ChatMap](../../README.md) with [TownCrier](https://github.com/mrpoundsign/TownCrier).

## Features

- **Passive Multi-Platform Auto Check-In:** Automatically calls `POST /api/bot/checkin` (`source: "auto_chat"`) once per live stream session when opted-in viewers chat on **Twitch, YouTube, Kick, or TikTok Live**, using TownCrier KV storage for per-stream deduplication.
  - Outbound chat replies are **never** sent to **TikTok Live** (passive check-ins and milestones remain completely silent in TikTok chat).
- **Chat Commands (`!checkin`, `!map`):**
  - `!checkin` checks the chatter in for Today's Stream and replies (Twitch/YouTube/Kick) without revealing location.
  - `!map` fetches live stats and posts your Map / Join link in Twitch, YouTube, or Kick chat.
- **Auto-Start Stream Session:** Optionally opens a Today's Stream session on ChatMap (`POST /api/bot/session/start`) automatically when the first viewer checks in.
- **Privacy-Delayed Milestone Alerts:** Polls `GET /api/bot/milestones` on a configurable timer, deduplicates by ID across restarts, announces new countries/US states to selected chat platforms (excluding TikTok) and/or **TownCrier TTS**, and fires the `milestone_unlocked` custom trigger.
- **OS Keyring Secret Storage:** Your `Bot API Key` uses TownCrier's `PASSWORD` setting type so it is persisted in the host OS keyring instead of plaintext JSON.
- **Bot Engine Actions & Triggers:**
  - Actions: `start_session`, `end_session`, `checkin_user`, `post_map_link`, `poll_milestones`
  - Triggers: `viewer_checked_in`, `milestone_unlocked`

## Build

Requires **Go 1.27+**.

**Windows PowerShell:**
```powershell
cd integrations\towncrier-plugin
go mod tidy
.\build.ps1 all
```

**macOS / Linux / Git Bash:**
```sh
cd integrations/towncrier-plugin
go mod tidy
./build.sh all
```

Compiled output is written to [`../../build/bin/towncrier-chatmap.wasm`](../../build/bin/towncrier-chatmap.wasm).

## Installing into TownCrier

1. Copy `build/bin/towncrier-chatmap.wasm` into your TownCrier plugins WASM directory (`plugins/wasm/towncrier-chatmap.wasm`).
2. Restart or reload plugins in TownCrier (**Plugins** tab).
3. Open **ChatMap** settings in TownCrier:
   - **ChatMap Server URL:** e.g. `https://chatmap.mrpoundsign.com` or your local test URL (`http://127.0.0.1:8787`, `http://192.168.86.95:8787` — see `allowed_hosts` note below).
   - **Bot API Key:** Paste the key from your ChatMap Streamer Dashboard (**Bot & Overlay** section).
   - Click **Test Connection & Fetch Stats** to verify connectivity.

## Sandbox `allowed_hosts` Note

TownCrier enforces `permissions.allowed_hosts` on outbound WASM HTTP requests. Out of the box, the manifest permits:
- `127.0.0.1:*`, `localhost:*`
- `mrpoundsign.com`, `*.mrpoundsign.com`
- `*.workers.dev`, `*.pages.dev`
- `*.home.arpa`, `*.home.arpa:*`, `*.local`, `*.local:*`

If you self-host ChatMap on a different custom domain or raw LAN IP (such as `http://192.168.86.95:8787`), add that host/port pattern to `AllowedHosts` in [`internal/plugin/plugin.go`](internal/plugin/plugin.go) and rebuild the `.wasm` module.
