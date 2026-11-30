import { createHash } from 'node:crypto';

export function hashIp(ip, salt) {
  return createHash('sha256').update(`${salt}:${ip || 'unknown'}`).digest('hex');
}

export function getReferrerHost(referrer) {
  if (!referrer) return 'Direct';
  try {
    return new URL(referrer).hostname.replace(/^www\./, '').slice(0, 120) || 'Direct';
  } catch {
    return 'Other';
  }
}

export function parseUserAgent(ua = '') {
  const value = ua.toLowerCase();
  let device = 'Desktop';
  if (/bot|crawler|spider|crawling|preview/i.test(value)) device = 'Bot';
  else if (/ipad|tablet|kindle|silk/i.test(value)) device = 'Tablet';
  else if (/mobile|iphone|ipod|android/i.test(value)) device = 'Mobile';

  let browser = 'Other';
  if (/edg\//.test(value)) browser = 'Edge';
  else if (/opr\//.test(value) || /opera/.test(value)) browser = 'Opera';
  else if (/firefox\//.test(value)) browser = 'Firefox';
  else if (/chrome\//.test(value) && !/chromium/.test(value)) browser = 'Chrome';
  else if (/safari\//.test(value) && !/chrome\//.test(value)) browser = 'Safari';

  let os = 'Other';
  if (/windows/.test(value)) os = 'Windows';
  else if (/android/.test(value)) os = 'Android';
  else if (/iphone|ipad|ipod/.test(value)) os = 'iOS';
  else if (/mac os|macintosh/.test(value)) os = 'macOS';
  else if (/linux/.test(value)) os = 'Linux';

  return { device, browser, os };
}

export function makeDailySeries(rows, days, now = new Date()) {
  const byDay = new Map(rows.map((row) => [row._id, row.count]));
  const result = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - offset));
    const key = date.toISOString().slice(0, 10);
    result.push({ date: key, clicks: byDay.get(key) ?? 0 });
  }
  return result;
}
