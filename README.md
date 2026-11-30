# SnipLink — Scalable URL Shortener with Analytics

A standalone full-stack URL-shortening project built for the SnipLink resume entry. **SeatSync is not included or modified.**

SnipLink lets a signed-in user create short URLs with generated Base62 codes or custom aliases, set optional expiry, and inspect click analytics in a responsive dashboard. It uses Redis for redirect caching, shared sliding-window rate limiting and an event stream; MongoDB stores accounts, links and click events.


## Application Screenshots

### Dashboard
![SnipLink Dashboard](docs/sniplink-demo/dashboard.png)

### Link Management
![SnipLink Link Management](docs/sniplink-demo/links.png)

### Click Analytics
![SnipLink Analytics](docs/sniplink-demo/analytics.png)

## Feature set

- **Base62 short codes:** generated from cryptographically random bytes.
- **Collision handling:** unique MongoDB index plus duplicate-key retry for generated IDs; HTTP 409 for an occupied custom alias.
- **Custom aliases:** 3–32 characters (`a-z`, `A-Z`, `0-9`, `_`, `-`).
- **Link expiry:** the redirect endpoint enforces expiry; MongoDB TTL index later cleans up expired URL documents.
- **Cache-aside redirects:** Redis first, MongoDB on cache miss; cache TTL never exceeds the link's remaining lifetime.
- **Rate limiting:** atomic Redis Lua sliding window policies for API IP, authentication IP, create IP, create user and redirect IP.
- **Click analytics:** Redis Stream with approximate trimming (100,000 entries by default; configurable) + background consumer; click timestamp, referrer host, device, browser, OS and salted IP hash.
- **Analytics dashboard:** daily click trend, referrers, device mix and browser mix; 7/30/90-day filters.
- **Authentication:** email/password registration and login with bcrypt password hashing and JWT sessions.
- **Deployment:** Docker Compose for MongoDB, Redis, API, analytics worker and Nginx-served React app.
- **Load test:** k6 scripts for redirect throughput and authenticated link creation.

## Stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | React 19.3, TypeScript, Vite 8 | Responsive dashboard and link management |
| API | Node.js 26 LTS, Express 5 | Auth, URL creation, redirects and analytics API |
| Primary data | MongoDB 8, Mongoose 9 | Users, URL metadata and click events |
| Cache / queue | Redis 7.4, Redis Streams | Cache-aside, atomic rate limiting, click event queue |
| Analytics | MongoDB aggregation | Trends, referrers, devices and browsers |
| Infra | Docker, Docker Compose, Nginx | Local multi-service deployment and reverse proxy |
| Performance | k6 | Arrival-rate load tests and percentile thresholds |

## Run with Docker Compose (recommended)

Prerequisites: Docker Desktop or Docker Engine with the Compose plugin.

1. Copy the sample environment file:

   ```bash
   cp .env.example .env
   ```

   Windows PowerShell equivalent: `Copy-Item .env.example .env`.

2. Change `JWT_SECRET` and `IP_HASH_SALT` in `.env` to long random values. Keep `PUBLIC_BASE_URL=http://localhost:8080` for local use.

3. Build and start the complete stack:

   ```bash
   docker compose up --build -d
   ```

4. Check service status and API health:

   ```bash
   docker compose ps
   curl http://localhost:8080/api/health
   ```

5. Open **http://localhost:8080**, create an account, shorten a link, copy it and open the short URL. The dashboard shows click analytics after the worker has consumed the queued event.

Stop the stack:

```bash
docker compose down
```

Remove local MongoDB and Redis volumes too (destructive):

```bash
docker compose down -v
```

## Run in development mode

Prerequisites: Node.js 26 LTS and local MongoDB/Redis instances.

Terminal 1 — API:

```bash
cd server
cp ../.env.example ../.env
# Edit ../.env: set NODE_ENV=development, use mongodb://127.0.0.1:27017/sniplink
# and redis://127.0.0.1:6379, and set FRONTEND_ORIGIN to http://localhost:5173
npm install
npm run dev
```

Terminal 2 — analytics worker:

```bash
cd server
npm run start:worker
```

Terminal 3 — frontend:

```bash
cd client
npm install
npm run dev
```

Open **http://localhost:5173**. Vite proxies `/api` and `/r` requests to the API at `localhost:4000`.

## Main API routes

All `/api/urls` routes require `Authorization: Bearer <JWT>`.

| Method | Route | Description |
|---|---|---|
| `GET` | `/api/health` | API, MongoDB and Redis health |
| `POST` | `/api/auth/register` | Create account |
| `POST` | `/api/auth/login` | Sign in |
| `GET` | `/api/auth/me` | Current user |
| `GET` | `/api/urls` | List the user's links (`?search=` supported) |
| `POST` | `/api/urls` | Create a short link |
| `GET` | `/api/urls/overview/summary` | Workspace stats and seven-day trend |
| `GET` | `/api/urls/:id/analytics?range=7d` | Per-link analytics (`7d`, `30d`, `90d`) |
| `DELETE` | `/api/urls/:id` | Delete a link and invalidate its cache |
| `GET` | `/r/:code` | HTTP 302 redirect |

