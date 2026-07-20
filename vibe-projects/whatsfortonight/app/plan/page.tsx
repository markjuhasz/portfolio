import { Suspense } from 'react';
import PlanClient from './plan-client';

function PlanFallback() {
  return (
    <div className="max-w-6xl mx-auto animate-pulse space-y-6" aria-busy="true">
      <div className="h-10 w-48 rounded bg-black/[0.06]" />
      <div className="h-24 rounded-xl bg-black/[0.06]" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-48 rounded-xl bg-black/[0.06]" />
        <div className="h-48 rounded-xl bg-black/[0.06]" />
        <div className="h-48 rounded-xl bg-black/[0.06]" />
      </div>
    </div>
  );
}

export default function PlanPage() {
  return (
    <Suspense fallback={<PlanFallback />}>
      <PlanClient />
    </Suspense>
  );
}
