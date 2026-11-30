export type User = { id: string; name: string; email: string };
export type ShortUrl = {
  id: string;
  originalUrl: string;
  shortCode: string;
  shortUrl: string;
  isCustomAlias: boolean;
  expiresAt: string | null;
  isExpired: boolean;
  clickCount: number;
  createdAt: string;
};
export type DailyPoint = { date: string; clicks: number };
export type Overview = {
  stats: { totalLinks: number; totalClicks: number; activeLinks: number; clicksLast7Days: number };
  daily: DailyPoint[];
};
export type Analytics = {
  link: ShortUrl;
  range: string;
  totalClicks: number;
  allTimeClicks: number;
  daily: DailyPoint[];
  referrers: { name: string; clicks: number }[];
  devices: { name: string; clicks: number }[];
  browsers: { name: string; clicks: number }[];
};
