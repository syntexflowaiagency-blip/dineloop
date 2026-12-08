'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { LockKeyhole, LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';

interface SessionInfo {
  authenticated: boolean;
  session: { name: string; role: string } | null;
  demoMode: boolean;
}

function safeNext(value: string | null) {
  if (value && value.startsWith('/') && !value.startsWith('//')) return value;
  return '/admin';
}

function LoginContent() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<SessionInfo | null>(null);

  useEffect(() => {
    void fetch('/api/auth/session', { cache: 'no-store' })
      .then((response) => response.json())
      .then((data: SessionInfo) => setInfo(data))
      .catch(() => setInfo(null));
  }, []);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error?.message ?? 'Sign-in failed. Check your details and try again.');
        return;
      }
      router.replace(next);
      router.refresh();
    } catch {
      setError('Sign-in failed. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-10">
      <div className="w-full max-w-md">
        <div className="rounded-card border border-line bg-card p-6 shadow-card">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-forest text-white">
              <LockKeyhole size={19} />
            </span>
            <div>
              <h1 className="text-lg font-semibold text-ink">Staff sign-in</h1>
              <p className="text-xs text-muted">TableFlow admin and kitchen</p>
            </div>
          </div>

          {info?.authenticated && info.session && (
            <div className="mt-4 rounded-xl border border-success/25 bg-success/10 px-3 py-2 text-xs text-success">
              Signed in as {info.session.name} ({info.session.role}).
            </div>
          )}

          <form className="mt-5 space-y-3" onSubmit={signIn}>
            <div>
              <Label htmlFor="username">Username</Label>
              <Input
                id="username"
                name="username"
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </div>
            {error && (
              <p role="alert" className="rounded-xl border border-terracotta/30 bg-terracotta/10 px-3 py-2 text-sm text-terracotta">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              <LogIn size={16} /> {busy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          {info?.demoMode && (
            <div className="mt-5 rounded-xl border border-line bg-surface/60 p-3 text-xs text-muted">
              <div className="font-semibold text-ink">Local demo accounts</div>
              <p className="mt-1">
                owner / demo-owner-pass · manager / demo-manager-pass · kitchen / demo-kitchen-pass
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <a className="tf-btn-secondary px-3 py-1.5" href={`/api/auth/demo-login?role=manager&next=${encodeURIComponent(next)}`}>
                  Continue as manager
                </a>
                <a className="tf-btn-secondary px-3 py-1.5" href={`/api/auth/demo-login?role=kitchen&next=${encodeURIComponent('/kitchen')}`}>
                  Continue as kitchen
                </a>
              </div>
              <p className="mt-2">Change these passwords before any shared or live deployment.</p>
            </div>
          )}

          <div className="mt-5 flex items-center justify-between text-xs text-muted">
            <Link href="/" className="font-semibold text-forestText underline underline-offset-2">Back to demo home</Link>
            <Link href="/menu/olive-kitchen?table=7" className="font-semibold text-forestText underline underline-offset-2">
              Customer menu
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-surface p-8 text-sm text-muted">Loading sign-in…</main>}>
      <LoginContent />
    </Suspense>
  );
}
