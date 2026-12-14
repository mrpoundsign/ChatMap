# Contributing to ChatMap

Thanks for helping make ChatMap better for streamers and their communities!

## Local Development

1. Requires **Node.js 22+** (built-in `node:sqlite`) and **npm**.
2. Install dependencies:
   ```sh
   npm install
   ```
3. Copy `.env.example` to `.env` (keep `DEV_AUTH=true` for local testing without Twitch credentials).
4. Seed demo data and start the dev servers:
   ```sh
   npm run seed
   npm run dev
   ```

## Compatibility Rules

- **Dual Runtime (Cloudflare Workers + Node.js):** Code under `src/server/` (except `node-entry.ts` and `db-node.ts`) and `src/shared/` must use only Web Standard APIs (`fetch`, `crypto.subtle`, `URL`, `TextEncoder`) so it runs identically on Cloudflare Workers and Node.js.
- **Database Queries:** Always use parameterized queries via `SqlDb` (`src/server/db.ts`).

## Checks Before Submitting a PR

```sh
npm run typecheck
npm test
npm run build
```
