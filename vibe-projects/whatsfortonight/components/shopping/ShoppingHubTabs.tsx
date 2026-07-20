'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function ShoppingHubTabs() {
  const pathname = usePathname() || '';
  const isList =
    pathname === '/shopping' || pathname.startsWith('/shopping/list');
  const isShop = pathname.startsWith('/shopping/shop');

  const tabClass = (active: boolean) =>
    `px-3 py-2 text-sm font-medium rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical ${
      active
        ? 'border-botanical bg-soft-blue/70 text-ink'
        : 'border-border-subtle text-ink-muted hover:bg-black/[0.04] hover:text-ink'
    }`;

  return (
    <nav
      className="flex flex-wrap gap-2 mb-6"
      aria-label="Shopping"
    >
      <Link
        href="/shopping/list"
        className={tabClass(isList)}
        aria-current={isList ? 'page' : undefined}
      >
        Shopping list
      </Link>
      <Link
        href="/shopping/shop"
        className={tabClass(isShop)}
        aria-current={isShop ? 'page' : undefined}
      >
        Shop
      </Link>
    </nav>
  );
}
