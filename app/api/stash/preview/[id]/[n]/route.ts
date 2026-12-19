import { getItem } from '@/lib/stash';

import { DEAD_FOR, imageResponse, loadImage, notFound } from '../../proxy';

/*
 * One photo of a post's carousel (preview.media[n]), same-origin for the
 * same reasons as the preview itself. Looked up by id and index, never by
 * URL. These are X's fixed media URLs: nothing to heal.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; n: string }> },
) {
  const { id, n } = await params;
  const itemId = Number(id);
  const index = Number(n);
  if (!Number.isSafeInteger(itemId) || !Number.isSafeInteger(index))
    return notFound();

  try {
    const item = await getItem(itemId);
    const photo =
      item?.kind === 'link' ? item.preview?.media?.[index] : undefined;
    if (!photo) return notFound();

    const image = await loadImage(photo.url);
    return image ? imageResponse(image) : notFound(DEAD_FOR);
  } catch {
    return notFound();
  }
}
