import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAndValidateUrl, isValidAlias } from '../src/utils/urlValidation.js';
import { parseUserAgent, getReferrerHost, makeDailySeries } from '../src/utils/analytics.js';

test('URL validation accepts HTTP(S) and normalizes scheme-less domains', () => {
  assert.equal(normalizeAndValidateUrl('example.com'), 'https://example.com/');
  assert.equal(normalizeAndValidateUrl('https://example.com/path'), 'https://example.com/path');
  assert.throws(() => normalizeAndValidateUrl('javascript:alert(1)'));
  assert.throws(() => normalizeAndValidateUrl('https://user:pass@example.com'));
});

test('custom aliases follow the documented character and length rules', () => {
  assert.equal(isValidAlias('my-link_1'), true);
  assert.equal(isValidAlias('ab'), false);
  assert.equal(isValidAlias('contains space'), false);
});

test('analytics parsers classify common request metadata', () => {
  assert.equal(getReferrerHost('https://www.google.com/search?q=snip'), 'google.com');
  assert.equal(getReferrerHost(''), 'Direct');
  assert.deepEqual(parseUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1'), {
    device: 'Mobile', browser: 'Safari', os: 'iOS'
  });
});

test('daily series fills missing days with zero clicks', () => {
  const now = new Date('2026-11-30T12:00:00.000Z');
  const result = makeDailySeries([{ _id: '2026-11-29', count: 4 }], 3, now);
  assert.deepEqual(result, [
    { date: '2026-11-28', clicks: 0 },
    { date: '2026-11-29', clicks: 4 },
    { date: '2026-11-30', clicks: 0 }
  ]);
});
