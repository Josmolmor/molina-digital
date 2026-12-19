import { STASH_IMAGE_TYPES } from '@/lib/stash';

/*
 * Fetching a remote image for the preview routes: public hosts only, under
 * the size cap, raster types only.
 */

/* Under Vercel's 4.5MB response cap */
const MAX_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

export function imageResponse(image: { body: Blob; type: string }) {
  return new Response(image.body, {
    headers: {
      'Content-Type': image.type,
      'Cache-Control':
        'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/* A raster image under the size cap, read whole; null for anything else */
export async function loadImage(src: string) {
  const response = await fetchPublic(src).catch(() => null);
  const type = response?.headers.get('content-type')?.split(';')[0] ?? '';
  if (!response?.ok || !response.body || !STASH_IMAGE_TYPES.has(type)) {
    await response?.body?.cancel();
    return null;
  }

  const chunks: BlobPart[] = [];
  let bytes = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value as BlobPart);
  }
  return { body: new Blob(chunks), type };
}

/*
 * The URL was picked by whoever runs the stashed page, so every hop has to
 * be a named public host: no IPs, no localhost, no odd ports.
 */
async function fetchPublic(src: string) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = new URL(src);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isPublic(url)) return null;
    const response = await fetch(url, { signal, redirect: 'manual' });
    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !location)
      return response;
    await response.body?.cancel();
    url = new URL(location, url);
  }
  return null;
}

function isPublic({ protocol, hostname, port }: URL) {
  const host = hostname.replace(/\.$/, '');
  return (
    (protocol === 'https:' || protocol === 'http:') &&
    !port &&
    /\.[a-z][a-z0-9-]*$/i.test(host) && // has a TLD, so not an IP or "localhost"
    !/\.(local|localhost|internal)$/i.test(host)
  );
}

/* Seconds a dead preview stays dead before it's tried again */
export const DEAD_FOR = 3600;

export function notFound(cacheFor?: number) {
  return new Response('Not found', {
    status: 404,
    headers: cacheFor
      ? { 'Cache-Control': `public, max-age=${cacheFor}, s-maxage=${cacheFor}` }
      : undefined,
  });
}
