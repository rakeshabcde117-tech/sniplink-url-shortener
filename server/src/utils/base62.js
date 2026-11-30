import { randomBytes } from 'node:crypto';

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const BASE = 62n;

/** Convert a non-negative integer into a compact, URL-safe Base62 string. */
export function toBase62(value) {
  if (typeof value !== 'bigint' || value < 0n) {
    throw new TypeError('toBase62 expects a non-negative bigint');
  }
  if (value === 0n) return '0';

  let remaining = value;
  let encoded = '';
  while (remaining > 0n) {
    const remainder = Number(remaining % BASE);
    encoded = ALPHABET[remainder] + encoded;
    remaining /= BASE;
  }
  return encoded;
}

/** Generate an unpredictable Base62 identifier from cryptographic random bytes. */
export function generateShortCode(byteLength = 6) {
  if (!Number.isInteger(byteLength) || byteLength < 4 || byteLength > 16) {
    throw new RangeError('byteLength must be an integer between 4 and 16');
  }
  const bytes = randomBytes(byteLength);
  return toBase62(BigInt(`0x${bytes.toString('hex')}`));
}
