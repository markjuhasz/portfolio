'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/shell/PageHeader';
import {
  getSelectedStore,
  setSelectedStore,
  type SelectedStorePreference,
} from '@/lib/app-preferences';

type NearbyStore = {
  id: string;
  name: string;
  chain: string | null;
  distance_m: number;
  lat: number;
  lng: number;
};

const BUDAPEST_CENTER = { lat: 47.4979, lng: 19.0402 };

export default function StoresClient() {
  const [nearby, setNearby] = useState<NearbyStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [prefs, setPrefs] = useState<SelectedStorePreference | null>(null);

  useEffect(() => {
    setPrefs(getSelectedStore());
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function run() {
      setLoading(true);
      let lat = BUDAPEST_CENTER.lat;
      let lng = BUDAPEST_CENTER.lng;
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        await new Promise<void>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (p) => {
              lat = p.coords.latitude;
              lng = p.coords.longitude;
              resolve();
            },
            () => resolve(),
            { maximumAge: 120_000, timeout: 6000 }
          );
        });
      }
      try {
        const res = await fetch(
          `/api/stores/nearby?lat=${lat}&lng=${lng}&limit=12`,
          { credentials: 'include' }
        );
        if (!res.ok) throw new Error('failed');
        const data = await res.json();
        if (!cancelled) {
          setNearby((data.stores || []) as NearbyStore[]);
        }
      } catch {
        if (!cancelled) setNearby([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  const setDefault = (s: NearbyStore) => {
    const p = prefs ?? getSelectedStore();
    const next: SelectedStorePreference = {
      ...p,
      storeId: s.id,
      chainId: `${s.chain ?? 'store'}-hu`,
      label: s.name.split(' ')[0] || s.name,
    };
    setSelectedStore(next);
    setPrefs(next);
  };

  const nearest3 = nearby.slice(0, 3);

  return (
    <div className="max-w-lg mx-auto">
      <PageHeader
        title="Stores"
        description="Nearest Budapest chains by distance. Your default is used for shopping and recipe availability."
        action={
          <div className="flex flex-wrap gap-3 justify-end">
            <Link
              href="/shopping/list"
              className="text-sm font-medium text-botanical hover:underline"
            >
              Shopping list
            </Link>
            <Link
              href="/shopping/shop"
              className="text-sm font-medium text-botanical hover:underline"
            >
              Shop
            </Link>
          </div>
        }
      />

      {loading ? (
        <p className="text-sm text-ink-muted">Finding stores…</p>
      ) : nearby.length === 0 ? (
        <p className="text-sm text-ink-muted border border-border-subtle rounded-lg px-4 py-3">
          No stores found. Apply migration 012 and ensure you are signed in.
        </p>
      ) : (
        <ul className="space-y-3" aria-label="Nearby stores">
          {nearby.map((s) => {
            const mapHref = `https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lng}#map=16/${s.lat}/${s.lng}`;
            const isDefault = prefs?.storeId === s.id;
            return (
              <li
                key={s.id}
                className="rounded-xl border border-border-subtle bg-white p-4 flex flex-col gap-2"
              >
                <div className="flex justify-between gap-2 min-w-0">
                  <div>
                    <p className="font-semibold text-ink">{s.name}</p>
                    <p className="text-xs text-ink-muted capitalize">
                      {s.chain ?? 'store'} ·{' '}
                      {(s.distance_m / 1000).toFixed(1)} km
                    </p>
                  </div>
                  <a
                    href={mapHref}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-medium text-botanical shrink-0 hover:underline"
                  >
                    Map
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => setDefault(s)}
                  className={`self-start rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isDefault
                      ? 'bg-botanical text-white'
                      : 'border border-border-subtle text-ink hover:bg-black/[0.04]'
                  }`}
                >
                  {isDefault ? 'Default store' : 'Set as default'}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {nearest3.length > 0 ? (
        <p className="mt-6 text-xs text-ink-muted">
          Top 3 nearest:{' '}
          {nearest3.map((s) => s.name).join(' · ')}. Health scores for your
          basket come from product Nutri-Scores at checkout time in Shop.
        </p>
      ) : null}
    </div>
  );
}
