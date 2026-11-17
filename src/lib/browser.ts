'use client';

/** Browser globals that aren't in the standard DOM typings. */
type ExtendedWindow = Window & {
  /** Safari < 14.1 only ships the prefixed Web Audio constructor. */
  webkitAudioContext?: typeof AudioContext;
  /** Optional global UI-sound hook some screens register. */
  playUISound?: (type: string) => void;
};

export const extendedWindow = () => window as ExtendedWindow;

/** A Web Audio context, or null where the API is unavailable. */
export function createAudioContext(): AudioContext | null {
  const Ctor = window.AudioContext ?? extendedWindow().webkitAudioContext;
  return Ctor ? new Ctor() : null;
}

/** True when WebGL runs on a real GPU (software renderers are too slow for 3D/vector maps). */
export function hardwareWebGL(): boolean {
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
