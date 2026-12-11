'use client';

import { useEffect, useRef, useState, type SyntheticEvent } from 'react';

import { X } from '@/components/ui/icons/x';
import { cn } from '@/lib/utils';

import { useReducedMotion } from './canvas/hooks';
import { cardImage } from './image-url';

const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';
const ZOOM_MS = 320;
const FADE_MS = 150;
/* Open, the image keeps the cards' corners (rounded-2xl), so the zoom only scales */
const RADIUS = 16;
const AT_FULL: Keyframe = { transform: 'none', borderRadius: `${RADIUS}px` };
const FULL =
  'h-auto max-h-[calc(100dvh-2rem)] w-auto max-w-[calc(100vw-2rem)] rounded-2xl will-change-transform sm:max-h-[calc(100dvh-5rem)] sm:max-w-[calc(100vw-5rem)]';

/* Holds a video's box before its metadata loads, so the FLIP measures right */
const aspect = (width?: number, height?: number) =>
  width && height ? { aspectRatio: `${width} / ${height}` } : undefined;

/*
 * One download per GIF, shared by every copy on the canvas and the lightbox.
 * The canvas repeats cards to tile forever, and each <video> would otherwise
 * stream the file from Telegram on its own: dozens of requests for one GIF.
 */
const shared = new Map<string, Promise<string>>();
function sharedUrl(src: string) {
  let url = shared.get(src);
  if (!url) {
    url = fetch(src)
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.blob();
      })
      .then((blob) => URL.createObjectURL(blob))
      .catch(() => src); // Fall back to streaming it directly
    shared.set(src, url);
  }
  return url;
}

function useSharedSrc(src: string, enabled: boolean) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    sharedUrl(src).then((next) => alive && setUrl(next));
    return () => {
      alive = false;
    };
  }, [src, enabled]);
  return url;
}

/* Longest the zoom waits for a GIF's first frame before going without it */
const FRAME_WAIT_MS = 300;

/*
 * The video equivalent of img.decode(): resolves once a frame can be shown,
 * or after FRAME_WAIT_MS. A slow stream then fills in a dark placeholder
 * already at its final size, instead of the lightbox opening on nothing.
 */
function firstFrame(video: HTMLVideoElement) {
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA)
    return Promise.resolve();
  return new Promise<void>((resolve) => {
    video.addEventListener('loadeddata', () => resolve(), { once: true });
    video.addEventListener('error', () => resolve(), { once: true });
    setTimeout(resolve, FRAME_WAIT_MS);
  });
}

/*
 * Puts the lightbox copy on the thumbnail's frame, so opening continues the
 * loop instead of restarting it. Bounded like firstFrame: a slow stream
 * starts from the top rather than holding the lightbox closed.
 */
function seekTo(video: HTMLVideoElement, time: number) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, FRAME_WAIT_MS);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    const seek = () => {
      if (Math.abs(video.currentTime - time) < 0.05) return done();
      video.addEventListener('seeked', done, { once: true });
      video.currentTime = time;
    };
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) seek();
    else video.addEventListener('loadedmetadata', seek, { once: true });
  });
}

/*
 * Before its metadata loads a video has no size of its own, so it gets one:
 * as wide as fits the screen at its aspect ratio
 */
const fullVideoSize = (width?: number, height?: number) =>
  width && height
    ? {
        aspectRatio: `${width} / ${height}`,
        width: `min(calc(100vw - 4rem), calc((100dvh - 10rem) * ${width / height}))`,
      }
    : undefined;

/*
 * A stashed photo or GIF that opens full size. The enlarged copy grows out
 * of the thumbnail (FLIP on a native modal <dialog>, so focus, Escape and
 * the inert page come for free) and shrinks back into it on close. Closing
 * mid-open reverses the running animation instead of jumping. Reduced
 * motion gets a plain fade.
 *
 * GIFs are what Telegram stores: silent MP4 loops. The thumbnail loops while
 * on screen. For reduced motion it rests on its first frame, and playing is
 * a choice made in the lightbox, which opens paused, with controls.
 */
