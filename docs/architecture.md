# SnipLink architecture

## Request and data flow

```mermaid
flowchart LR
  Browser[React + TypeScript dashboard] -->|HTTPS / JSON| Proxy[Nginx reverse proxy]
  Proxy -->|/api/*| API[Express 5 API]
  Proxy -->|/r/:code| Redirect[Redirect handler]
  API --> Mongo[(MongoDB)]
  API --> Redis[(Redis)]
  Redirect --> Cache[Redis URL cache]
  Cache -->|miss| Mongo
  Redirect -->|click event| Stream[Redis Stream]
  Stream --> Worker[Analytics consumer]
  Worker --> Clicks[(MongoDB Click collection)]
  Worker --> Links[(MongoDB URL counters)]
```

## Main flows

### Short-link creation

1. The API validates and normalizes an HTTP(S) destination.
2. A custom alias is validated, or a cryptographically random 6-byte integer is encoded in Base62.
3. MongoDB's unique index is the final collision guard. Generated codes retry after duplicate-key errors; a conflicting user alias returns HTTP 409.
4. The URL record is saved and placed in Redis with a bounded TTL. The cache TTL is capped by the link's remaining lifetime.

### Redirect

1. The handler looks up `sniplink:url:v1:<code>` in Redis.
2. On cache miss it reads the URL record from MongoDB and warms Redis.
3. It checks `expiresAt` in application code before redirecting. The MongoDB TTL index is cleanup, not the access-control mechanism: TTL deletion is asynchronous.
4. It appends a click event to a Redis Stream and sends HTTP 302. If analytics queuing fails, the redirect still succeeds; the failure is logged.

### Analytics

1. The redirect handler stores an event in a Redis Stream, approximately capped at 100,000 events by default, including URL and owner IDs, timestamp, referrer host, device/browser/OS classification and a salted IP hash.
2. The worker consumes a consumer group in batches.
3. Click events are upserted by the stream event ID, making retries idempotent. The worker reconciles each touched URL's denormalized counter from persisted click events; a monotonic `$max` update prevents a slower concurrent worker from overwriting a newer count and repairs crashes between event persistence and counter reconciliation.
4. Analytics endpoints use MongoDB aggregation pipelines for daily counts, referrers, devices and browsers.

## Rate limiting

A Redis sorted-set sliding window is executed atomically through Lua. It removes expired timestamps, checks the active count, adds the current request and refreshes the key TTL. Because the state is in Redis, limits are shared between API replicas. The project has general IP, authentication IP, create IP, create-user and redirect IP policies.

The middleware is availability-first: it logs and allows traffic if Redis is unavailable. For a security-sensitive production deployment, consider failing closed for account creation and link-management routes, while keeping redirect behaviour configurable.

## Indexes

- `users.email`: unique.
- `urls.shortCode`: unique.
- `urls.owner + createdAt`: dashboard listing.
- `urls.expiresAt`: TTL cleanup (`expireAfterSeconds: 0`).
- `clicks.eventId`: unique idempotency key.
- `clicks.urlId + clickedAt`: per-link analytics.
- `clicks.ownerId + clickedAt`: workspace analytics.

## Scaling path

- Run multiple stateless API replicas behind a load balancer; JWT validation and Redis rate limits are shared.
- Run multiple analytics workers in the same Redis consumer group. Add pending-message claiming and tune batch size/consumer concurrency based on lag.
- Add Redis Cluster or a managed Redis tier when cache and stream volume require it; tune the stream cap and alert on consumer lag to avoid trimming events before processing.
- Use MongoDB replica sets/Atlas, monitor index selectivity and query plans, and archive or downsample old click events as volume grows.
- Introduce a CDN/edge redirect layer only after measuring cache hit ratio, region latency and consistency requirements.

## Important trade-offs

- HTTP 302 is used rather than a permanent 301 so links remain editable/trackable by clients and browsers do not permanently cache the destination.
- Clicks are queued before the redirect response; analytics are eventually consistent by design.
- IP addresses are not stored in raw form. A salted SHA-256 hash is stored for coarse uniqueness/debugging, not identity.
- The UI uses a relative API path and Nginx reverse proxy so the same build works in Compose and on a single domain.


# SnipLink System Architecture

## High-Level Architecture

```mermaid
flowchart TD
    U["User / Browser"]

    subgraph Frontend["Frontend Layer"]
        N["Nginx Reverse Proxy"]
        R["React 19 + TypeScript Dashboard"]
    end

    subgraph Backend["Backend Layer"]
        API["Node.js + Express 5 API"]
    end

    subgraph Data["Data and Caching Layer"]
        REDIS[("Redis 7.4")]
        MONGO[("MongoDB 8")]
    end

    subgraph Analytics["Asynchronous Analytics Layer"]
        STREAM["Redis Stream"]
        WORKER["Analytics Background Worker"]
    end

    U -->|"Load application"| N
    N -->|"Serve static assets"| R
    U -->|"/api and /r requests"| N
    N -->|"Reverse proxy"| API

    API <-->|"Cache lookup / rate limiting"| REDIS
    API <-->|"URL and user data"| MONGO

    API -->|"Publish click event"| STREAM
    STREAM -->|"Consume events"| WORKER
    WORKER -->|"Persist click records"| MONGO
```

## Request and Redirect Flow

1. The user enters a long URL through the React dashboard.
2. Nginx forwards API requests to the Express backend.
3. Express validates the URL and generates a Base62 short code.
4. MongoDB stores the original URL and its short code.
5. Redis is used for caching and rate limiting.
6. When a visitor opens a short link, the backend checks Redis first.
7. On a cache miss, the backend retrieves the URL from MongoDB.
8. The backend responds with an HTTP 302 redirect.
9. A click event is published to Redis Streams.
10. The analytics worker consumes the event and stores click information in MongoDB.

## Key Architectural Decisions

- **Redis:** Reduces repeated database lookups and provides shared rate limiting.
- **MongoDB:** Stores persistent user, URL and click-event data.
- **Redis Streams:** Decouples click-event processing from the redirect response.
- **Background Worker:** Processes analytics asynchronously.
- **Nginx:** Serves the frontend and reverse-proxies API and redirect requests.
- **Docker Compose:** Runs the application as separate services.
