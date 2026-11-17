'use client';

import { useState } from 'react';
import { AiNotice, Sparkle, askAi, useAiEnabled } from './ai';

interface Option {
  caption: string;
  hashtags: string[];
}

/**
 * "✨ Suggest captions": 3 caption ideas from the uploaded photo (and anything already typed).
 * Picking one fills the caption box; nothing is posted automatically.
 */
export default function CaptionSuggester({
  imageUrl,
  location,
  draft,
  onPick,
}: {
  imageUrl: string | null;
  location?: string;
  draft: string;
  onPick: (text: string) => void;
}) {
  const aiOn = useAiEnabled();
  const [tone, setTone] = useState<'friendly' | 'fun' | 'professional'>('friendly');
  const [options, setOptions] = useState<Option[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!aiOn) return null;

  async function suggest() {
    setLoading(true);
    setError(null);
    const r = await askAi<{ options: Option[] }>('/api/ai/caption', {
      imageUrl: imageUrl ?? undefined,
      notes: draft.trim() || undefined,
      location: location?.trim() || undefined,
      tone,
    });
    setLoading(false);
    if (r.ok) setOptions(r.data.options);
    else setError(r.message);
  }

  const btn: React.CSSProperties = {
    font: 'inherit', fontSize: 13, fontWeight: 700, minHeight: 38, padding: '0 12px', borderRadius: 10, cursor: 'pointer',
    border: '1.5px solid var(--input-border)', background: 'var(--input-bg)', color: 'var(--text-primary)',
  };
  return (
    <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <button type="button" style={btn} onClick={suggest} disabled={loading || (!imageUrl && !draft.trim())} title={!imageUrl && !draft.trim() ? 'Upload a photo or type a few words first' : undefined}>
          <Sparkle /> {loading ? 'Writing…' : options.length ? 'More ideas' : 'Suggest captions'}
        </button>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--text-secondary)' }}>
          Tone
          <select value={tone} onChange={(e) => setTone(e.target.value as typeof tone)} style={{ ...btn, fontWeight: 600 }}>
            <option value="friendly">Friendly</option>
            <option value="fun">Fun</option>
            <option value="professional">Professional</option>
          </select>
        </label>
      </div>
      {error && <p role="alert" style={{ margin: 0, fontSize: 13, color: '#c53030', fontWeight: 600 }}>{error}</p>}
      {options.length > 0 && (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }} aria-label="Caption ideas">
          {options.map((o, i) => {
            const text = `${o.caption}${o.hashtags.length ? `\n\n${o.hashtags.map((h) => `#${h}`).join(' ')}` : ''}`;
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => onPick(text)}
                  style={{ ...btn, width: '100%', textAlign: 'left', fontWeight: 500, padding: '10px 12px', whiteSpace: 'pre-line', lineHeight: 1.45 }}
                  aria-label={`Use caption idea ${i + 1}`}
                >
                  {text}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {(options.length > 0 || loading) && <AiNotice />}
    </div>
  );
}
