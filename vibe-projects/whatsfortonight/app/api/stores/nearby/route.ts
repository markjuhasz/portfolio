import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getSessionUser } from '@/lib/auth/session';
import { distanceMeters } from '@/lib/geo/haversine';

export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const lat = parseFloat(searchParams.get('lat') || '');
    const lng = parseFloat(searchParams.get('lng') || '');
    const limit = Math.min(
      20,
      Math.max(1, parseInt(searchParams.get('limit') || '10', 10) || 10)
    );

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return NextResponse.json(
        { error: 'lat and lng query params are required' },
        { status: 400 }
      );
    }

    const rows = (await sql`
      SELECT id, name, slug, chain, lat, lng
      FROM public.stores
      WHERE slug IS DISTINCT FROM 'generic'
        AND chain IS NOT NULL
      ORDER BY name ASC
    `) as {
      id: string;
      name: string;
      slug: string | null;
      chain: string | null;
      lat: number;
      lng: number;
    }[];

    const withDistance = rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      chain: r.chain,
      lat: r.lat,
      lng: r.lng,
      distance_m: Math.round(distanceMeters(lat, lng, r.lat, r.lng)),
    }));

    withDistance.sort((a, b) => a.distance_m - b.distance_m);

    return NextResponse.json({
      stores: withDistance.slice(0, limit),
      nearest: withDistance.slice(0, 3),
    });
  } catch (e) {
    console.error('stores/nearby:', e);
    return NextResponse.json(
      { error: 'Failed to load stores' },
      { status: 500 }
    );
  }
}
