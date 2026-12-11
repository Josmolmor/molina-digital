'use client';

import { useState, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

import { cardImage } from './image-url';

/*
 * A link's preview image, through our proxy and resized for the card. If
 * it's gone for good (the proxy already tried the page's current one),
 * the card keeps the same box with a quiet placeholder: collapsing it
 * would shift the canvas. The ref check catches images that failed before
 * hydration, when onError had no listener yet.
 */
export function PreviewImage({
  src,
  overlay,
  placeholder,
}: {
  /* /api/stash/preview/{id} */
  src: string;
  /* Positioned over the image (e.g. tag chips) */
  overlay?: ReactNode;
  /* What the empty box says instead: the site, e.g. x.com */
  placeholder: string;
}) {
  const [failed, setFailed] = useState(false);
  // Fades in over the box once decoded; already cached ones are there at once
  const [loaded, setLoaded] = useState(false);

  return (
    <div className="relative bg-muted">
      {failed ? (
        <div className="grid aspect-1200/630 w-full place-items-center bg-muted">
          <span className="font-mono text-xs text-muted-foreground">
            {placeholder}
          </span>
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- sized by cardImage
        <img
          {...cardImage(src)}
          ref={(img) => {
            if (!img?.complete) return;
            if (img.naturalWidth === 0) setFailed(true);
            else setLoaded(true);
          }}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={cn(
            'aspect-1200/630 w-full object-cover transition-opacity duration-200 ease-out motion-reduce:transition-none',
            loaded ? 'opacity-100' : 'opacity-0',
          )}
        />
      )}
      {overlay}
    </div>
  );
}
