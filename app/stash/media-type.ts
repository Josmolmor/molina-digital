import { isAnimation, type StashItem } from '@/lib/stash';
import { parseYouTube } from '@/lib/youtube';

/* In the order the filter bar shows them */
export const MEDIA_TYPES = {
  link: 'Links',
  image: 'Images',
  gif: 'GIFs',
  video: 'Videos',
  tweet: 'Tweets',
  note: 'Notes',
} as const;

export type MediaType = keyof typeof MEDIA_TYPES;

export function isMediaType(value: unknown): value is MediaType {
  return typeof value === 'string' && Object.hasOwn(MEDIA_TYPES, value);
}

/* A post, not a profile: x.com/<user>/status/<id> */
function isTweet(url: string) {
  try {
    const { hostname, pathname } = new URL(url);
    return (
      /^(www\.|mobile\.)?(x|twitter)\.com$/.test(hostname) &&
      /\/status\/\d+/.test(pathname)
    );
  } catch {
    return false;
  }
}

export function mediaType(item: StashItem): MediaType {
  switch (item.kind) {
    case 'text':
      return 'note';
    case 'image':
      return isAnimation(item.mimeType) || item.mimeType === 'image/gif'
        ? 'gif'
        : 'image';
    case 'link':
      if (parseYouTube(item.url)) return 'video';
      return isTweet(item.url) ? 'tweet' : 'link';
  }
}
