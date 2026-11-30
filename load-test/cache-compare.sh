#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:8080}"
SHORT_CODE="${SHORT_CODE:-}"
WARM_REQUESTS="${WARM_REQUESTS:-50}"

if [[ -z "$SHORT_CODE" ]]; then
  echo "Usage: SHORT_CODE=your-code ./load-test/cache-compare.sh" >&2
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "curl is required." >&2
  exit 1
fi

# Clear exactly this link's cache key. The first request should be a MISS,
# and the repeated requests should be HITs while the key remains alive.
docker compose exec -T redis redis-cli DEL "sniplink:url:v1:${SHORT_CODE}" >/dev/null

measure() {
  local label="$1"
  local url="$2"
  local output
  output=$(curl -sS -o /dev/null -w '%{http_code} %{time_total}' -D - "$url" | tr -d '\r')
  local status time cache
  status=$(printf '%s\n' "$output" | tail -n 1 | awk '{print $1}')
  time=$(printf '%s\n' "$output" | tail -n 1 | awk '{print $2}')
  cache=$(printf '%s\n' "$output" | awk 'tolower($1)=="x-sniplink-cache:" {print $2}' | tail -n 1)
  printf '%-12s status=%s cache=%s total=%ss\n' "$label" "${status:-?}" "${cache:-unknown}" "${time:-?}"
}

URL="${BASE_URL%/}/r/${SHORT_CODE}"
measure "cold/miss" "$URL"
for i in $(seq 1 "$WARM_REQUESTS"); do
  measure "warm/hit #$i" "$URL"
done

echo
echo "This is a small diagnostic comparison, not a statistically valid benchmark."
echo "Use k6 with repeated trials for p50/p95/p99 and throughput measurements."
