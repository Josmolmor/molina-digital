'use client';

import { useEffect, useRef, useState, type SyntheticEvent } from 'react';

import { X } from '@/components/ui/icons/x';

const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';
const ZOOM_MS = 320;
const FADE_MS = 150;

/*
 * A stashed photo that opens full size. The enlarged copy grows out of the
 * thumbnail (FLIP on a native modal <dialog>, so focus, Escape and the
 * inert page come for free) and shrinks back into it on close. Closing
 * mid-open reverses the running animation instead of jumping. Reduced
 * motion gets a plain fade.
 */
export function LightboxImage({
  src,
  alt,
  width,
  height,
}: {
  src: string;
  alt: string;
  width?: number;
  height?: number;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const thumbRef = useRef<HTMLImageElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const fullRef = useRef<HTMLImageElement>(null);
  const animations = useRef<Animation[]>([]);
  const closing = useRef(false);

  /* Transform that puts the full image exactly over the thumbnail */
  const thumbTransform = () => {
    const thumb = thumbRef.current!.getBoundingClientRect();
    const full = fullRef.current!.getBoundingClientRect();
    const dx = thumb.left + thumb.width / 2 - (full.left + full.width / 2);
    const dy = thumb.top + thumb.height / 2 - (full.top + full.height / 2);
    return `translate(${dx}px, ${dy}px) scale(${thumb.width / full.width})`;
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
    if (thumbRef.current) thumbRef.current.style.visibility = '';
    if (dialogRef.current?.open) dialogRef.current.close();
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };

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
      await full.decode().catch(() => {});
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
          : full.animate({ transform: [thumbTransform(), 'none'] }, options),
      ];
      if (!reduce) thumbRef.current!.style.visibility = 'hidden';
    })();

    return () => {
      cancelled = true;
    };
  }, [open]);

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
          : fullRef.current!.animate(
              { transform: ['none', thumbTransform()] },
              options,
            ),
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
        aria-label={alt ? `Enlarge image: ${alt}` : 'Enlarge image'}
        aria-haspopup="dialog"
        className="block w-full cursor-zoom-in outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- streamed from Telegram via our proxy */}
        <img
          ref={thumbRef}
          src={src}
          alt={alt}
          width={width}
          height={height}
          loading="lazy"
          decoding="async"
          className="h-auto w-full bg-muted"
        />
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
            className="absolute inset-0 bg-black/85 backdrop-blur-sm"
          />
          <div className="relative grid size-full place-items-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- streamed from Telegram via our proxy */}
            <img
              ref={fullRef}
              src={src}
              alt={alt}
              width={width}
              height={height}
              className="h-auto max-h-[calc(100dvh-2rem)] w-auto max-w-[calc(100vw-2rem)] cursor-zoom-out rounded-lg will-change-transform sm:max-h-[calc(100dvh-5rem)] sm:max-w-[calc(100vw-5rem)]"
            />
          </div>
          <button
            type="button"
            autoFocus
            onClick={(event) => {
              event.stopPropagation();
              close();
            }}
            aria-label="Close"
            className="absolute top-[calc(1rem+env(safe-area-inset-top))] right-4 grid size-10 place-items-center rounded-full bg-black/50 text-white backdrop-blur-sm transition-[background-color,scale] duration-150 ease-[ease] outline-none hover:bg-black/70 focus-visible:outline-2 focus-visible:outline-white active:scale-[0.97]"
          >
            <X className="size-4" />
          </button>
        </dialog>
      )}
    </>
  );
}
