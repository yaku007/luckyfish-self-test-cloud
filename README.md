# Luckyfish Safe Self-Test Cloud API

This is a separate, safe test backend. It runs only two fixed public SHA-256
known-answer tests. It does **not** generate/search Bitcoin private keys, read
wallet databases, or compare against funded wallet addresses.

## Deploy free on Render

1. Create a new, separate GitHub repository (do not add these files to Luckyfish).
2. Upload `main.py`, `requirements.txt`, and `render.yaml`.
3. Sign in to Render and choose **New → Blueprint**, then connect that separate repo.
4. Deploy the `luckyfish-safe-self-test` service.
5. Copy its `https://....onrender.com` URL.
6. Open the Render service URL plus `/health`; it should return JSON with `"ok": true`.

Render's free web services sleep after 15 minutes without inbound traffic and
may restart. The first request after sleep can take about a minute. Free hosting
does not provide guaranteed 24/7 uptime or durable local process state.

## API

- `GET /health`
- `GET /api/test/status`
- `POST /api/test/start`
- `POST /api/test/stop`
- `GET /api/test/stream` (Server-Sent Events)

## Connect the Luckyfish page

Set the Vite build environment variable `VITE_SELF_TEST_API_URL` to the deployed
service URL (without a trailing slash), then rebuild/redeploy the frontend.
The page should use this API only for the safe test-vector mode.

For browser CORS, set `ALLOWED_ORIGINS` on Render to the exact deployed Luckyfish
site origin, for example `https://your-site.vercel.app`. Do not include a path.
