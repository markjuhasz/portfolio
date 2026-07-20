'use client';

import { useSyncExternalStore } from 'react';

/** Tailwind `xl` breakpoint (1280px). */
export function useMinWidthXl(): boolean {
  return useSyncExternalStore(
    (onStoreChange) => {
      if (typeof window === 'undefined') return () => {};
      const mq = window.matchMedia('(min-width: 1280px)');
      mq.addEventListener('change', onStoreChange);
      return () => mq.removeEventListener('change', onStoreChange);
    },
    () =>
      typeof window !== 'undefined'
        ? window.matchMedia('(min-width: 1280px)').matches
        : false,
    () => false
  );
}
