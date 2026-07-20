'use client';

import Link from 'next/link';

interface ExpiringAlertProps {
  count: number;
}

export default function ExpiringAlert({ count }: ExpiringAlertProps) {
  if (count < 1) return null;

  return (
    <div
      className="mb-4 rounded-lg border-2 border-amber-400 bg-amber-50 px-4 py-3 text-amber-950 shadow-sm"
      role="status"
    >
      <p className="font-semibold">
        {count} item{count === 1 ? '' : 's'} expiring within a week
      </p>
      <p className="text-sm text-amber-900/90 mt-1">
        Use them soon or check dates on your cards below.
      </p>
      <Link
        href="#pantry-items"
        className="mt-2 inline-block text-sm font-medium text-amber-900 underline underline-offset-2"
      >
        Jump to list
      </Link>
    </div>
  );
}
