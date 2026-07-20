'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { fetchSessionUser } from '@/lib/auth/client';
import type { SessionUser } from '@/lib/auth/session-token';
import {
  getSelectedStore,
  getEffectiveDailyCalorieTarget,
  subscribePreferencesChanged,
} from '@/lib/app-preferences';

const nav = [
  {
    href: '/browse/tonight',
    label: 'Browse',
    match: (p: string) =>
      p.startsWith('/browse') ||
      p === '/' ||
      p.startsWith('/discover') ||
      p.startsWith('/saved') ||
      p.startsWith('/my-recipes'),
  },
  { href: '/plan', label: 'Planner', match: (p: string) => p.startsWith('/plan') },
  {
    href: '/shopping/list',
    label: 'Shopping',
    match: (p: string) => p.startsWith('/shopping'),
  },
  {
    href: '/fridge',
    label: 'Storage',
    match: (p: string) =>
      p.startsWith('/fridge') || p.startsWith('/pantry'),
  },
];

export default function NavRail() {
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [storeLabel, setStoreLabel] = useState('Budapest · CBA');
  const [kcalLine, setKcalLine] = useState<string | null>(null);

  useEffect(() => {
    fetchSessionUser().then((u) => {
      setUser(u);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    const refresh = () => {
      const s = getSelectedStore();
      setStoreLabel(`${s.city} · ${s.label}`);
      const k = getEffectiveDailyCalorieTarget();
      setKcalLine(k ? `About ${k} kcal / day` : null);
    };
    refresh();
    return subscribePreferencesChanged(refresh);
  }, [pathname]);

  const handleSignOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    setUser(null);
  };

  return (
    <aside className="hidden lg:flex flex-col min-h-0 h-full border-r border-border-subtle bg-paper w-full min-w-[220px] max-w-[280px] shrink-0">
      <div className="p-5 border-b border-border-subtle">
        <Link
          href="/browse/tonight"
          className="font-display text-xl font-bold tracking-tight text-ink hover:text-botanical transition-colors"
        >
          What&apos;s For Tonight
        </Link>
        <p className="mt-2 text-xs text-ink-muted leading-relaxed">
          A calmer way to decide dinner.
        </p>
      </div>

      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto" aria-label="Primary">
        {nav.map((item) => {
          const active = item.match(pathname || '');
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical focus-visible:ring-offset-2 focus-visible:ring-offset-paper ${
                active
                  ? 'bg-soft-blue/80 text-ink'
                  : 'text-ink-muted hover:bg-black/[0.04] hover:text-ink'
              }`}
              aria-current={active ? 'page' : undefined}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-border-subtle space-y-3 text-xs text-ink-muted">
        <div className="rounded-lg bg-soft-blue/50 px-3 py-2 border border-border-subtle">
          <p className="font-medium text-ink text-[11px] uppercase tracking-wide">
            Store
          </p>
          <p className="mt-0.5">{storeLabel}</p>
        </div>
        {kcalLine ? (
          <p className="px-1 leading-snug">{kcalLine}</p>
        ) : (
          <Link href="/settings" className="block px-1 text-botanical hover:underline">
            Set a soft calorie goal
          </Link>
        )}
      </div>

      <div className="p-4 border-t border-border-subtle mt-auto">
        {loading ? (
          <div className="h-9 bg-black/[0.06] rounded-lg animate-pulse" />
        ) : user ? (
          <div className="space-y-2">
            <p className="text-xs text-ink-muted truncate" title={user.email}>
              {user.email}
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/settings"
                className="text-xs font-medium text-botanical hover:underline"
              >
                Settings
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                className="text-xs font-medium text-ink-muted hover:text-ink"
              >
                Sign out
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <Link
              href="/login"
              className="flex-1 text-center rounded-lg border border-border-subtle py-2 text-xs font-medium text-ink hover:bg-black/[0.04]"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="flex-1 text-center rounded-lg bg-botanical text-white py-2 text-xs font-medium hover:bg-botanical-hover"
            >
              Sign up
            </Link>
          </div>
        )}
      </div>
    </aside>
  );
}
