import test from 'node:test';
import assert from 'node:assert/strict';
import { toBase62, generateShortCode } from '../src/utils/base62.js';

test('Base62 encodes zero and positive values', () => {
  assert.equal(toBase62(0n), '0');
  assert.equal(toBase62(61n), 'Z');
  assert.equal(toBase62(62n), '10');
  assert.equal(toBase62(3844n), '100');
});

test('Base62 rejects invalid input', () => {
  assert.throws(() => toBase62(-1n), TypeError);
  assert.throws(() => toBase62(10), TypeError);
});

test('short codes are URL-safe and generated with a configurable length', () => {
  const a = generateShortCode();
  const b = generateShortCode();
  assert.match(a, /^[0-9a-zA-Z]+$/);
  assert.match(b, /^[0-9a-zA-Z]+$/);
  assert.notEqual(a, b);
  assert.throws(() => generateShortCode(2), RangeError);
});
