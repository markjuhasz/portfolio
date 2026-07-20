'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/shell/PageHeader';
import { fetchSessionUser } from '@/lib/auth/client';
import type { SessionUser } from '@/lib/auth/session-token';

export default function ProfilePage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchSessionUser().then((u) => {
      setUser(u);
      setLoading(false);
    });
  }, []);

  const handleSignOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    setUser(null);
  };

  return (
    <div className="max-w-lg mx-auto">
      <PageHeader
        title="Profile"
        description="Account, sign-in, and app preferences."
      />

      {loading ? (
        <div className="h-24 rounded-xl bg-black/[0.06] animate-pulse" aria-busy />
      ) : user ? (
        <div className="space-y-6">
          <div className="rounded-xl border border-border-subtle bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
              Signed in
            </p>
            <p className="mt-2 text-sm text-ink break-all" title={user.email}>
              {user.email}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                href="/settings"
                className="inline-flex rounded-lg bg-botanical px-4 py-2 text-sm font-semibold text-white hover:bg-botanical-hover"
              >
                Settings
              </Link>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="text-sm font-medium text-ink-muted hover:text-ink"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-border-subtle bg-white p-6 space-y-4">
          <p className="text-sm text-ink-muted leading-relaxed">
            Sign in to save meal plans, shopping lists, and recipes across
            devices.
          </p>
          <div className="flex flex-col sm:flex-row gap-3">
            <Link
              href="/login"
              className="flex-1 text-center rounded-lg border border-border-subtle py-3 text-sm font-semibold text-ink hover:bg-black/[0.04]"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="flex-1 text-center rounded-lg bg-botanical py-3 text-sm font-semibold text-white hover:bg-botanical-hover"
            >
              Sign up
            </Link>
          </div>
          <p className="text-xs text-ink-muted">
            You can still browse and plan locally —{' '}
            <Link href="/settings" className="text-botanical font-medium hover:underline">
              settings
            </Link>{' '}
            work without an account.
          </p>
        </div>
      )}
    </div>
  );
}
