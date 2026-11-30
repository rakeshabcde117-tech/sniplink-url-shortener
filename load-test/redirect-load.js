import http from 'k6/http';
import { check } from 'k6';
import { Rate, Counter } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';
const SHORT_CODE = __ENV.SHORT_CODE;
const TARGET_RPS = Number(__ENV.TARGET_RPS || 10);
const DURATION = __ENV.DURATION || '2m';
const redirectErrors = new Rate('redirect_errors');
const cacheHits = new Counter('redirect_cache_hits');
const cacheMisses = new Counter('redirect_cache_misses');

export const options = {
  scenarios: {
    redirects: {
      executor: 'constant-arrival-rate',
      rate: TARGET_RPS,
      timeUnit: '1s',
      duration: DURATION,
      preAllocatedVUs: Math.max(20, TARGET_RPS),
      maxVUs: Math.max(100, TARGET_RPS * 3),
      exec: 'redirect'
    }
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<300', 'p(99)<700'],
    redirect_errors: ['rate<0.01']
  }
};

export function setup() {
  if (!SHORT_CODE) throw new Error('Set SHORT_CODE to an existing SnipLink code before running this test.');
  const response = http.get(`${BASE_URL}/r/${SHORT_CODE}`, { redirects: 0, tags: { endpoint: 'redirect-warmup' } });
  if (response.status !== 302) throw new Error(`Warm-up expected 302, got ${response.status}. Is the short code valid?`);
}

export function redirect() {
  const response = http.get(`${BASE_URL}/r/${SHORT_CODE}`, {
    redirects: 0,
    tags: { endpoint: 'redirect' },
    timeout: '5s'
  });
  const ok = check(response, {
    'redirect returns HTTP 302': (res) => res.status === 302,
    'redirect has Location header': (res) => Boolean(res.headers.Location)
  });
  redirectErrors.add(!ok);
  if (response.headers['X-Sniplink-Cache'] === 'HIT') cacheHits.add(1);
  else if (response.headers['X-Sniplink-Cache'] === 'MISS') cacheMisses.add(1);
}
