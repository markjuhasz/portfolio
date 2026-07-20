import { Suspense } from 'react';
import StoresClient from './stores-client';

function Fallback() {
  return (
    <div className="max-w-lg mx-auto animate-pulse space-y-4" aria-busy="true">
      <div className="h-10 w-48 rounded bg-black/[0.06]" />
      <div className="h-24 rounded-xl bg-black/[0.06]" />
    </div>
  );
}

export default function StoresPage() {
  return (
    <Suspense fallback={<Fallback />}>
      <StoresClient />
    </Suspense>
  );
}
