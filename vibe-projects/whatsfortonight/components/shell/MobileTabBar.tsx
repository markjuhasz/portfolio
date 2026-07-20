'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const tabs = [
  {
    href: '/browse/tonight',
    label: 'Browse',
    match: (p: string) =>
      p.startsWith('/browse') ||
      p === '/' ||
      p.startsWith('/discover') ||
      p.startsWith('/saved') ||
      p.startsWith('/my-recipes') ||
      p.startsWith('/recipes'),
    icon: BookIcon,
  },
  {
    href: '/plan',
    label: 'Plan',
    match: (p: string) => p.startsWith('/plan'),
    icon: GridIcon,
  },
  {
    href: '/shopping/list',
    label: 'Shopping',
    match: (p: string) => p.startsWith('/shopping'),
    icon: CartIcon,
  },
  {
    href: '/fridge',
    label: 'Storage',
    match: (p: string) =>
      p.startsWith('/fridge') || p.startsWith('/pantry'),
    icon: FridgeIcon,
  },
  {
    href: '/profile',
    label: 'Profile',
    match: (p: string) =>
      p.startsWith('/profile') || p.startsWith('/settings'),
    icon: UserIcon,
  },
];

export default function MobileTabBar() {
  const pathname = usePathname() || '';

  return (
    <nav
      className="lg:hidden fixed bottom-0 left-0 right-0 z-50 border-t border-border-subtle bg-paper pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      role="navigation"
      aria-label="Primary"
    >
      <ul className="flex max-w-lg mx-auto">
        {tabs.map((tab) => {
          const active = tab.match(pathname);
          const Icon = tab.icon;
          return (
            <li key={tab.href} className="flex-1 min-w-0">
              <Link
                href={tab.href}
                className={`flex flex-col items-center gap-0.5 py-2 px-1 text-[10px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical focus-visible:ring-inset ${
                  active ? 'text-botanical' : 'text-ink-muted'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full ${
                    active ? 'bg-soft-blue/90' : ''
                  }`}
                >
                  <Icon active={!!active} />
                </span>
                <span className="truncate w-full text-center">{tab.label}</span>
                {active ? (
                  <span
                    className="h-0.5 w-6 rounded-full bg-botanical"
                    aria-hidden
                  />
                ) : (
                  <span className="h-0.5 w-6" aria-hidden />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function GridIcon({ active }: { active: boolean }) {
  const c = active ? '#879B7D' : '#5c5a54';
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3m0-18H5a2 2 0 0 0-2 2v3"
        stroke={c}
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function BookIcon({ active }: { active: boolean }) {
  const c = active ? '#879B7D' : '#5c5a54';
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"
        stroke={c}
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z"
        stroke={c}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CartIcon({ active }: { active: boolean }) {
  const c = active ? '#879B7D' : '#5c5a54';
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M6 6h15l-1.5 9h-12L6 6Zm0 0L5 3H2"
        stroke={c}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="9" cy="20" r="1.5" fill={c} />
      <circle cx="17" cy="20" r="1.5" fill={c} />
    </svg>
  );
}

function FridgeIcon({ active }: { active: boolean }) {
  const c = active ? '#879B7D' : '#5c5a54';
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect
        x="4"
        y="2"
        width="16"
        height="20"
        rx="2"
        stroke={c}
        strokeWidth="1.75"
      />
      <path d="M4 10h16M9 6v4M9 14v4" stroke={c} strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

function UserIcon({ active }: { active: boolean }) {
  const c = active ? '#879B7D' : '#5c5a54';
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="8" r="3.5" stroke={c} strokeWidth="1.75" />
      <path
        d="M5 20v-1a7 7 0 0 1 14 0v1"
        stroke={c}
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}
