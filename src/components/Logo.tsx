'use client';

import React from 'react';
import Logo3D, { LOGO_STILL_SRC } from '@/components/brand/Logo3D';

interface LogoProps {
  /** Kept for existing call sites; the 3D logo reads well on both themes. */
  theme?: 'light' | 'dark';
  width?: number;
  /** @deprecated height follows the 4:3 logo frame. */
  height?: number | string;
  showText?: boolean;
  /** Play the animated 3D logo. Use for large placements (splash, welcome, login); small ones get the still. */
  animated?: boolean;
}

/** Below this width the animation isn't worth the GPU work, so the still frame is used. */
const MIN_ANIMATED_WIDTH = 72;

export default function Logo({ width = 160, showText = false, animated = false }: LogoProps) {
  const playAnimation = animated && width >= MIN_ANIMATED_WIDTH;

  return (
    <div className="logo-container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
      {playAnimation ? (
        <Logo3D width={width} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- small static brand asset used across the app
        <img src={LOGO_STILL_SRC} alt="Travora" width={width} style={{ width, aspectRatio: '4 / 3', objectFit: 'contain', display: 'block' }} />
      )}
      {showText && (
        <div className="logo-text-block" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
          <div
            className="logo-brand-name"
            style={{ fontFamily: 'var(--font-title)', fontWeight: 800, fontSize: '22px', letterSpacing: '-0.04em', color: 'var(--text-primary)', lineHeight: 1.1 }}
          >
            trav<span style={{ color: '#ff7a59' }}>o</span>ra
          </div>
          <div
            className="logo-tagline"
            style={{ fontFamily: 'var(--font-body)', fontSize: '8px', fontWeight: 800, letterSpacing: '0.14em', textTransform: 'uppercase', display: 'flex', gap: '5px', justifyContent: 'center', lineHeight: 1 }}
          >
            <span style={{ color: '#1d6fd1' }}>Explore.</span>
            <span style={{ color: '#ffb347' }}>Connect.</span>
            <span style={{ color: '#ff7a59' }}>Inspire.</span>
          </div>
        </div>
      )}
    </div>
  );
}
