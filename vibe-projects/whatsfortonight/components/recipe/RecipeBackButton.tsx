'use client';

import { MouseEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function sanitizeFallbackPath(path: string | null): string {
  if (!path) return '/browse/tonight';
  if (!path.startsWith('/')) return '/browse/tonight';
  if (path.startsWith('//')) return '/browse/tonight';
  return path;
}

export default function RecipeBackButton() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const fallbackPath = sanitizeFallbackPath(searchParams.get('from'));

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();

    const hasHistory = window.history.length > 1;

    if (hasHistory) {
      router.back();
      return;
    }

    router.push(fallbackPath);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className="inline-flex items-center text-botanical hover:text-botanical-hover mb-6 font-medium text-sm"
    >
      ← Back
    </button>
  );
}
