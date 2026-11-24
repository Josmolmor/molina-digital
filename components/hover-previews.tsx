'use client';

import Image from 'next/image';
import {
  AnimatePresence,
  arc,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  useVelocity,
} from 'motion/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

const FINE_HOVER_QUERY = '(hover: hover) and (pointer: fine)';
/* The preview's box, in CSS px; keep in sync with the classes below. */
const WIDTH = 288;
const HEIGHT = 180;
const CURSOR_GAP = 24;
const VIEWPORT_GUTTER = 12;
/* Horizontal speed (px/s) at which the preview reaches its steepest tilt. */
const TILT_SPEED = 2400;
const MAX_TILT = 8;
const PERSPECTIVE = 750;
const EASE_OUT_EXPO = [0.19, 1, 0.22, 1] as const; // --ease-out-expo
const EASE_OUT_QUINT = [0.23, 1, 0.32, 1] as const; // --ease-out-quint
const ENTER_DURATION = 0.44;
const EXIT_DURATION = 0.28;
const ENTER_DELAY = 0.05; // Long enough that sweeping across the list doesn't flash
const REDUCED_DURATION = 0.15;
const ARC_STRENGTH = 0.85;
const ARC_PEAK = 0.45;
const ARC_ROTATE = 0.45;

/*
 * A list whose rows show an image above the cursor while hovered (flipping
 * below when near the top edge of the viewport). Rows opt in with
 * `data-preview="<image src>"`, so they can stay server-rendered links: this
 * only listens for the pointer on the wrapper.
 *
 * The preview rises out from behind the hovered row along an origin-aware 3D
 * arc and folds back behind the row on exit; one preview is shared by the
 * whole list, so moving from row to row swaps the image instead of closing
 * and reopening.
 *
 * Decorative and pointer-only: the rows already say where they lead, so
 * there is nothing here for touch, keyboard or screen readers to miss.
 */
