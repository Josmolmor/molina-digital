'use client';

import {
  Mesh,
  Plane,
  Program,
  RenderTarget,
  Renderer,
  Texture,
  Transform,
  Triangle,
  type OGLRenderingContext,
} from 'ogl';
import { useEffect, useRef, useState } from 'react';

import { Drift } from './drift';
import { useOrder, useViewport } from './hooks';
import { arrange, masonry, rearrange, wrap } from './masonry';
import { createPan } from './pan';
import {
  add,
  depart,
  fade,
  inBurst,
  nudge,
  sample,
  type Flight,
  type Point,
} from './shuffle';
import type { Card, ViewProps } from './types';

const GAP = 18;
const TEX_SCALE = 2;
const PAD = 16;
const REST_BEND = 0.22;
const MAX_BEND = 0.4;
/* Chromatic aberration: a quarter of this, in uv, is the split at the corners (about 2px at rest, 10px flying) */
const REST_CA = 0.006;
const MAX_CA = 0.03;

const vertex = /* glsl */ `#version 300 es
in vec3 position;
in vec2 uv;
uniform vec2 uView;
uniform vec2 uPos;
uniform vec2 uSize;
uniform float uBend;
uniform float uLimit;
out vec2 vUv;
void main() {
  vUv = uv;
  vec2 p = uPos + position.xy * uSize;
  float r = length(p) / (0.5 * length(uView));
  float c = min(r, uLimit);
  // Magnified in the middle, squeezed at the rim; corners stay put
  p *= 1.0 + uBend - uBend * c * c;
  gl_Position = vec4(p / (uView * 0.5), 0.0, 1.0);
}`;

const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D tMap;
uniform vec2 uSize;
in vec2 vUv;
out vec4 color;
void main() {
  vec2 q = abs(vUv - 0.5) * uSize - uSize * 0.5 + 16.0;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 16.0;
  float alpha = 1.0 - smoothstep(-0.75, 0.75, d);
  color = vec4(texture(tMap, vUv).rgb * alpha, alpha);
}`;

const postVertex = /* glsl */ `#version 300 es
in vec2 position;
in vec2 uv;
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

