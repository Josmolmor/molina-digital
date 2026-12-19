import { fetchLinkPreview, getItem, updateItem } from '@/lib/stash';
import { parseYouTube, youTubeThumbnail } from '@/lib/youtube';

import { DEAD_FOR, imageResponse, loadImage, notFound } from '../proxy';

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

    return imageResponse(image);
  } catch {
    // Dead hosts and timeouts: the card shows its placeholder
    return notFound();
  }
}
