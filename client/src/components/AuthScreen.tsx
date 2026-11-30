import { useState, type FormEvent } from 'react';
import { ArrowUpRight, Link2, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { api, TOKEN_KEY } from '../lib/api';
import type { User } from '../types';

type Props = { onAuthenticated: (user: User) => void };

type AuthResponse = { token: string; user: User };

export function AuthScreen({ onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api<AuthResponse>(`/api/auth/${mode}`, {
        method: 'POST',
        body: JSON.stringify(mode === 'register' ? { name, email, password } : { email, password })
      });
      localStorage.setItem(TOKEN_KEY, result.token);
      onAuthenticated(result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-left">
        <div className="auth-brand"><span className="brand-mark"><Link2 size={22} /></span><span>sniplink</span></div>
        <div className="auth-copy">
          <div className="eyebrow"><span className="eyebrow-dot" /> LINK INTELLIGENCE PLATFORM</div>
          <h1>Every link has<br /><span>a story.</span></h1>
          <p>Turn long URLs into clean, memorable links. Then understand what happens after the click.</p>
          <div className="auth-proof">
            <div className="proof-avatars"><i>R</i><i>A</i><i>S</i><i>+</i></div>
            <div><strong>Built for people who measure impact.</strong><span>Short links. Clear signals. Better decisions.</span></div>
          </div>
        </div>
        <div className="auth-footer">© 2026 SnipLink <span>·</span> Made for the links that matter.</div>
      </section>
      <section className="auth-right">
        <div className="auth-card">
          <div className="auth-card-top"><span className="auth-mobile-brand"><span className="brand-mark"><Link2 size={18} /></span> sniplink</span><span className="secure-note"><LockKeyhole size={13} /> Secure workspace</span></div>
          <div className="auth-heading"><span className="auth-kicker">YOUR WORKSPACE</span><h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2><p>{mode === 'login' ? 'Sign in to see how your links are performing.' : 'Start creating trackable links in seconds.'}</p></div>
          <form onSubmit={submit} className="auth-form">
            {mode === 'register' && <label className="field-label">Full name<div className="input-wrap"><UserRound size={17} /><input required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" /></div></label>}
            <label className="field-label">Email address<div className="input-wrap"><Mail size={17} /><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" /></div></label>
            <label className="field-label">Password<div className="input-wrap"><LockKeyhole size={17} /><input type="password" required minLength={mode === 'register' ? 8 : 1} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'} /></div></label>
            {error && <div className="form-error">{error}</div>}
            <button className="primary-button auth-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in to SnipLink' : 'Create workspace'} <ArrowUpRight size={17} /></button>
          </form>
          <div className="auth-switch">{mode === 'login' ? 'New to SnipLink?' : 'Already have an account?'} <button onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>{mode === 'login' ? 'Create an account' : 'Sign in'}</button></div>
          <div className="auth-legal">By continuing, you agree to use SnipLink responsibly and only shorten links you have permission to share.</div>
        </div>
      </section>
    </main>
  );
}