/* Splits the wall's colors radially, like glass: none in the middle, most at the corners */
const postFragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D tMap;
uniform vec2 uAspect;
uniform float uAmount;
in vec2 vUv;
out vec4 color;
void main() {
  vec2 d = vUv - 0.5;
  vec2 a = d * uAspect;
  vec2 off = d * dot(a, a) * 2.0 * uAmount;
  vec4 r = texture(tMap, vUv + off);
  vec4 g = texture(tMap, vUv);
  vec4 b = texture(tMap, vUv - off);
  // Premultiplied: each channel keeps its own coverage
  color = vec4(r.r, g.g, b.b, max(g.a, max(r.a, b.a)));
}`;

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
  max: number,
) {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  if (lines.length > max) {
    lines.length = max;
    lines[max - 1] += '…';
  }
  return lines;
}

/* Draws a card face into a canvas; returns its size in CSS px and a loader for its media */
function paint(card: Card, width: number) {
  const { face } = card;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const css = getComputedStyle(document.documentElement);
  const sans = `500 14px ${css.getPropertyValue('--font-sans')}`;
  const serif = `18px ${css.getPropertyValue('--font-serif')}`;
  const label = face.text ?? face.title;
  const font = face.text ? serif : sans;
  const leading = face.text ? 27 : 20;

  ctx.font = font;
  const lines = label
    ? wrapText(ctx, label, width - PAD * 2, face.text ? 10 : 2)
    : [];
  let mediaH = face.src ? Math.min(width / (face.aspect || 1), width * 1.7) : 0;
  const textH = lines.length ? lines.length * leading + PAD * 2 : 0;
  const height = Math.max(Math.round(mediaH + textH), 60);
  if (!textH) mediaH = height;

  canvas.width = width * TEX_SCALE;
  canvas.height = height * TEX_SCALE;
  ctx.scale(TEX_SCALE, TEX_SCALE);

  // Colors resolved by the browser: canvas can't read var()
  const probe = document.createElement('i');
  document.body.append(probe);
  const resolve = (name: string) => {
    probe.style.color = `var(${name})`;
    return getComputedStyle(probe).color;
  };
  const [bg, fg, muted] = ['--card', '--foreground', '--muted'].map(resolve);
  probe.remove();

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = muted;
  ctx.fillRect(0, 0, width, mediaH);
  ctx.fillStyle = fg;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) =>
    ctx.fillText(
      line,
      PAD,
      mediaH + PAD + leading * (i + 0.5),
      width - PAD * 2,
    ),
  );

  const draw = (media: CanvasImageSource, w: number, h: number) => {
    const s = Math.max(width / w, mediaH / h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, mediaH);
    ctx.clip();
    ctx.drawImage(
      media,
      (width - w * s) / 2,
      (mediaH - h * s) / 2,
      w * s,
      h * s,
    );
    ctx.restore();
  };

  const load = (done: () => void) => {
    if (!face.src) return;
    if (face.video) {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.onloadeddata = () => {
        draw(video, video.videoWidth, video.videoHeight);
        done();
        video.removeAttribute('src');
        video.load();
      };
      video.src = face.src;
    } else {
      const image = new Image();
      image.onload = () => {
        draw(image, image.naturalWidth, image.naturalHeight);
        done();
      };
      image.src = face.src;
    }
  };

  return { canvas, height, load };
}

export function Lens({ cards, order, reduced, nav, onAway }: ViewProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const view = useViewport();
  const { dealt, redeal } = useOrder(order);
  const [open, setOpen] = useState<Card | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (open) dialogRef.current?.showModal();
  }, [open]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !view) return;

    const cardW = view.w < 640 ? 200 : 280;
    const colW = cardW + GAP;
    const spread = 1.1;
    const cols = Math.ceil((view.w * spread) / colW) + 2;

    let renderer: Renderer;
    try {
      renderer = new Renderer({
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        dpr: Math.min(devicePixelRatio, 1.75),
      });
    } catch {
      setFailed(true);
      return;
    }
    const gl: OGLRenderingContext = renderer.gl;
    const canvas = gl.canvas as HTMLCanvasElement;
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.borderRadius = '0';
    renderer.setSize(view.w, view.h);
    stage.append(canvas);

    let alive = true;
    const faces = cards.map((card) => {
      const painted = paint(card, cardW);
      const texture = new Texture(gl, {
        image: painted.canvas,
        generateMipmaps: true,
        minFilter: gl.LINEAR_MIPMAP_LINEAR,
        anisotropy: 4,
      });
      painted.load(() => {
        if (!alive) return;
        texture.needsUpdate = true;
        pan.wake();
      });
      return { texture, height: painted.height };
    });

    // Enough rows that every column outgrows the screen
    const tallest = Math.max(...faces.map((f) => f.height));
    const build = (rows: number) => {
      const slots = arrange(cols, rows, cards.length);
      const index = slots.map((slot) => slot.item);
      return {
        slots,
        index,
        wall: masonry(
          index.map((i) => faces[i].height),
          cols,
          colW,
          GAP,
        ),
      };
    };
    let rows = Math.max(3, Math.ceil(cards.length / cols));
    let { slots, index, wall } = build(rows);
    while (wall.shortest < view.h * spread + tallest && rows < 60)
      ({ slots, index, wall } = build(++rows));

    const scene = new Transform();
    const geometry = new Plane(gl, { widthSegments: 16, heightSegments: 16 });
    const shared = {
      uView: { value: [view.w, view.h] },
      uBend: { value: 0 },
      uLimit: { value: 1 },
    };
    const tiles = index.map((item, i) => {
      const uPos = { value: [0, 0] };
      const program = new Program(gl, {
        vertex,
        fragment,
        uniforms: {
          ...shared,
          uPos,
          uSize: { value: [cardW, wall.slots[i].h] },
          tMap: { value: faces[item].texture },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        cullFace: false,
      });
      program.setBlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      const mesh = new Mesh(gl, { geometry, program });
      mesh.frustumCulled = false;
      mesh.setParent(scene);
      return {
        item,
        mesh,
        uPos,
        slot: wall.slots[i],
        flight: null as Flight | null,
        offset: null as Point | null,
      };
    });

    // The wall is drawn offscreen, then split into the canvas
    const target = new RenderTarget(gl, {
      width: gl.canvas.width,
      height: gl.canvas.height,
      depth: false,
    });
    const diagonal = Math.hypot(view.w, view.h);
    const amount = { value: REST_CA };
    const postProgram = new Program(gl, {
      vertex: postVertex,
      fragment: postFragment,
      uniforms: {
        tMap: { value: target.texture },
        // Normalised so the corners sit at r² = 0.25 whatever the shape
        uAspect: { value: [view.w / diagonal, view.h / diagonal] },
        uAmount: amount,
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    postProgram.setBlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const post = new Mesh(gl, {
      geometry: new Triangle(gl),
      program: postProgram,
    });

    /* Seats every tile for the current order; returns them in slot order */
    let tileIn: number[] = [];
    const seat = () => {
      tileIn = rearrange(slots, cols, rows, dealt.current, tileIn);
      wall = masonry(
        tileIn.map((i) => faces[index[i]].height),
        cols,
        colW,
        GAP,
      );
      tileIn.forEach((i, slot) => (tiles[i].slot = wall.slots[slot]));
      return tileIn.map((i) => tiles[i]);
    };
    seat();
    let dealtAt = -Infinity;

    const place = (slot: (typeof tiles)[number]['slot']) => ({
      x: wrap(slot.x + pan.state.x, wall.width),
      y: wrap(slot.y + pan.state.y, slot.period),
    });

    const pan = createPan(stage, {
      reduced,
      onAway,
      frame(s) {
        const speed = Math.tanh(Math.hypot(s.mx, s.my) / 2.5);
        const bend = reduced ? 0 : REST_BEND + (MAX_BEND - REST_BEND) * speed;
        shared.uBend.value = bend;
        // Past this radius the curve would fold back on itself
        shared.uLimit.value = bend
          ? 0.95 * Math.sqrt((1 + bend) / (3 * bend))
          : 1;
        amount.value = reduced ? REST_CA : REST_CA + (MAX_CA - REST_CA) * speed;
        const elapsed = performance.now() - dealtAt;
        let flying = false;
        for (const tile of tiles) {
          let { x, y } = place(tile.slot);
          if (tile.flight) {
            tile.offset = sample(tile.flight, elapsed);
            if (tile.offset) {
              flying = true;
              x += tile.offset.x;
              y += tile.offset.y;
            } else tile.flight = null;
          }
          tile.mesh.visible =
            Math.abs(x) < (view.w * spread) / 2 + colW / 2 &&
            Math.abs(y) < (view.h * spread) / 2 + tile.slot.h / 2;
          tile.uPos.value = [x, -y]; // GL's y points up
        }
        renderer.render({ scene, target });
        renderer.render({ scene: post });
        return flying;
      },
    });

    redeal.current = () => {
      const now = new Map(
        tiles.map((tile) => {
          const from = place(tile.slot);
          return [tile, tile.offset ? add(tile.offset, from) : from];
        }),
      );
      const ordered = seat();
      if (!dealt.current) pan.home();

      if (reduced) fade(stage);
      else {
        const onScreen = (tile: (typeof tiles)[number], p: Point) =>
          Math.abs(p.x) < (view.w * spread + colW) / 2 &&
          Math.abs(p.y) < (view.h * spread + tile.slot.h) / 2;
        const burst = inBurst(dealtAt);
        for (const tile of ordered) {
          const from = now.get(tile)!;
          const to = place(tile.slot);
          if (tile.offset || onScreen(tile, from) || onScreen(tile, to))
            tile.flight = depart({ from, to }, burst || Boolean(tile.offset));
        }
        dealtAt = performance.now();
        // Shuffled, not sent home: drift the camera too (see nudge)
        if (dealt.current) {
          const { x, y } = nudge();
          pan.driftBy(x, y);
        }
      }
      pan.draw();
      pan.wake();
    };

    /* Undo the lens to find which tile is under the pointer */
    const hit = (clientX: number, clientY: number) => {
      const sx = clientX - view.w / 2;
      const sy = clientY - view.h / 2;
      const half = Math.hypot(view.w, view.h) / 2;
      const target = Math.hypot(sx, sy) / half;
      const bend = shared.uBend.value;
      let lo = 0;
      let hi = 2;
      for (let i = 0; i < 24; i++) {
        const r = (lo + hi) / 2;
        const c = Math.min(r, shared.uLimit.value);
        if (r * (1 + bend - bend * c * c) < target) lo = r;
        else hi = r;
      }
      const k = target ? lo / target : 1;
      return tiles.find((tile) => {
        const { x, y } = place(tile.slot);
        return (
          Math.abs(sx * k - x) < cardW / 2 &&
          Math.abs(sy * k - y) < tile.slot.h / 2
        );
      });
    };

    const onClick = (e: MouseEvent) => {
      if (e.target !== canvas) return;
      const tile = hit(e.clientX, e.clientY);
      if (tile) setOpen(cards[tile.item]);
    };
    const onHover = (e: PointerEvent) => {
      if (stage.dataset.dragging) return;
      canvas.style.cursor = hit(e.clientX, e.clientY) ? 'pointer' : '';
    };
    stage.addEventListener('click', onClick);
    canvas.addEventListener('pointermove', onHover);

    // No DOM to flash here: the nearest copy of the card, brought to the middle
    nav.current = {
      panTo(id) {
        let best: Point | null = null;
        for (const tile of tiles) {
          if (cards[tile.item].id !== id) continue;
          const p = place(tile.slot);
          if (!best || Math.hypot(p.x, p.y) < Math.hypot(best.x, best.y))
            best = p;
        }
        if (best) pan.panBy(-best.x, -best.y);
      },
      home: pan.returnHome,
    };

    return () => {
      alive = false;
      redeal.current = null;
      nav.current = null;
      pan.destroy();
      stage.removeEventListener('click', onClick);
      canvas.removeEventListener('pointermove', onHover);
      canvas.remove();
      gl.deleteFramebuffer(target.buffer);
      gl.deleteTexture(target.texture.texture);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [view, cards, reduced, dealt, redeal, nav, onAway]);

  if (failed)
    return (
      <Drift
        cards={cards}
        order={order}
        reduced={reduced}
        nav={nav}
        onAway={onAway}
      />
    );

  return (
    <div ref={stageRef} className="stash-stage">
      <ul>
        {cards.map((card) => (
          <li key={card.id}>
            <button
              type="button"
              onClick={() => setOpen(card)}
              className="sr-only focus-visible:not-sr-only focus-visible:absolute! focus-visible:bottom-20 focus-visible:left-6 focus-visible:z-10 focus-visible:max-w-80 focus-visible:truncate focus-visible:rounded-full focus-visible:bg-foreground focus-visible:px-4! focus-visible:py-2! focus-visible:text-background"
            >
              {card.face.title ?? card.face.text ?? 'Image'}
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <dialog
          ref={dialogRef}
          aria-label={open.face.title ?? 'Stashed item'}
          onClose={(e) => {
            // A lightbox inside closes too; React bubbles that
            if (e.target === e.currentTarget) setOpen(null);
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) e.currentTarget.close();
          }}
          className="stash-detail animate-stash-in motion-reduce:animate-stash-fade"
        >
          {open.node}
          <button
            type="button"
            autoFocus
            onClick={() => dialogRef.current?.close()}
            className="mx-auto mt-3 block rounded-full bg-foreground px-4 py-2 text-sm text-background"
          >
            Close
          </button>
        </dialog>
      )}
    </div>
  );
}
