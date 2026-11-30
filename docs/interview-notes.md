# SnipLink — interview preparation notes

## 60-second project explanation

"SnipLink is a full-stack URL-shortening service. A user can create a short link with a generated Base62 code or a custom alias, set an expiry, and view click analytics. The redirect endpoint uses Redis cache-aside to avoid a MongoDB read on every repeat click. MongoDB unique indexes are the final collision guard, and Redis is also used for an atomic sliding-window rate limiter shared across API instances. Redirect requests publish click events to a Redis Stream; a background consumer persists them to MongoDB using the stream event ID as an idempotency key. The React dashboard reads aggregation-based analytics for traffic over time, referrers, devices and browsers. The whole stack runs through Docker Compose."

## Concepts you should be able to explain

### Base62 code generation

- Base62 uses `0-9`, `a-z`, and `A-Z` so the identifier is URL-safe and compact.
- The implementation encodes 6 cryptographically random bytes as a positive integer, then converts that integer to Base62.
- A collision is unlikely but never assumed impossible. A unique MongoDB index guarantees uniqueness under concurrent requests; generated IDs retry on duplicate-key errors.
- A custom alias skips random generation and returns 409 when already occupied.

### Cache-aside redirect

- Read Redis first; on miss, read MongoDB, then populate Redis.
- Cache TTL is bounded by both the configured cache lifetime and the URL's expiry time.
- Cache invalidation happens when a link is deleted.
- A cache hit should reduce database reads. Measure the effect rather than claiming a fixed latency improvement.
- Expiry is validated by the redirect handler because MongoDB TTL cleanup is asynchronous.

### Sliding-window rate limiter

- Redis stores request timestamps in a sorted set per identity.
- A Lua script atomically deletes timestamps outside the window, checks the count and adds a new request.
- Atomic execution prevents two API replicas from both accepting requests based on stale counts.
- `Retry-After` tells clients when to retry after HTTP 429.
- Be ready to discuss fixed-window vs sliding-window accuracy, memory cost and Redis failure policy.

### Analytics pipeline

- The redirect path records a compact event to Redis Streams and can return without synchronously writing analytics to MongoDB.
- A consumer group allows background processing and worker replicas.
- The stream message ID is used as a unique `eventId`; upsert makes event processing idempotent after retries.
- The worker reconciles denormalized URL counters from persisted click documents. A monotonic `$max` update protects against stale concurrent aggregates and a crash before counter reconciliation.
- Analytics are eventually consistent. Discuss event lag, pending-message recovery and retention/trim policy.
- Referrer and user-agent parsing are heuristic; the project does not claim precise geolocation or perfect bot detection.

### Expiry and TTL indexes

- The application checks `expiresAt <= now` before redirecting.
- MongoDB TTL indexes clean up expired documents later in the background; they are not a precise timer.
- The Redis cache entry expires no later than the link itself.

## Design questions to practise

1. What if 100 concurrent users request the same custom alias? Explain the unique index and duplicate-key handling.
2. What if Redis is unavailable? Explain the current fail-open rate limiter, redirect behaviour and production alternatives.
3. What if the analytics worker crashes after inserting a click but before acknowledging the stream message? Explain the event ID idempotency mechanism.
4. Why use a 302 instead of a 301 redirect?
5. Why use a Redis Stream rather than writing click analytics synchronously during every redirect?
6. How would you partition or archive 100 million click records?
7. What metrics would you monitor? Suggested: redirect p50/p95/p99, cache hit ratio, Redis memory/latency, MongoDB query latency, stream pending count/consumer lag, 4xx/5xx rates and rate-limit counts.
8. How would you load test it? Separate cache-warm and cache-cold tests, control arrival rate, record request rate/error rate/p95/p99, and test create/redirect paths independently.

## Before putting performance numbers on your resume

Run the included k6 test against the deployed app, save the raw summary, record the machine size/region, dataset size, test duration, target arrival rate, cache warm-up and p95/p99. Run multiple trials. Report only values you can reproduce. The README includes a measurement template.
