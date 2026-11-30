import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  Activity, ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, BarChart3,
  CheckCircle2, ChevronDown, CircleHelp, Clock3, Copy, ExternalLink,
  Globe2, LayoutDashboard, Link2, LogOut, Menu, MousePointer2, Plus,
  Search, Settings2, ShieldCheck, Sparkles, Trash2, TrendingUp, X, Zap
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { TrendChart } from './components/TrendChart';
import { api, TOKEN_KEY } from './lib/api';
import type { Analytics, Overview, ShortUrl, User } from './types';
import './styles.css';

type AuthMe = { user: User };
type HealthResponse = { status: 'ok' | 'degraded'; services: { mongodb: string; redis: string } };
type UrlList = { urls: ShortUrl[] };
type UrlCreated = { url: ShortUrl };
type Page = 'overview' | 'links' | 'analytics';

const numberFormat = new Intl.NumberFormat('en-IN');
const shortDate = (value: string) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const hostname = (value: string) => {
  try { return new URL(value).hostname.replace(/^www\./, ''); } catch { return value; }
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [page, setPage] = useState<Page>('overview');
  const [urls, setUrls] = useState<ShortUrl[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [analyticsRange, setAnalyticsRange] = useState('7d');
  const [selectedUrl, setSelectedUrl] = useState<ShortUrl | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [systemHealth, setSystemHealth] = useState<'checking' | 'ok' | 'degraded'>('checking');

  useEffect(() => {
    let cancelled = false;
    const checkHealth = async () => {
      try {
        const health = await api<HealthResponse>('/api/health');
        if (!cancelled) setSystemHealth(health.status === 'ok' ? 'ok' : 'degraded');
      } catch {
        if (!cancelled) setSystemHealth('degraded');
      }
    };
    void checkHealth();
    const interval = window.setInterval(() => void checkHealth(), 30_000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, []);

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) { setSessionLoading(false); return; }
    api<AuthMe>('/api/auth/me')
      .then((result) => setUser(result.user))
      .catch(() => { localStorage.removeItem(TOKEN_KEY); setUser(null); })
      .finally(() => setSessionLoading(false));
  }, []);

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener('sniplink:unauthorized', onUnauthorized);
    return () => window.removeEventListener('sniplink:unauthorized', onUnauthorized);
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    Promise.all([api<UrlList>('/api/urls'), api<Overview>('/api/urls/overview/summary')])
      .then(([list, stats]) => {
        if (cancelled) return;
        setUrls(list.urls);
        setOverview(stats);
      })
      .catch((error: Error) => showToast(error.message));
    return () => { cancelled = true; };
  }, [user]);

  useEffect(() => {
    if (page !== 'analytics' || !selectedUrl) return;
    let cancelled = false;
    api<Analytics>(`/api/urls/${selectedUrl.id}/analytics?range=${analyticsRange}`)
      .then((result) => { if (!cancelled) setAnalytics(result); })
      .catch((error: Error) => showToast(error.message));
    return () => { cancelled = true; };
  }, [page, selectedUrl, analyticsRange]);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(''), 3200);
  }

  async function refreshData() {
    const [list, stats] = await Promise.all([api<UrlList>('/api/urls'), api<Overview>('/api/urls/overview/summary')]);
    setUrls(list.urls);
    setOverview(stats);
  }

  async function createUrl(payload: { url: string; customAlias?: string; expiresInDays?: number | null }) {
    setBusy(true);
    try {
      const result = await api<UrlCreated>('/api/urls', { method: 'POST', body: JSON.stringify(payload) });
      setUrls((current) => [result.url, ...current]);
      setShowCreate(false);
      setPage('links');
      showToast('Your short link is ready.');
      void refreshData();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not create this link.');
    } finally {
      setBusy(false);
    }
  }

  async function copyText(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      showToast('Copied to clipboard.');
    } catch {
      showToast('Clipboard access was blocked by this browser.');
    }
  }

  async function deleteUrl(url: ShortUrl) {
    const confirmed = window.confirm(`Delete ${url.shortUrl}? This cannot be undone.`);
    if (!confirmed) return;
    try {
      await api<void>(`/api/urls/${url.id}`, { method: 'DELETE' });
      setUrls((current) => current.filter((item) => item.id !== url.id));
      if (selectedUrl?.id === url.id) { setSelectedUrl(null); setAnalytics(null); setPage('links'); }
      void refreshData();
      showToast('Link deleted.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not delete this link.');
    }
  }

  async function openAnalytics(url: ShortUrl) {
    setSelectedUrl(url);
    setAnalytics(null);
    setAnalyticsRange('7d');
    setPage('analytics');
  }

  function signOut() {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
    setUrls([]);
    setOverview(null);
    setAnalytics(null);
    setSelectedUrl(null);
    setPage('overview');
  }

  const visibleUrls = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return urls;
    return urls.filter((url) => url.shortCode.toLowerCase().includes(term) || url.originalUrl.toLowerCase().includes(term));
  }, [urls, search]);

  if (sessionLoading) return <div className="boot-screen"><span className="boot-mark"><Link2 size={23} /></span><span>Preparing your workspace…</span></div>;
  if (!user) return <AuthScreen onAuthenticated={setUser} />;

  const title = page === 'overview' ? 'Overview' : page === 'links' ? 'Your links' : 'Link analytics';
  const greeting = user.name.split(' ')[0];

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'sidebar--open' : ''}`}>
        <div className="sidebar-brand"><span className="brand-mark"><Link2 size={20} /></span><span>sniplink</span><span className="brand-beta">BETA</span></div>
        <div className="workspace-switch"><div className="workspace-avatar">{greeting.slice(0, 1).toUpperCase()}</div><div className="workspace-copy"><strong>{user.name}</strong><span>Personal workspace</span></div><ChevronDown size={15} /></div>
        <div className="nav-label">WORKSPACE</div>
        <nav className="side-nav">
          <button className={page === 'overview' ? 'active' : ''} onClick={() => { setPage('overview'); setSidebarOpen(false); }}><LayoutDashboard size={17} /> Overview</button>
          <button className={page === 'links' ? 'active' : ''} onClick={() => { setPage('links'); setSidebarOpen(false); }}><Link2 size={17} /> Links <span className="nav-count">{urls.length}</span></button>
          <button className={page === 'analytics' ? 'active' : ''} onClick={() => { if (urls[0]) openAnalytics(urls[0]); else showToast('Create a link to see analytics.'); setSidebarOpen(false); }}><BarChart3 size={17} /> Analytics</button>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-tip"><div className="tip-icon"><Sparkles size={16} /></div><strong>Make every click count.</strong><p>Use custom aliases to make your links memorable and easier to share.</p><button onClick={() => setShowCreate(true)}>Create a link <ArrowUpRight size={14} /></button></div>
          <div className="sidebar-divider" />
          <button className="sidebar-utility" onClick={() => showToast('Workspace settings are coming in a future release.')}><Settings2 size={16} /> Settings <span>⌘ ,</span></button>
          <button className="sidebar-utility" onClick={() => showToast('Help: create a link, share it, then open Analytics to inspect clicks.')}><CircleHelp size={16} /> Help centre</button>
          <div className="sidebar-user"><div className="user-avatar">{greeting.slice(0, 1).toUpperCase()}</div><div><strong>{user.name}</strong><span>{user.email}</span></div><button aria-label="Sign out" title="Sign out" onClick={signOut}><LogOut size={16} /></button></div>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <button className="mobile-menu" aria-label="Open navigation" onClick={() => setSidebarOpen((value) => !value)}><Menu size={19} /></button>
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><strong>{title}</strong></div>
          <div className="topbar-right"><div className={`system-status ${systemHealth === 'degraded' ? 'is-degraded' : ''}`} title={systemHealth === 'checking' ? 'Checking API, MongoDB and Redis' : systemHealth === 'ok' ? 'API, MongoDB and Redis are healthy' : 'One or more backend services are unavailable'}><span /> {systemHealth === 'checking' ? 'Checking services' : systemHealth === 'ok' ? 'All systems operational' : 'Service degraded'}</div><button className="topbar-help" onClick={() => showToast('SnipLink uses Redis for redirects and rate limits, with MongoDB for persistent link and click data.')}><CircleHelp size={17} /></button><div className="topbar-avatar">{greeting.slice(0, 1).toUpperCase()}</div></div>
        </header>

        <div className="page-content">
          {page === 'overview' && (
            <>
              <div className="page-heading-row"><div><div className="eyebrow muted-eyebrow">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).toUpperCase()}</div><h1>Good to see you, {greeting}<span className="wave">✳</span></h1><p>Here’s what’s happening across your links.</p></div><button className="primary-button" onClick={() => setShowCreate(true)}><Plus size={17} /> Create new link</button></div>
              <section className="stats-grid">
                <StatCard label="Total clicks" value={numberFormat.format(overview?.stats.totalClicks ?? 0)} note="All-time across your links" icon={<MousePointer2 size={18} />} accent="violet" />
                <StatCard label="Clicks this week" value={numberFormat.format(overview?.stats.clicksLast7Days ?? 0)} note="Last 7 days" icon={<TrendingUp size={18} />} accent="blue" />
                <StatCard label="Active links" value={numberFormat.format(overview?.stats.activeLinks ?? 0)} note="Ready to redirect" icon={<Link2 size={18} />} accent="green" />
                <StatCard label="Links created" value={numberFormat.format(overview?.stats.totalLinks ?? 0)} note="Across your workspace" icon={<Zap size={18} />} accent="amber" />
              </section>
              <section className="overview-grid">
                <div className="panel trend-panel">
                  <div className="panel-heading"><div><span className="panel-kicker">PERFORMANCE</span><h2>Click activity</h2><p>Daily clicks over the last 7 days</p></div><span className="range-pill"><Activity size={13} /> Last 7 days</span></div>
                  <div className="trend-summary"><strong>{numberFormat.format(overview?.stats.clicksLast7Days ?? 0)}</strong><span>clicks recorded</span></div>
                  <TrendChart data={overview?.daily ?? []} />
                </div>
                <div className="panel quick-panel">
                  <div className="panel-heading"><div><span className="panel-kicker">QUICK ACTION</span><h2>Shorten a link</h2><p>Clean URLs, ready to share.</p></div><div className="quick-icon"><Link2 size={18} /></div></div>
                  <div className="quick-illustration"><div className="link-line long"><span /><i /><i /><i /></div><div className="link-transform"><span /><ArrowDownRight size={17} /></div><div className="link-line short"><span /><i /><i /></div><span className="quick-spark spark-one">✳</span><span className="quick-spark spark-two">✳</span></div>
                  <button className="secondary-button full-button" onClick={() => setShowCreate(true)}>{urls.length ? 'Shorten another link' : 'Create your first link'} <ArrowRight size={15} /></button>
                </div>
              </section>
              <section className="panel recent-panel">
                <div className="section-heading"><div><span className="panel-kicker">YOUR WORKSPACE</span><h2>Recent links</h2></div><button className="text-button" onClick={() => setPage('links')}>View all links <ArrowRight size={15} /></button></div>
                {urls.length ? <LinksTable urls={urls.slice(0, 5)} onCopy={copyText} onAnalytics={openAnalytics} onDelete={deleteUrl} /> : <EmptyLinks onCreate={() => setShowCreate(true)} />}
              </section>
              <div className="bottom-note"><ShieldCheck size={15} /><span>Your links are private to your workspace. Click analytics are processed asynchronously.</span><span className="note-link" onClick={() => showToast('Only hashed IP identifiers are stored; raw IP addresses are not persisted.')}>Privacy by design</span></div>
            </>
          )}

          {page === 'links' && (
            <>
              <div className="page-heading-row"><div><div className="eyebrow muted-eyebrow">LINK MANAGEMENT</div><h1>Your links</h1><p>Create, organize and monitor every short link.</p></div><button className="primary-button" onClick={() => setShowCreate(true)}><Plus size={17} /> Create new link</button></div>
              <section className="panel links-page-panel">
                <div className="links-toolbar"><div><span className="panel-kicker">ALL LINKS</span><h2>{urls.length} {urls.length === 1 ? 'link' : 'links'} <span className="subtle-count">in your workspace</span></h2></div><div className="search-box"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search links or destinations" /></div></div>
                {visibleUrls.length ? <LinksTable urls={visibleUrls} onCopy={copyText} onAnalytics={openAnalytics} onDelete={deleteUrl} /> : <div className="no-results"><Search size={21} /><strong>No matching links</strong><span>Try a different search, or create a new short link.</span></div>}
              </section>
            </>
          )}

          {page === 'analytics' && (
            <>
              <div className="analytics-back"><button className="back-button" onClick={() => setPage('links')}><ArrowLeft size={15} /> Back to links</button><span>LINK PERFORMANCE</span></div>
              <div className="page-heading-row analytics-heading"><div><div className="eyebrow muted-eyebrow">ANALYTICS OVERVIEW</div><h1>Link performance</h1><p>{selectedUrl ? selectedUrl.shortUrl : 'Select a link to see performance.'}</p></div><div className="range-select"><button className={analyticsRange === '7d' ? 'selected' : ''} onClick={() => setAnalyticsRange('7d')}>7 days</button><button className={analyticsRange === '30d' ? 'selected' : ''} onClick={() => setAnalyticsRange('30d')}>30 days</button><button className={analyticsRange === '90d' ? 'selected' : ''} onClick={() => setAnalyticsRange('90d')}>90 days</button></div></div>
              {selectedUrl && <>
                <div className="selected-link-card"><div className="selected-link-icon"><Globe2 size={19} /></div><div className="selected-link-copy"><strong>{selectedUrl.shortUrl}</strong><span>{selectedUrl.originalUrl}</span></div><button className="icon-button" title="Copy short link" onClick={() => void copyText(selectedUrl.shortUrl)}><Copy size={16} /></button><a className="icon-button" href={selectedUrl.shortUrl} target="_blank" rel="noreferrer" title="Open short link"><ExternalLink size={16} /></a></div>
                <div className="stats-grid analytics-stats"><StatCard label="Clicks in period" value={numberFormat.format(analytics?.totalClicks ?? 0)} note={`${analyticsRange.replace('d', ' days')} selected`} icon={<MousePointer2 size={18} />} accent="violet" /><StatCard label="All-time clicks" value={numberFormat.format(analytics?.allTimeClicks ?? selectedUrl.clickCount)} note="Since link creation" icon={<TrendingUp size={18} />} accent="blue" /><StatCard label="Link created" value={shortDate(selectedUrl.createdAt)} note={selectedUrl.isCustomAlias ? 'Custom alias' : 'Auto-generated code'} icon={<Clock3 size={18} />} accent="green" /><StatCard label="Link status" value={selectedUrl.isExpired ? 'Expired' : 'Active'} note={selectedUrl.expiresAt ? `Expires ${shortDate(selectedUrl.expiresAt)}` : 'No expiry set'} icon={<CheckCircle2 size={18} />} accent="amber" /></div>
                <div className="analytics-grid">
                  <div className="panel analytics-chart-panel"><div className="panel-heading"><div><span className="panel-kicker">TRAFFIC</span><h2>Clicks over time</h2><p>Daily click volume for this link</p></div><span className="range-pill">{analyticsRange.toUpperCase()}</span></div><div className="analytics-chart-total"><strong>{numberFormat.format(analytics?.totalClicks ?? 0)}</strong><span>total clicks in this period</span></div><TrendChart data={analytics?.daily ?? []} /></div>
                  <div className="panel source-panel"><div className="panel-heading"><div><span className="panel-kicker">AUDIENCE</span><h2>Top referrers</h2><p>Where your traffic comes from</p></div></div><Breakdown items={analytics?.referrers ?? []} empty="Referrer data will appear after the first click." /></div>
                  <div className="panel source-panel"><div className="panel-heading"><div><span className="panel-kicker">DEVICES</span><h2>Device breakdown</h2><p>How people access your link</p></div></div><Breakdown items={analytics?.devices ?? []} empty="Device data will appear after the first click." /></div>
                  <div className="panel source-panel"><div className="panel-heading"><div><span className="panel-kicker">BROWSERS</span><h2>Browser mix</h2><p>Browser family by click</p></div></div><Breakdown items={analytics?.browsers ?? []} empty="Browser data will appear after the first click." /></div>
                </div>
                <div className="analytics-footnote"><ShieldCheck size={15} /> Analytics are collected via a Redis event stream and persisted by a background worker. A small processing delay is expected.</div>
              </>}
              {!selectedUrl && <div className="panel no-results"><Link2 size={25} /><strong>No link selected</strong><span>Go to Your links and select one to view its analytics.</span><button className="secondary-button" onClick={() => setPage('links')}>Browse links <ArrowRight size={15} /></button></div>}
            </>
          )}
        </div>
      </main>

      {showCreate && <CreateLinkModal onClose={() => setShowCreate(false)} onCreate={createUrl} busy={busy} />}
      {toast && <div className="toast"><CheckCircle2 size={17} /> {toast}</div>}
    </div>
  );
}

function StatCard({ label, value, note, icon, accent }: { label: string; value: string; note: string; icon: ReactNode; accent: string }) {
  return <div className="stat-card"><div className="stat-top"><span>{label}</span><span className={`stat-icon ${accent}`}>{icon}</span></div><div className="stat-value">{value}</div><div className="stat-note">{note}</div></div>;
}

function LinksTable({ urls, onCopy, onAnalytics, onDelete }: { urls: ShortUrl[]; onCopy: (value: string) => void; onAnalytics: (url: ShortUrl) => void; onDelete: (url: ShortUrl) => void }) {
  return <div className="table-scroll"><table className="links-table"><thead><tr><th>SHORT LINK</th><th>DESTINATION</th><th>CLICKS</th><th>CREATED</th><th>STATUS</th><th /></tr></thead><tbody>{urls.map((url) => <tr key={url.id}><td><div className="short-link-cell"><span className="link-cell-icon"><Link2 size={15} /></span><div><button className="short-link-text" onClick={() => onCopy(url.shortUrl)}>{url.shortUrl.replace(/^https?:\/\//, '')}</button><span>{url.isCustomAlias ? 'Custom alias' : 'Short link'}</span></div></div></td><td><div className="destination-cell"><span>{hostname(url.originalUrl)}</span><small>{url.originalUrl}</small></div></td><td><strong className="click-number">{numberFormat.format(url.clickCount)}</strong></td><td><span className="date-cell">{shortDate(url.createdAt)}</span></td><td><span className={`status-pill ${url.isExpired ? 'expired' : 'active'}`}><i />{url.isExpired ? 'Expired' : 'Active'}</span></td><td><div className="row-actions"><button title="Copy short URL" onClick={() => onCopy(url.shortUrl)}><Copy size={15} /></button><button title="View analytics" onClick={() => onAnalytics(url)}><BarChart3 size={15} /></button><button title="Delete link" onClick={() => onDelete(url)}><Trash2 size={15} /></button></div></td></tr>)}</tbody></table></div>;
}

function EmptyLinks({ onCreate }: { onCreate: () => void }) {
  return <div className="empty-links"><div className="empty-art"><Link2 size={24} /><span>+</span></div><strong>Your first link is one click away.</strong><p>Paste a long URL, choose a memorable alias, and start tracking engagement.</p><button className="secondary-button" onClick={onCreate}>Create your first link <ArrowRight size={15} /></button></div>;
}

function Breakdown({ items, empty }: { items: { name: string; clicks: number }[]; empty: string }) {
  const total = items.reduce((sum, item) => sum + item.clicks, 0);
  if (!items.length) return <div className="breakdown-empty">{empty}</div>;
  return <div className="breakdown-list">{items.map((item, index) => <div className="breakdown-row" key={item.name}><div className="breakdown-meta"><span className="breakdown-name"><i className={`breakdown-dot dot-${index % 4}`} />{item.name}</span><span>{numberFormat.format(item.clicks)}</span></div><div className="breakdown-track"><span style={{ width: `${total ? Math.max(3, item.clicks / total * 100) : 0}%` }} /></div></div>)}</div>;
}

function CreateLinkModal({ onClose, onCreate, busy }: { onClose: () => void; onCreate: (payload: { url: string; customAlias?: string; expiresInDays?: number | null }) => void; busy: boolean }) {
  const [url, setUrl] = useState('');
  const [alias, setAlias] = useState('');
  const [expiry, setExpiry] = useState('never');
  const [formError, setFormError] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!url.trim()) { setFormError('Add the destination URL first.'); return; }
    if (alias && !/^[a-zA-Z0-9_-]{3,32}$/.test(alias)) { setFormError('Aliases need 3–32 letters, numbers, underscores or hyphens.'); return; }
    setFormError('');
    onCreate({ url: url.trim(), ...(alias ? { customAlias: alias.trim() } : {}), expiresInDays: expiry === 'never' ? null : Number(expiry) });
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="create-modal" role="dialog" aria-modal="true" aria-labelledby="create-title"><div className="modal-top"><div><span className="panel-kicker">NEW SHORT LINK</span><h2 id="create-title">Make it shorter.</h2><p>One link, a cleaner share, and useful click data.</p></div><button className="icon-button modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button></div><form onSubmit={submit} className="create-form"><label className="field-label">Destination URL<span className="field-hint">The long link you want to share</span><div className="input-wrap modal-input"><Globe2 size={17} /><input autoFocus type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/your/long/link" /></div></label><label className="field-label">Custom alias <span className="optional-tag">OPTIONAL</span><span className="field-hint">Personalize the part after /r/</span><div className="alias-input"><span>{window.location.host || 'snip.link'}/r/</span><input value={alias} onChange={(e) => setAlias(e.target.value)} maxLength={32} placeholder="your-name" /></div><span className="field-footnote">3–32 characters · letters, numbers, _ and -</span></label><label className="field-label">Link expiry<span className="field-hint">Automatically stop redirecting after this period</span><div className="select-wrap"><Clock3 size={17} /><select value={expiry} onChange={(e) => setExpiry(e.target.value)}><option value="never">Never expires</option><option value="1">1 day</option><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option><option value="365">1 year</option></select><ChevronDown size={15} /></div></label>{formError && <div className="form-error">{formError}</div>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="primary-button" disabled={busy}><Sparkles size={16} />{busy ? 'Creating…' : 'Create short link'}</button></div></form></section></div>;
}
