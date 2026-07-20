import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import ShopClient from '@/components/shopping/ShopClient';

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function ShopFallback() {
  return (
    <div className="max-w-3xl mx-auto animate-pulse space-y-6" aria-busy="true">
      <div className="h-10 w-40 rounded bg-black/[0.06]" />
      <div className="h-24 rounded-xl bg-black/[0.06]" />
      <div className="h-48 rounded-xl bg-black/[0.06]" />
    </div>
  );
}

/**
 * Planner deep-links used `?from=plan` here; that flow belongs on the saved
 * list view so we don't duplicate two "shopping list" pages.
 */
export default async function ShoppingShopPage({ searchParams }: Props) {
  const sp = await searchParams;
  const from = sp.from;
  const fromVal = Array.isArray(from) ? from[0] : from;
  if (fromVal === 'plan') {
    redirect('/shopping/list');
  }

  return (
    <Suspense fallback={<ShopFallback />}>
      <ShopClient />
    </Suspense>
  );
}
