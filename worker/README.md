# qasir on Cloudflare Workers

The same product as the Flask app in the parent folder, rebuilt for a runtime with no server to keep alive. Links and click events live in Workers KV, and the click is written after the redirect is already on its way, so the visitor never waits for analytics.

```bash
npm install
npm test          # 33 tests, no network, no Cloudflare account needed
npx wrangler dev  # local
npx wrangler deploy
```

## Routes

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/links` | Create a link |
| `GET` | `/api/links` | List links, newest first |
| `GET` | `/api/links/<slug>` | Read one link |
| `GET` | `/api/links/<slug>/stats` | Click count for one link |
| `POST` | `/api/links/<slug>/toggle` | Pause or resume |
| `DELETE` | `/api/links/<slug>` | Delete the link and its clicks |
| `GET` | `/<slug>` | The redirect |
| `GET` | `/stats/<slug>` | Human readable stats page |
| `GET` | `/health` | Liveness check |

## Storage layout

| Key | Value |
| --- | --- |
| `link:<slug>` | The link, with a running click count and a per-day map for the sparkline |
| `click:<slug>:<timestamp>:<random>` | One click event: when, referrer, device, browser |

The per-day map inside the link is what lets the dashboard draw fourteen-day sparklines for sixty links without sixty list operations.

## What is different from the Flask build

- No SQLite. KV is eventually consistent, so a click can take up to about a minute to appear on another continent. The redirect is never delayed, because the write happens in `waitUntil` after the response.
- Counting is read-modify-write, so two clicks landing in the same instant can lose one increment. The event rows are not lost, so the true number is always recoverable from them.
- No application level rate limiting. Cloudflare's own protection sits in front of the Worker; the Flask build has a per-IP limiter because it has no such front door.
- Deletes also clear the click events, in a loop over the prefix.

## Tests

The whole Worker is testable without a Cloudflare account: `MemoryKV` in `src/store.js` implements the subset of the KV API the app uses, so the router is exercised as a plain function with a real `Request` and a real `Response`. The suite covers creation, validation, collisions, expiry, redirects, click recording, pausing, deletion, the dashboard, the stats page and the stylesheet.
