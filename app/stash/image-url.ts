import { getImageProps } from 'next/image';

/*
 * Card images, resized by Next's image optimizer (WebP, cached). Sources are
 * always our own proxies (/api/stash/image, /api/stash/preview), so nothing
 * loads from third-party hosts and no remotePatterns are needed. Originals
 * run up to 4000px; a card is 220 to 400px wide (the timeline's column).
 */
const CARD_SIZES = '(max-width: 640px) 220px, 400px';

/* src, srcSet and sizes for a card's <img>: the browser picks the width */
export function cardImage(src: string) {
  const { props } = getImageProps({
    src,
    alt: '',
    // Only feeds the srcset; the element keeps its own size and aspect
    width: 640,
    height: 640,
    sizes: CARD_SIZES,
  });
  return { src: props.src, srcSet: props.srcSet, sizes: props.sizes };
}

/* One fixed width: for places that need a plain URL (WebGL textures, tiny thumbs) */
export const optimizedUrl = (src: string, width: 64 | 640) =>
  `/_next/image?url=${encodeURIComponent(src)}&w=${width}&q=75`;
