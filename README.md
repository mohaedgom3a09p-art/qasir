# qasir

A self-hosted URL shortener that counts clicks honestly.

Paste a long link, get a short one, and see who followed it: how many clicks, which day, which referrer, which device, which browser. No Google Analytics, no third-party script, no data leaving the server.

![Dashboard](screenshots/dashboard.png)

## Why this exists

I used to make a whole new GitHub repository every time I wanted to send someone a single page. Five of them are still sitting on my account, all the same file with a different name. That is a stupid way to share a link, and every link shortener I tried wanted an account, an API key, or an analytics pixel I did not control.

So this one runs on one file and one SQLite database. Clone it, run it, and you own the numbers.

## What it does

- Shortens any http or https link to a 7 character slug, or to a slug you pick yourself
- Redirects with a real 302 and records the click before the visitor lands
- Counts clicks per day, and breaks them down by referrer, device and browser
- Lets you pause a link without deleting it, or give it an expiry date
- Ships a JSON API so it can be scripted, plus a dashboard that uses that same API
- Survives a restart, because everything lives in SQLite

![Link statistics](screenshots/stats.png)

## Quick start

```bash
git clone https://github.com/mohaedgom3a09p-art/qasir.git
cd qasir
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python run.py
```

Open http://localhost:5000.

Want the dashboard to look like the screenshots above? Load the demo data first:

```bash
QASIR_DATABASE=qasir-demo.db python scripts/seed_demo.py
QASIR_DATABASE=qasir-demo.db python run.py
```

## Configuration

Every setting has a working default, so nothing here is required.

| Variable | Default | What it does |
| --- | --- | --- |
| `QASIR_DATABASE` | `qasir.db` | Path to the SQLite file |
| `QASIR_BASE_URL` | `http://localhost:5000` | The public origin used to build short links |
| `QASIR_SLUG_LENGTH` | `7` | Characters in a generated slug |
| `QASIR_CREATE_LIMIT` | `60` | Links one IP may create per window, `0` turns the guard off |
| `QASIR_CREATE_WINDOW` | `3600` | Length of that window in seconds |
| `QASIR_SECRET_KEY` | `qasir-development-key` | Flask secret, set it in production |
| `PORT` | `5000` | Port `run.py` binds to |

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/links` | Create a link |
| `GET` | `/api/links` | List links, newest first, `?limit=` and `?offset=` |
| `GET` | `/api/links/<slug>` | Read one link |
| `GET` | `/api/links/<slug>/stats` | Clicks, daily series, referrers, devices, browsers |
| `POST` | `/api/links/<slug>/toggle` | Pause or resume a link |
| `DELETE` | `/api/links/<slug>` | Delete a link and its clicks |
| `GET` | `/<slug>` | The redirect itself |
| `GET` | `/health` | Liveness check with a link count |

Create a link:

```bash
curl -X POST http://localhost:5000/api/links \
  -H 'Content-Type: application/json' \
  -d '{"target": "https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API", "slug": "fetch-guide"}'
```

```json
{
  "link": {
    "slug": "fetch-guide",
    "short_url": "http://localhost:5000/fetch-guide",
    "target": "https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API",
    "title": "developer.mozilla.org",
    "created_at": "2026-12-27T14:03:11+00:00",
    "expires_at": null,
    "active": true,
    "clicks": 0
  }
}
```

Optional fields on create are `slug`, `title` and `expires_in_days` (1 to 3650). Errors come back as `{"error": "...", "field": "..."}` with a 400, 409 or 429.

## How it works

```
POST /api/links
  validate the URL  ->  pick a slug  ->  INSERT, retry on collision  ->  return the short link

GET /<slug>
  look up the row  ->  is it active, is it expired  ->  write a click row  ->  302 to the target
```

Three things carry the design:

**Slug generation.** Generated slugs come from `secrets.choice` over the 62 character alphabet, seven characters, which is about 3.5 trillion combinations. A collision still gets handled: the insert runs inside a `UNIQUE` constraint and retries with a fresh slug, so a race between two requests can never produce a duplicate. Custom slugs skip the retry and return a 409 instead, because the person asked for that exact string.

**Analytics without a tracker.** The click is recorded server-side, on the redirect, from the request the browser already sends: `Referer` and `User-Agent`. Nothing is stored about the visitor beyond a hostname, a device class and a browser family. No cookie, no IP, no fingerprint. `Direct` means the referrer was empty or was qasir itself.

**SQLite, deliberately.** WAL mode, one connection per request, a foreign key from clicks to links with `ON DELETE CASCADE`. It handles a personal or small-team deployment without a database server, and the whole schema is two tables, so it is easy to read and easy to move later.

## Tests

```bash
python -m pytest
```

66 tests, no external services, no fixtures hitting the network. They cover base62 round trips, URL validation (including `javascript:` and self-referencing links), slug normalisation and reserved words, the create/list/delete/toggle API, redirect behaviour for paused and expired links, user-agent parsing, referrer attribution, daily series with empty days filled in, the rate limiter, and the 429 path end to end.

## Docker

```bash
docker build -t qasir .
docker run -p 8000:8000 -v "$PWD/data:/data" -e QASIR_DATABASE=/data/qasir.db -e QASIR_BASE_URL=https://sho.rt qasir
```

The image runs gunicorn with two workers as a non-root user and keeps the database in a volume.

## Known limits

- The rate limiter lives in process memory, so with several workers each one counts separately. A shared store (Redis, or a table) is the fix when that matters.
- Referrer data is only as good as the `Referer` header, and many sites strip it.
- There is no user account system. One deployment, one owner, protected at the network or reverse proxy level.
- Geo lookups are not done on purpose. Doing them means shipping the visitor IP to somebody else's API, which is the thing this project exists to avoid.

## License

MIT. See [LICENSE](LICENSE).
