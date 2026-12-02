# Luckyfish Safe Self-Test — Cloudflare Worker

This repository deploys a Cloudflare Worker with a Durable Object to run safe,
fixed SHA-256 known-answer tests. It does **not** generate/search Bitcoin private
keys, access wallet databases, or compare against funded wallet addresses.

## Deploy

1. In Cloudflare, open **Workers & Pages** and create a Worker connected to this GitHub repository.
2. Set the build/deploy configuration to use the repository root and Wrangler configuration file `wrangler.toml`.
3. Deploy. Wrangler provisions the Durable Object binding and SQLite migration declared in `wrangler.toml`.
4. Open `https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev/health`. It should return JSON with `"ok": true`.

## API

- `GET /health`
- `GET /api/test/status`
- `POST /api/test/start`
- `POST /api/test/stop`
- `GET /api/test/stream` (returns the latest event batch as Server-Sent Events)

The Durable Object persists test status and recent logs and schedules the next
test with alarms. Free plan limits apply; this is not a 24/7 uptime guarantee.

## Connect the Luckyfish frontend

Set the Vercel project environment variable `VITE_SELF_TEST_API_URL` to the
Worker URL (without a trailing slash), then redeploy the frontend.

For production, replace the wildcard CORS origin in `worker.js` with the exact
origin of the deployed Luckyfish website.
