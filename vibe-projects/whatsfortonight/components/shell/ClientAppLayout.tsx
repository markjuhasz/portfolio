'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import AppShell from './AppShell';
import { MeasurementPreferencesProvider } from '@/components/measurements/MeasurementPreferencesContext';

const AUTH_PREFIXES = ['/login', '/signup'];

export default function ClientAppLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const noShell = AUTH_PREFIXES.some((p) => pathname?.startsWith(p));

  if (noShell) {
    return (
      <MeasurementPreferencesProvider>{children}</MeasurementPreferencesProvider>
    );
  }

  return (
    <MeasurementPreferencesProvider>
      <AppShell>{children}</AppShell>
    </MeasurementPreferencesProvider>
  );
}
