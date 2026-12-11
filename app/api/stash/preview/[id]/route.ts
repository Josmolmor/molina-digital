import {
  fetchLinkPreview,
  getItem,
  STASH_IMAGE_TYPES,
  updateItem,
} from '@/lib/stash';
import { parseYouTube, youTubeThumbnail } from '@/lib/youtube';

/* Under Vercel's 4.5MB response cap */
const MAX_BYTES = 4 * 1024 * 1024;
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 3;

/*
 * Link preview images, same-origin: WebGL (the Lens view) can't draw
 * cross-origin ones, and the image optimizer resizes them from here.
 * Looked up by stash id, never by URL, so this can't be used as an open
 * proxy.
 *
 * Some sites rotate their preview images: X's card images (card_img) stop
 * resolving after a while, though the post still has one at a new URL. So
 * when the stored image is gone, the page is read again and, if it now
 * points elsewhere, the item keeps the new image: it heals on first view.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id)) return notFound();

  try {
    const item = await getItem(id);
    if (item?.kind !== 'link') return notFound();
    const video = parseYouTube(item.url);
    const src = video ? youTubeThumbnail(video) : item.preview?.image;
    if (!src) return notFound();

    let image = await loadImage(src);

    // YouTube thumbnails don't move; anything else may have
    if (!image && !video) {
      const fresh = (await fetchLinkPreview(item.url))?.image;
      if (fresh && fresh !== src) {
        image = await loadImage(fresh);
        // Only the image: the title and description saved with it stay
        if (image)
          await updateItem(id, (current) =>
            current.kind === 'link'
              ? { ...current, preview: { ...current.preview, image: fresh } }
              : current,
          );
      }
    }

    // Still nothing: say so for an hour, so a dead link isn't re-read on every view
    if (!image) return notFound(DEAD_FOR);

    return new Response(image.body, {
      headers: {
        'Content-Type': image.type,
        'Cache-Control':
          'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    // Dead hosts and timeouts: the card shows its placeholder
    return notFound();
  }
}

/* A raster image under the size cap, read whole; null for anything else */
async function loadImage(src: string) {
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
const DEAD_FOR = 3600;

function notFound(cacheFor?: number) {
  return new Response('Not found', {
    status: 404,
    headers: cacheFor
      ? { 'Cache-Control': `public, max-age=${cacheFor}, s-maxage=${cacheFor}` }
      : undefined,
  });
}