export function HoverPreviews({
  images,
  className,
  children,
}: {
  /* Every image a row may ask for; loaded once the list is first hovered. */
  images: string[];
  className?: string;
  children: ReactNode;
}) {
  const [active, setActive] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const [placement, setPlacement] = useState<'top' | 'bottom'>('top');
  // Horizontal arc side: `1` arcs out from behind-left; `-1` arcs out from behind-right (based on cursor position in row).
  const [arcX, setArcX] = useState<1 | -1>(1);
  const activeRef = useRef<string | null>(null);
  const placementRef = useRef<'top' | 'bottom'>('top');
  const arcXRef = useRef<1 | -1>(1);
  const isMountedRef = useRef(false);
  const armedRef = useRef(false);
  const fineHoverQueryRef = useRef<MediaQueryList | null>(null);
  const reducedMotion = useReducedMotion();
  // Tracks where the cursor sits horizontally relative to the card (0.15..0.85) without re-rendering
  const anchorX = useMotionValue(0.5);
  const targetX = useMotionValue(0);
  const targetY = useMotionValue(0);
  const x = useSpring(targetX, { stiffness: 500, damping: 40, mass: 0.6 });
  const y = useSpring(targetY, { stiffness: 500, damping: 40, mass: 0.6 });
  /* Pivots on the edge facing the cursor (bottom when above, top when flipped
   * below) so the free edge trails behind horizontal travel. */
  const xVelocity = useVelocity(x);
  const lean = useTransform(xVelocity, (speed) => {
    const amount = Math.max(-1, Math.min(1, speed / TILT_SPEED));
    const sign = placementRef.current === 'top' ? -1 : 1;
    return sign * amount * MAX_TILT;
  });
  const rotate = useSpring(lean, { stiffness: 300, damping: 18, mass: 0.5 });

  function show(src: string | null) {
    activeRef.current = src;
    setActive(src);
  }

  /* The preview is fixed to the cursor; once the page scrolls, the row under
   * it has changed without the pointer moving. Close, and let the next real
   * movement reopen it. */
  useEffect(() => {
    if (!active) return;
    const close = () => show(null);
    window.addEventListener('scroll', close, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', close, { capture: true });
  }, [active]);

  function track(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse') return;
    fineHoverQueryRef.current ??= window.matchMedia(FINE_HOVER_QUERY);
    if (!fineHoverQueryRef.current.matches) return;

    if (!armedRef.current) {
      armedRef.current = true;
      setArmed(true);
    }

    const row =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-preview]')
        : null;
    const src = row?.dataset.preview ?? null;

    /* Centered above the cursor, flipping below if there isn't room above. */
    const left = Math.min(
      Math.max(event.clientX - WIDTH / 2, VIEWPORT_GUTTER),
      window.innerWidth - VIEWPORT_GUTTER - WIDTH,
    );
    const above = event.clientY - CURSOR_GAP - HEIGHT;
    const nextPlacement: 'top' | 'bottom' =
      above < VIEWPORT_GUTTER ? 'bottom' : 'top';
    const top =
      nextPlacement === 'top' ? above : event.clientY + CURSOR_GAP;

    const normalizedX = Math.min(
      0.85,
      Math.max(0.15, (event.clientX - left) / WIDTH),
    );
    anchorX.set(normalizedX);

    if (row) {
      const rect = row.getBoundingClientRect();
      const nextArcX: 1 | -1 =
        event.clientX > rect.left + rect.width / 2 ? -1 : 1;
      if (nextArcX !== arcXRef.current) {
        arcXRef.current = nextArcX;
        setArcX(nextArcX);
      }
    }
    if (nextPlacement !== placementRef.current) {
      placementRef.current = nextPlacement;
      setPlacement(nextPlacement);
    }

    if (!isMountedRef.current || reducedMotion) {
      /* Appear where the cursor is, rather than flying in from the last spot. */
      x.jump(left);
      y.jump(top);
    }
    targetX.set(left);
    targetY.set(top);

    if (src !== activeRef.current) {
      if (src !== null) isMountedRef.current = true;
      show(src);
    }
  }

  const vDir = placement === 'top' ? 1 : -1;
  const hDir = arcX;
  // Verified across all 4 (hDir, vDir) quadrants so enter and exit retrace the
  // same outward-bulging screen-space curve away from the row center.
  const enterArcDirection = hDir * vDir > 0 ? 'cw' : 'ccw';
  const exitArcDirection = hDir * vDir > 0 ? 'ccw' : 'cw';
  const enterArc = useMemo(
    () =>
      arc({
        strength: ARC_STRENGTH,
        peak: ARC_PEAK,
        direction: enterArcDirection,
        rotate: ARC_ROTATE,
      }),
    [enterArcDirection],
  );
  const exitArc = useMemo(
    () =>
      arc({
        strength: ARC_STRENGTH,
        peak: ARC_PEAK,
        direction: exitArcDirection,
        rotate: ARC_ROTATE,
      }),
    [exitArcDirection],
  );

  return (
    <div
      className={className}
      onPointerMove={track}
      onPointerLeave={() => show(null)}
    >
      {children}
      <AnimatePresence
        onExitComplete={() => {
          isMountedRef.current = false;
        }}
      >
        {active && (
          <motion.div
            aria-hidden
            className="pointer-events-none fixed top-0 left-0 z-50 isolate"
            style={{
              x,
              y,
              rotate: reducedMotion ? 0 : rotate,
              originY: placement === 'top' ? 1 : 0,
            }}
          >
            <motion.div
              className="relative h-45 w-72 overflow-hidden rounded-xl bg-card ring-6 ring-card shadow-lg"
              style={
                reducedMotion
                  ? undefined
                  : {
                      transformPerspective: PERSPECTIVE,
                      originX: anchorX,
                      originY: placement === 'top' ? 1 : 0,
                    }
              }
              initial={
                reducedMotion
                  ? { opacity: 0 }
                  : {
                      opacity: 0,
                      scale: 0.78,
                      x: -64 * hDir,
                      y: 104 * vDir,
                      z: -180,
                      rotateX: 54 * vDir,
                      rotateY: -24 * hDir,
                      rotateZ: -8 * hDir * vDir,
                    }
              }
              animate={
                reducedMotion
                  ? {
                      opacity: 1,
                      transition: {
                        duration: REDUCED_DURATION,
                        ease: EASE_OUT_QUINT,
                        delay: ENTER_DELAY,
                      },
                    }
                  : {
                      opacity: 1,
                      scale: 1,
                      x: 0,
                      y: 0,
                      z: 0,
                      rotateX: 0,
                      rotateY: 0,
                      rotateZ: 0,
                      transition: {
                        duration: ENTER_DURATION,
                        ease: EASE_OUT_EXPO,
                        delay: ENTER_DELAY,
                        path: enterArc,
                        opacity: {
                          duration: 0.18,
                          ease: EASE_OUT_QUINT,
                          delay: ENTER_DELAY,
                        },
                      },
                    }
              }
              exit={
                reducedMotion
                  ? {
                      opacity: 0,
                      transition: {
                        duration: REDUCED_DURATION,
                        ease: EASE_OUT_QUINT,
                        delay: 0,
                      },
                    }
                  : {
                      opacity: 0,
                      scale: 0.8,
                      x: -56 * hDir,
                      y: 92 * vDir,
                      z: -160,
                      rotateX: 48 * vDir,
                      rotateY: -22 * hDir,
                      rotateZ: -7 * hDir * vDir,
                      transition: {
                        duration: EXIT_DURATION,
                        ease: EASE_OUT_QUINT,
                        delay: 0,
                        path: exitArc,
                        opacity: {
                          duration: 0.18,
                          ease: EASE_OUT_QUINT,
                          delay: 0.08,
                        },
                      },
                    }
              }
            >
              <PreviewImages images={images} active={active} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Fetched ahead of the first preview, so it never opens empty. */}
      {armed && (
        <div
          aria-hidden
          className="pointer-events-none fixed size-0 overflow-hidden"
        >
          <div className="relative h-45 w-72">
            <PreviewImages images={images} active={null} />
          </div>
        </div>
      )}
    </div>
  );
}

/* Every image stacked in one frame; moving up or down the list glides the
 * incoming shot 8px along the travel direction with a light blur bridge. */
function PreviewImages({
  images,
  active,
}: {
  images: string[];
  active: string | null;
}) {
  const activeIndex = active ? images.indexOf(active) : -1;

  return images.map((src, index) => {
    const isActive = index === activeIndex;
    const offsetClass =
      activeIndex === -1 || isActive
        ? 'translate-y-0'
        : index < activeIndex
          ? 'motion-safe:-translate-y-2'
          : 'motion-safe:translate-y-2';

    return (
      <Image
        key={src}
        src={src}
        alt=""
        fill
        sizes="288px"
        loading="eager"
        draggable={false}
        className={`object-cover object-top transition-[opacity,translate,filter] duration-[180ms] ease-(--ease-out-quint) motion-reduce:transition-[opacity] motion-reduce:duration-150 ${offsetClass} ${
          isActive
            ? 'z-10 opacity-100 blur-none'
            : 'z-0 opacity-0 motion-safe:blur-[2px]'
        }`}
      />
    );
  });
}
