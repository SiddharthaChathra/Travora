'use client';

import { useEffect, useRef, useState } from 'react';

/** Still frame rendered from the same 3D model (scripts/render-logo-icons.mjs). */
export const LOGO_STILL_SRC = '/brand/logo-3d.png';

interface Logo3DProps {
  /** Rendered width in px; height follows the 4:3 frame. */
  width: number;
  className?: string;
}

/**
 * True when WebGL runs on a real GPU. Software renderers (SwiftShader, llvmpipe,
 * Microsoft Basic Render) manage ~1 frame/s on this scene and would freeze the
 * page, so those devices get the still image.
 */
function hardwareWebGL() {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|software|basic render/i.test(renderer);
  } catch {
    return false;
  }
}

/** Frames measured before deciding the device can keep up. */
const WATCHDOG_FRAMES = 20;
/** Average frame time above this (ms) means the animation would make the app feel sluggish. */
const SLOW_FRAME_MS = 50;

/**
 * The animated 3D Travora logo. Shows the still image first (server render,
 * slow devices, reduced motion, no WebGL), then swaps in the live 3D logo.
 * three.js is code-split and only downloaded where this component mounts.
 */
export default function Logo3D({ width, className }: Logo3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion');
    if (reduceMotion || !hardwareWebGL()) return;

    let disposed = false;
    let frame = 0;
    let cleanup = () => {};

    import('./camera-logo-scene').then(({ createCameraLogo }) => {
      if (disposed) return;
      let logo: ReturnType<typeof createCameraLogo>;
      try {
        logo = createCameraLogo(canvas);
      } catch {
        return; // WebGL context refused: keep the still image.
      }
      const start = performance.now();
      let visible = true;
      let measured = 0;
      let last = 0;
      let slowTotal = 0;
      const tick = (now: number) => {
        if (visible && !document.hidden) {
          logo.update((now - start) / 1000, now / 1000);
          logo.render();
          // Watchdog: if this device can't keep up, fall back to the still image.
          if (measured < WATCHDOG_FRAMES) {
            if (last) slowTotal += now - last;
            last = now;
            measured++;
            if (measured === WATCHDOG_FRAMES && slowTotal / (WATCHDOG_FRAMES - 1) > SLOW_FRAME_MS) {
              cleanup();
              setLive(false);
              return;
            }
          }
        }
        frame = requestAnimationFrame(tick);
      };
      const resize = () => logo.resize(canvas.clientWidth, canvas.clientHeight);
      const ro = new ResizeObserver(resize);
      ro.observe(canvas);
      const io = new IntersectionObserver((entries) => {
        visible = entries[0].isIntersecting;
      });
      io.observe(canvas);
      resize();
      frame = requestAnimationFrame(tick);
      setLive(true);
      cleanup = () => {
        cancelAnimationFrame(frame);
        ro.disconnect();
        io.disconnect();
        logo.dispose();
      };
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, []);

  return (
    <div className={className} style={{ position: 'relative', width, aspectRatio: '4 / 3', maxWidth: '100%' }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- small static brand asset; also the no-WebGL fallback */}
      <img
        src={LOGO_STILL_SRC}
        alt="Travora"
        width={width}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', opacity: live ? 0 : 1, transition: 'opacity 300ms' }}
      />
      <canvas ref={canvasRef} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
    </div>
  );
}
