'use client';

import { useState, type ReactNode } from 'react';

import { Play } from '@/components/ui/icons/play';
import { youTubeEmbedUrl, type YouTubeVideo } from '@/lib/youtube';

import { cardImage } from './image-url';

/*
 * Thumbnail first, iframe on demand: each YouTube embed is ~1MB of script,
 * which a wall of cards can't afford. The click is a user gesture, so the
 * swapped-in player is allowed to autoplay.
 */
export function YouTubePlayer({
  video,
  title,
  thumbnail,
  overlay,
}: {
  video: YouTubeVideo;
  title: string;
  /* /api/stash/preview/{id}: the thumbnail, through our proxy */
  thumbnail: string;
  /* Shown over the thumbnail only: it would get in the way of the video */
  overlay?: ReactNode;
}) {
  const [playing, setPlaying] = useState(false);

  return (
    <div className="relative aspect-video w-full bg-black">
      {playing ? (
        <iframe
          src={youTubeEmbedUrl(video)}
          title={title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          className="absolute inset-0 size-full"
        />
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          aria-label={`Play ${title}`}
          // The ring is drawn by the card around it, on its rounded edge (see StashCard)
          data-card-ring
          className="group/play absolute inset-0 grid place-items-center focus-visible:outline-none"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- sized by cardImage */}
          <img
            {...cardImage(thumbnail)}
            alt=""
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover"
          />
          {/* Fixed dark disc: it sits on arbitrary thumbnails, so it can't follow the theme */}
          <span className="relative grid size-12 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm saturate-120 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-safe:group-hover/play:scale-105 motion-safe:group-active/play:scale-[0.97] motion-safe:group-active/play:duration-150">
            <Play aria-hidden className="size-5 translate-x-px" />
          </span>
        </button>
      )}
      {!playing && overlay}
    </div>
  );
}
