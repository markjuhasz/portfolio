'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function BrowseHubTabs() {
  const pathname = usePathname() || '';
  const isTonight =
    pathname === '/browse/tonight' ||
    pathname === '/browse' ||
    pathname === '/';
  const isDiscovery = pathname.startsWith('/browse/discovery');
  const isSaved = pathname.startsWith('/browse/saved');

  const tabClass = (active: boolean) =>
    `px-3 py-2 text-sm font-medium rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical ${
      active
        ? 'border-botanical bg-soft-blue/70 text-ink'
        : 'border-border-subtle text-ink-muted hover:bg-black/[0.04] hover:text-ink'
    }`;

  return (
    <nav className="flex flex-wrap gap-2 mb-6" aria-label="Browse">
      <Link
        href="/browse/tonight"
        className={tabClass(isTonight)}
        aria-current={isTonight ? 'page' : undefined}
      >
        Tonight
      </Link>
      <Link
        href="/browse/discovery"
        className={tabClass(isDiscovery)}
        aria-current={isDiscovery ? 'page' : undefined}
      >
        Discovery
      </Link>
      <Link
        href="/browse/saved"
        className={tabClass(isSaved)}
        aria-current={isSaved ? 'page' : undefined}
      >
        Saved
      </Link>
    </nav>
  );
}