export function LightboxImage({
  src,
  alt,
  width,
  height,
  video = false,
}: {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  video?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();
  const videoSrc = useSharedSrc(src, video);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const thumbRef = useRef<HTMLImageElement & HTMLVideoElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const fullRef = useRef<HTMLImageElement & HTMLVideoElement>(null);
  const animations = useRef<Animation[]>([]);
  const closing = useRef(false);

  /*
   * The keyframe that puts the full image exactly over the thumbnail, corners
   * included. The card clips the thumbnail to its own radius, at the corners
   * it touches (an image above a caption has square bottom ones). Scaling
   * shrinks a radius with it, so it starts divided by the scale: on screen
   * it matches the card, then grows into the open image's own.
   */
  const atThumb = (): Keyframe => {
    const thumbEl = thumbRef.current!;
    const thumb = thumbEl.getBoundingClientRect();
    const full = fullRef.current!.getBoundingClientRect();
    const scale = thumb.width / full.width;
    const dx = thumb.left + thumb.width / 2 - (full.left + full.width / 2);
    const dy = thumb.top + thumb.height / 2 - (full.top + full.height / 2);

    const card = thumbEl.closest('figure, article');
    const box = card?.getBoundingClientRect();
    const r = card ? parseFloat(getComputedStyle(card).borderTopLeftRadius) : 0;
    const top = !!box && thumb.top - box.top < 1;
    const bottom = !!box && box.bottom - thumb.bottom < 1;
    const corner = (on: boolean) => `${on ? r / scale : 0}px`;

    return {
      transform: `translate(${dx}px, ${dy}px) scale(${scale})`,
      borderRadius: [top, top, bottom, bottom].map(corner).join(' '),
    };
  };

  const reducedMotion = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const cancelAnimations = () => {
    animations.current.forEach((animation) => animation.cancel());
    animations.current = [];
  };

  /* Idempotent: runs after the close animation, or if the dialog closed natively */
  const finish = () => {
    cancelAnimations();
    closing.current = false;
    // The thumbnail picks the loop up where the lightbox leaves it
    const thumb = thumbRef.current;
    const full = fullRef.current;
    if (video && thumb && full) {
      thumb.currentTime = full.currentTime;
      if (!full.paused && !reduced) thumb.play().catch(() => {});
    }
    if (thumb) thumb.style.visibility = '';
    if (dialogRef.current?.open) dialogRef.current.close();
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };

  /* GIF thumbnails play only while on screen, and never on their own for reduced motion */
  useEffect(() => {
    const thumb = thumbRef.current;
    if (!video || !thumb) return;
    if (reduced) {
      thumb.pause();
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      // play() rejects if the browser blocks it; the first frame is fine then
      if (entry.isIntersecting) thumb.play().catch(() => {});
      else thumb.pause();
    });
    observer.observe(thumb);
    return () => observer.disconnect();
  }, [video, reduced, videoSrc]);

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current!;
    const full = fullRef.current!;
    const backdrop = backdropRef.current!;
    let cancelled = false;

    dialog.showModal();
    full.style.opacity = '0';

    (async () => {
      // Same URL as the thumbnail, so this is usually instant from cache
      await (
        video
          ? seekTo(full, thumbRef.current!.currentTime).then(() =>
              firstFrame(full),
            )
          : full.decode()
      ).catch(() => {});
      if (cancelled || closing.current) return;
      full.style.opacity = '';

      const reduce = reducedMotion();
      const options: KeyframeAnimationOptions = {
        duration: reduce ? FADE_MS : ZOOM_MS,
        easing: EASE,
        fill: 'both',
      };

      animations.current = [
        backdrop.animate({ opacity: [0, 1] }, options),
        reduce
          ? full.animate({ opacity: [0, 1] }, options)
          : full.animate([atThumb(), AT_FULL], options),
      ];
      if (!reduce) thumbRef.current!.style.visibility = 'hidden';
      // One copy plays at a time; the hidden one waits to take over on close
      if (video) thumbRef.current!.pause();
    })();

    return () => {
      cancelled = true;
    };
  }, [open, video]);

  const close = () => {
    if (closing.current) return;
    closing.current = true;

    const running = animations.current;
    if (running.length && running.every((a) => a.playState === 'running')) {
      // Interrupted while opening: play the same motion backwards from here
      running.forEach((animation) => animation.reverse());
    } else {
      cancelAnimations();
      const reduce = reducedMotion();
      const options: KeyframeAnimationOptions = {
        duration: reduce ? FADE_MS : ZOOM_MS * 0.8,
        easing: EASE,
        fill: 'forwards',
      };
      animations.current = [
        backdropRef.current!.animate({ opacity: [1, 0] }, options),
        reduce
          ? fullRef.current!.animate({ opacity: [1, 0] }, options)
          : fullRef.current!.animate([AT_FULL, atThumb()], options),
      ];
    }

    Promise.all(animations.current.map((a) => a.finished)).then(
      finish,
      () => {}, // cancelled: a native close already cleaned up
    );
  };

  const onCancel = (event: SyntheticEvent) => {
    event.preventDefault();
    close();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={
          video
            ? alt && alt !== 'GIF'
              ? `Enlarge GIF: ${alt}`
              : 'Enlarge GIF'
            : alt
              ? `Enlarge image: ${alt}`
              : 'Enlarge image'
        }
        aria-haspopup="dialog"
        // The ring is drawn by the card around it, on its rounded edge (see StashCard)
        data-card-ring
        className="block w-full cursor-zoom-in focus-visible:outline-none"
      >
        {video ? (
          <video
            ref={thumbRef}
            /* #t nudges Safari into painting the first frame before playback */
            src={videoSrc && `${videoSrc}#t=0.001`}
            aria-hidden
            width={width}
            height={height}
            muted
            loop
            playsInline
            preload="metadata"
            className="h-auto w-full bg-muted"
            style={aspect(width, height)}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- streamed from Telegram via our proxy
          <img
            ref={thumbRef}
            // A resized copy for the card; the lightbox opens the original
            {...cardImage(src)}
            alt={alt}
            width={width}
            height={height}
            loading="lazy"
            decoding="async"
            className="h-auto w-full bg-muted"
          />
        )}
      </button>

      {open && (
        <dialog
          ref={dialogRef}
          aria-label={alt || 'Image'}
          onCancel={onCancel}
          onClose={finish}
          onClick={close}
          data-lightbox
          className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 backdrop:bg-transparent"
        >
          {/* Fixed dark scrim: the photo decides the colors, not the theme */}
          <div
            ref={backdropRef}
            className="absolute inset-0 bg-black/85 backdrop-blur-sm saturate-120"
          />
          <div className="relative grid size-full place-items-center">
            {video ? (
              <video
                ref={fullRef}
                src={videoSrc ?? src}
                aria-label={alt}
                width={width}
                height={height}
                muted
                loop
                playsInline
                autoPlay={!reduced}
                controls={reduced}
                // With controls, a click is for them, not for closing
                onClick={
                  reduced ? (event) => event.stopPropagation() : undefined
                }
                className={cn(FULL, 'bg-black', !reduced && 'cursor-zoom-out')}
                style={fullVideoSize(width, height)}
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- streamed from Telegram via our proxy
              <img
                ref={fullRef}
                src={src}
                alt={alt}
                width={width}
                height={height}
                className={cn(FULL, 'cursor-zoom-out')}
              />
            )}
          </div>
          <button
            type="button"
            autoFocus
            onClick={(event) => {
              event.stopPropagation();
              close();
            }}
            aria-label="Close"
            className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-4 grid size-10 place-items-center rounded-full bg-black/50 text-white backdrop-blur-sm saturate-120 transition-[background-color,scale] duration-150 ease-[ease] hover:bg-black/70 focus-visible:outline-2 focus-visible:outline-white active:scale-[0.97]"
          >
            <X className="size-4" />
          </button>
        </dialog>
      )}
    </>
  );
}
