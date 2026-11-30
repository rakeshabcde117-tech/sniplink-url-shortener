const MAX_URL_LENGTH = 2048;

export function normalizeAndValidateUrl(input) {
  if (typeof input !== 'string' || input.trim().length === 0) {
    throw new Error('Enter a destination URL.');
  }
  const trimmed = input.trim();
  if (trimmed.length > MAX_URL_LENGTH) throw new Error('The destination URL is too long.');

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    // A domain without a scheme is convenient in a URL-shortener form.
    try {
      parsed = new URL(`https://${trimmed}`);
    } catch {
      throw new Error('Enter a valid URL, such as https://example.com.');
    }
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP and HTTPS destinations are supported.');
  }
  if (!parsed.hostname || parsed.username || parsed.password) {
    throw new Error('The destination URL is not valid.');
  }
  return parsed.toString();
}

export function isValidAlias(alias) {
  return typeof alias === 'string' && /^[a-zA-Z0-9_-]{3,32}$/.test(alias);
}
