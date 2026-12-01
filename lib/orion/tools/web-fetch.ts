/**
 * Lightweight URL fetch for ResearchAgent.
 * Production constraints: timeout, size cap, text-only extraction.
 */

import { assertPublicUrl } from './url-guard';

const FETCH_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 3;
const MAX_BYTES = 400_000; // ~400KB
const MAX_TEXT_CHARS = 12_000;

export interface WebFetchResult {
  url: string;
  ok: boolean;
  title?: string;
  text?: string;
  error?: string;
  truncated?: boolean;
}

const URL_RE = /https?:\/\/[^\s<>"')\]]+/gi;

export function extractUrls(text: string, limit = 3): string[] {
  const matches = text.match(URL_RE) || [];
  const cleaned = matches.map((u) => u.replace(/[.,;:!?)]+$/, ''));
  return Array.from(new Set(cleaned)).slice(0, limit);
}

function stripHtml(html: string): { title?: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch?.[1]?.replace(/\s+/g, ' ').trim();

  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

  return { title, text };
}

/** Read the body but stop (instead of buffering everything) once it exceeds maxBytes. */
async function readCapped(res: Response, maxBytes: number): Promise<Uint8Array | null> {
  if (!res.body) return new Uint8Array();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function fetchUrlText(url: string): Promise<WebFetchResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    // Follow redirects by hand so every hop is re-checked against the SSRF guard.
    let current = (await assertPublicUrl(url)).toString();
    let res: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      res = await fetch(current, {
        signal: controller.signal,
        redirect: 'manual',
        headers: {
          'User-Agent': 'OrionResearchBot/1.0 (+https://github.com/advay77/Orion-V2)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        },
      });
      const location = res.headers.get('location');
      if (res.status < 300 || res.status >= 400 || !location) break;
      await res.body?.cancel();
      if (hop === MAX_REDIRECTS) return { url, ok: false, error: 'Too many redirects' };
      current = (await assertPublicUrl(new URL(location, current).toString())).toString();
    }
    if (!res) return { url, ok: false, error: 'No response' };

    if (!res.ok) {
      return { url, ok: false, error: `HTTP ${res.status}` };
    }

    const contentType = res.headers.get('content-type') || '';
    if (
      contentType &&
      !contentType.includes('text/') &&
      !contentType.includes('json') &&
      !contentType.includes('xml') &&
      !contentType.includes('html')
    ) {
      return { url, ok: false, error: `Unsupported content-type: ${contentType}` };
    }

    const buf = await readCapped(res, MAX_BYTES);
    if (!buf) {
      return { url, ok: false, error: `Response too large (over ${MAX_BYTES} bytes)` };
    }

    const raw = new TextDecoder('utf-8', { fatal: false }).decode(buf);
    const { title, text } = contentType.includes('html') || raw.includes('<html')
      ? stripHtml(raw)
      : { text: raw.trim() };

    if (!text) {
      return { url, ok: false, error: 'Empty body after extraction' };
    }

    const truncated = text.length > MAX_TEXT_CHARS;
    return {
      url,
      ok: true,
      title,
      text: truncated ? text.slice(0, MAX_TEXT_CHARS) : text,
      truncated,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Fetch timed out'
          : err.message
        : 'Fetch failed';
    return { url, ok: false, error: message };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchUrlsFromText(source: string): Promise<{
  urls: string[];
  results: WebFetchResult[];
  sourcesBlock: string;
}> {
  const urls = extractUrls(source);
  if (urls.length === 0) {
    return {
      urls: [],
      results: [],
      sourcesBlock: 'No live URLs found in the objective. Analysis is model-only (no live sources).',
    };
  }

  const results = await Promise.all(urls.map((u) => fetchUrlText(u)));
  const ok = results.filter((r) => r.ok);

  if (ok.length === 0) {
    return {
      urls,
      results,
      sourcesBlock: `Attempted live fetch for: ${urls.join(', ')}\nAll fetches failed. Analysis is model-only.\nErrors: ${results
        .map((r) => `${r.url}: ${r.error}`)
        .join('; ')}`,
    };
  }

  const sourcesBlock = ok
    .map(
      (r, i) =>
        `### Source ${i + 1}: ${r.title || r.url}\nURL: ${r.url}${r.truncated ? ' (truncated)' : ''}\n${r.text}`,
    )
    .join('\n\n');

  return { urls, results, sourcesBlock };
}