Example create request:

```bash
curl -X POST http://localhost:8080/api/urls \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer YOUR_TOKEN' \
  -d '{"url":"https://example.com/articles/scalable-systems","customAlias":"systems-notes","expiresInDays":30}'
```

Omit `customAlias` for a generated Base62 code. Set `expiresInDays` to `null` or omit it for a link that does not expire.

## Tests

Unit tests cover Base62 encoding/generation, URL normalization, alias rules, user-agent/referrer parsing and date-series filling.

```bash
cd server
npm install
npm test
```

## Load testing with k6

Run these only against your own test deployment. Do not generate high traffic against services you do not own.

### Redirect throughput

1. Create a link in the dashboard and note its short code.
2. Start at a conservative rate, then raise it gradually:

   ```bash
   k6 run -e BASE_URL=http://localhost:8080 -e SHORT_CODE=YOUR_CODE -e TARGET_RPS=25 -e DURATION=1m load-test/redirect-load.js
   ```

3. Increase `TARGET_RPS` only while the service remains healthy. Repeat after cache warm-up and with a new/uncached code if you want to compare cache hit and miss behaviour.

### Link creation

Use a valid JWT from the login response:

```bash
k6 run -e BASE_URL=http://localhost:8080 -e TOKEN=YOUR_JWT -e RATE=1 -e TIME_UNIT=5s -e DURATION=1m load-test/create-load.js
```

The scripts include thresholds as initial targets (redirect p95 under 300 ms, p99 under 700 ms). They are **not claimed results**. The default redirect test is 10 requests/second for one minute (below the default 900/minute per-IP cap); the create test defaults to one request per five seconds so it stays within the default limits. For a faster create benchmark, raise `API_RATE_LIMIT_PER_MINUTE`, `CREATE_IP_RATE_LIMIT_PER_MINUTE`, and `CREATE_USER_RATE_LIMIT_PER_MINUTE` in `.env`, then restart the API. For a controlled high-rate redirect benchmark at 100 requests/second, temporarily set `REDIRECT_RATE_LIMIT_PER_MINUTE=8000` in `.env`, restart the API, and use `TARGET_RPS=100`. Restore the normal limit after the test. Do not expose the relaxed setting on a public deployment.

### Benchmark record (fill after running)

| Metric | Result | Test conditions |
|---|---:|---|
| Redirect throughput | Not measured yet | Target RPS, duration, host/region |
| Redirect p50 / p95 / p99 | Not measured yet | Warm cache / cold cache |
| Create p95 | Not measured yet | Authenticated API test |
| HTTP error rate | Not measured yet | k6 summary |
| Redis cache hit ratio | Not instrumented yet | Add metrics before claiming |

Do not replace `[X]` or `[Y]` on the resume with numbers until you have run and saved repeatable benchmarks.

## Project structure

```text
sniplink/
├── client/                 # React + TypeScript dashboard
│   ├── src/components/     # Authentication and chart components
│   └── nginx.conf          # Production reverse proxy
├── server/
│   ├── src/config/         # MongoDB, Redis and environment config
│   ├── src/middleware/     # Auth, rate limiting and errors
│   ├── src/models/         # User, URL and click schemas/indexes
│   ├── src/routes/         # Auth, URL management and redirect routes
│   ├── src/services/       # Redis URL cache
│   ├── src/workers/        # Redis Stream analytics consumer
│   ├── src/utils/          # Base62, validation and analytics helpers
│   └── test/               # Node test runner unit tests
├── load-test/              # k6 load scripts
├── docs/                   # Architecture and interview notes
├── docker-compose.yml
└── .env.example
```

## Design details and limitations

- Redirect analytics are **eventually consistent**. A click can appear a short time after the redirect.
- If Redis cannot accept a click event, the redirect is still served and the event-loss condition is logged. This is an explicit availability vs analytics completeness trade-off.
- Rate limiting currently fails open when Redis is unavailable. A stricter production environment may fail closed on authentication and link-creation routes.
- User-agent classification is intentionally lightweight and heuristic. Device/browser values are approximate.
- IP data is stored as a salted hash, not as a raw IP address.
- This repository is a strong interview/demo baseline, not a security-audited production SaaS. Before public launch, add account recovery/email verification, secret rotation, abuse reporting, malicious-link checks, observability, Redis Stream retention policy, worker lag alerts, backups, automated integration tests and managed database/cache authentication.

## Useful documentation

- Express 5 error handling: https://expressjs.com/en/5x/guide/error-handling/
- MongoDB TTL indexes: https://www.mongodb.com/docs/manual/core/index-ttl/
- Redis Streams: https://redis.io/docs/latest/develop/data-types/streams/
- Redis Node.js client: https://redis.io/docs/latest/develop/clients/nodejs/
- Vite guide: https://vite.dev/guide/
- k6 thresholds: https://grafana.com/docs/k6/latest/using-k6/thresholds/
- Docker Compose: https://docs.docker.com/compose/
