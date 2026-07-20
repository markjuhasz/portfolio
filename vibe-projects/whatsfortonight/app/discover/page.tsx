import { redirect } from 'next/navigation';

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Legacy `/discover` → `/browse/discovery` (query preserved). */
export default async function LegacyDiscoverRedirect({ searchParams }: Props) {
  const sp = await searchParams;
  const q = new URLSearchParams();
  for (const [key, val] of Object.entries(sp)) {
    if (typeof val === 'string') q.set(key, val);
    else if (Array.isArray(val)) {
      for (const v of val) q.append(key, v);
    }
  }
  const suffix = q.toString();
  redirect(`/browse/discovery${suffix ? `?${suffix}` : ''}`);
}
