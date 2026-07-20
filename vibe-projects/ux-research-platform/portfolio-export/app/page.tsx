'use client';

import { useMemo, useState } from 'react';

const STUDIES = [
  {
    name: 'Checkout drop-off interviews',
    status: 'active',
    area: 'Commerce',
    method: 'Interview',
  },
  {
    name: 'Onboarding diary study',
    status: 'active',
    area: 'Growth',
    method: 'Diary',
  },
  {
    name: 'Search usability test',
    status: 'paused',
    area: 'Platform',
    method: 'Usability',
  },
  {
    name: 'Support ticket analysis',
    status: 'active',
    area: 'Support',
    method: 'Analysis',
  },
  {
    name: 'Pricing page debrief',
    status: 'complete',
    area: 'Commerce',
    method: 'Survey',
  },
];

const METHODS = ['All', 'Interview', 'Diary', 'Usability', 'Analysis', 'Survey'];

export default function DemoPage() {
  const [query, setQuery] = useState('');
  const [method, setMethod] = useState('All');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return STUDIES.filter((s) => {
      if (method !== 'All' && s.method !== method) return false;
      if (!q) return true;
      return `${s.name} ${s.area} ${s.method}`.toLowerCase().includes(q);
    });
  }, [query, method]);

  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '1.5rem 1.25rem 2rem' }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 0.25rem' }}>Research projects</h1>
      <p style={{ margin: '0 0 1.25rem', color: 'var(--muted)', fontSize: 14 }}>
        Search past studies — synthetic demo data
      </p>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search by title, method, or area…"
        style={{
          width: '100%',
          minHeight: 44,
          padding: '0.625rem 0.875rem',
          marginBottom: 12,
          borderRadius: 10,
          border: '1px solid var(--border)',
          background: 'var(--card)',
          fontSize: 15,
        }}
      />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        {METHODS.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMethod(m)}
            style={{
              padding: '0.375rem 0.75rem',
              borderRadius: 999,
              border: '1px solid var(--border)',
              background: method === m ? 'var(--primary)' : 'var(--card)',
              color: method === m ? '#fff' : 'var(--muted)',
              fontSize: 13,
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            {m}
          </button>
        ))}
      </div>
      <p style={{ fontSize: 12, color: 'var(--muted)', margin: '0 0 12px', fontFamily: 'monospace' }}>
        {filtered.length} project{filtered.length === 1 ? '' : 's'}
      </p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {filtered.map((s) => (
          <li
            key={s.name}
            style={{
              padding: '1rem 1.125rem',
              background: 'var(--card)',
              border: '1px solid var(--border)',
              borderRadius: 12,
            }}
          >
            <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>{s.name}</div>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              {s.method} · {s.area} · {s.status}
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
