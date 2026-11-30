'use client';

import React from 'react';
import { motion } from 'framer-motion';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Accessible name for the switch. */
  label?: string;
}

export default function ToggleSwitch({ checked, onChange, disabled, label }: ToggleSwitchProps) {
  return (
    <label className="switch" style={{ display: 'inline-block', position: 'relative', width: '40px', height: '22px', userSelect: 'none' }}>
      <input 
        type="checkbox" 
        checked={checked} 
        onChange={(e) => onChange(e.target.checked)} 
        disabled={disabled}
        role="switch"
        aria-label={label}
        // Invisible but covering the whole switch, so a tap anywhere on it (and assistive tech) hits the real control.
        style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', height: '100%', margin: 0, zIndex: 1, cursor: disabled ? 'not-allowed' : 'pointer' }}
      />
      <motion.span 
        className={`slider round ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`} 
        animate={{
          backgroundColor: checked ? 'var(--primary)' : 'var(--switch-bg, rgba(255,255,255,0.08))',
          boxShadow: checked ? '0 0 8px rgba(29, 111, 209,0.3)' : 'none'
        }}
        transition={{ duration: 0.2 }}
        style={{
          position: 'absolute',
          cursor: disabled ? 'not-allowed' : 'pointer',
          top: 0, left: 0, right: 0, bottom: 0,
          borderRadius: '34px',
          border: '1px solid var(--switch-border, rgba(255,255,255,0.06))'
        }}
      >
        <motion.span 
          layout
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
          style={{
            position: 'absolute',
            height: '16px',
            width: '16px',
            left: checked ? '21px' : '2px',
            bottom: '2px',
            backgroundColor: 'white',
            borderRadius: '50%',
            boxShadow: '0 1px 3px rgba(0,0,0,0.4)'
          }} 
        />
      </motion.span>
    </label>
  );
}
