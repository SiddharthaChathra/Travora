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
