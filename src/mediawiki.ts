/**
 * Read-only MediaWiki API calls to English Wikipedia: `maxlag=5`, a
 * User-Agent with a contact URL, retries on 429 / 5xx / maxlag.
 */
import type { CircuitInfo } from './types.ts';

const API = 'https://en.wikipedia.org/w/api.php';
const USER_AGENT =
  'TracingInsightsCircuitContracts/1.0 (https://github.com/TracingInsights/circuit-contracts)';
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const ATTEMPTS = 4;

async function api<T>(params: Record<string, string>): Promise<T> {
  const url = `${API}?${new URLSearchParams({
    format: 'json',
    formatversion: '2',
    maxlag: '5',
    ...params
  })}`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(60_000)
    });
    const json = res.ok
      ? ((await res.json()) as T & { error?: { code?: string; info?: string } })
      : null;
    const retry = json ? json.error?.code === 'maxlag' : RETRYABLE.has(res.status);
    if (retry && attempt < ATTEMPTS) {
      const after = Number(res.headers.get('retry-after')) || 5 * attempt;
      await Bun.sleep(after * 1000);
      continue;
    }
    if (!json) throw new Error(`HTTP ${res.status} from ${API}`);
    if (json.error) throw new Error(`MediaWiki error ${json.error.code}: ${json.error.info}`);
    return json;
  }
}

interface Page {
  title: string;
  missing?: boolean;
  revisions?: { revid: number; slots: { main: { content: string } } }[];
  coordinates?: { lat: number; lon: number; primary?: boolean }[];
  extract?: string;
}
type QueryResponse = { query?: { pages?: Page[] } };

/** The article's latest revision: id and wikitext. */
export async function fetchArticle(title: string): Promise<{ revid: number; wikitext: string }> {
  const json = await api<QueryResponse>({
    action: 'query',
    prop: 'revisions',
    rvprop: 'ids|content',
    rvslots: 'main',
    redirects: '1',
    titles: title
  });
  const rev = json.query?.pages?.[0]?.revisions?.[0];
  if (!rev) throw new Error(`No revision of "${title}" in the answer.`);
  return { revid: rev.revid, wikitext: rev.slots.main.content };
}

/**
 * A circuit article's primary coordinates (GeoData) and whether its lead
 * calls it a street circuit. Only called for a new deal or a move.
 */
export async function lookupCircuit(title: string): Promise<CircuitInfo | null> {
  const json = await api<QueryResponse>({
    action: 'query',
    prop: 'coordinates|extracts',
    coprimary: 'primary',
    exintro: '1',
    explaintext: '1',
    redirects: '1',
    titles: title
  });
  const page = json.query?.pages?.[0];
  const point = page?.coordinates?.[0];
  if (!page || page.missing || !point) return null;
  const round = (n: number) => Math.round(n * 1e4) / 1e4;
  return {
    lat: round(point.lat),
    lng: round(point.lon),
    type: /\bstreet (?:circuit|track|race)|\bcity (?:circuit|track)/i.test(page.extract ?? '')
      ? 'Street'
      : 'Permanent'
  };
}
