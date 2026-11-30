import http from 'k6/http';
import { check } from 'k6';
import { Rate } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';
const TOKEN = __ENV.TOKEN;
const RATE = Number(__ENV.RATE || 1);
const TIME_UNIT = __ENV.TIME_UNIT || '5s';
const createErrors = new Rate('create_errors');

export const options = {
  scenarios: {
    create_links: {
      executor: 'constant-arrival-rate',
      rate: RATE,
      timeUnit: TIME_UNIT,
      duration: __ENV.DURATION || '1m',
      preAllocatedVUs: Math.max(10, RATE * 2),
      maxVUs: Math.max(50, RATE * 5)
    }
  },
  thresholds: {
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<600'],
    create_errors: ['rate<0.02']
  }
};

export default function () {
  if (!TOKEN) throw new Error('Set TOKEN to a valid bearer token.');
  const payload = JSON.stringify({ url: `https://example.com/load-test/${__VU}/${__ITER}` });
  const response = http.post(`${BASE_URL}/api/urls`, payload, {
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` }
  });
  const ok = check(response, {
    'link creation returns HTTP 201': (res) => res.status === 201,
    'response includes short URL': (res) => {
      try { return Boolean(res.json('url.shortUrl')); } catch { return false; }
    }
  });
  createErrors.add(!ok);
}
