import {
  portfolioTimelineByCycle,
  portfolioTimelineCurrent,
  portfolioTimelineYear,
} from '~/shared/portfolio-demo';

function jsonResponse(data: unknown) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig();
  if (!config.public.portfolioDemo) return;

  const nativeFetch = globalThis.fetch.bind(globalThis);

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const path = raw.replace(/^https?:\/\/[^/]+/, '');

    if (path === '/api/timeline/current' || path.endsWith('/api/timeline/current')) {
      return jsonResponse(portfolioTimelineCurrent());
    }
    const cycleMatch = path.match(/\/api\/timeline\/([^/?]+)$/);
    if (cycleMatch && cycleMatch[1] !== 'current' && cycleMatch[1] !== 'current-year') {
      return jsonResponse(portfolioTimelineByCycle(cycleMatch[1]));
    }
    const yearMatch = path.match(/\/api\/timeline\/current-year\?year=(\d+)/);
    if (yearMatch) {
      return jsonResponse(portfolioTimelineYear(Number(yearMatch[1])));
    }
    if (path.startsWith('/api/polls/') && init?.method && init.method !== 'GET') {
      return jsonResponse({ ok: true });
    }

    return nativeFetch(input, init);
  };
});
