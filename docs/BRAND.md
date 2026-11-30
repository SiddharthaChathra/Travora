# Travora — Brand

## Theme: Postcard Sky

Chosen 2026-11-16. Bright, rounded and friendly, like a sunny postcard.

| Token | Light | Dark | Use |
|---|---|---|---|
| Sky | `#EAF3FB` | `#0D1724` | Page background |
| Primary | `#1D6FD1` | `#5AA2FF` | Buttons, links, active states |
| Coral | `#FF7A59` | `#FF8D70` | Secondary accent, highlights |
| Sun | `#FFB347` | `#FFC266` | Warm accent, badges |
| Ink | `#1D2B3A` | `#E8F1FB` | Text |

- Font: **Outfit** for everything (`--font-title`, `--font-body`).
- Cards: 22 px radius (`--radius-card`).
- Tokens live at the top of `src/app/globals.css`. Components should use the CSS variables, not hex values.

## Logo: the 3D camera

The original camera mark (camera body, round lens, mountains, sun, birds and a river flowing out of the lens), rebuilt as a real 3D object in the **Sky Enamel** finish: glossy blue enamel body, polished metal lens ring, glass lens.

| Where | What renders |
|---|---|
| Splash, welcome panel, login header | Animated 3D logo (`<Logo animated />`), ~1.9 s intro: the camera swings in, the lens slides out, silver aperture blades retract to reveal a sunrise (snow-capped mountains, sun with turning rays, drifting clouds, birds), the river flows out of the lens and the shutter flashes; then it sways gently with a moving glint. |
| Everywhere else (nav, sidebars, small sizes) | Still image `public/brand/logo-3d.png`, rendered from the same model. |
| Browser tab / home screen | `src/app/icon.png` (favicon), `src/app/apple-icon.png`, `public/brand/icon-192.png`, `public/brand/icon-512.png`. |

The animation falls back to the still image when:
- the user prefers reduced motion (system setting or Travora's own setting);
- WebGL is unavailable or runs on a software renderer (SwiftShader, llvmpipe, Microsoft Basic Render);
- the first 20 frames average more than 50 ms (slow device);

so it never makes the app feel sluggish. three.js is code-split and only downloaded on screens that show the animated logo.

### Files

- `src/components/brand/camera-logo-scene.ts` — the 3D model and animation (framework-free).
- `src/components/brand/Logo3D.tsx` — React wrapper with the fallbacks above.
- `src/components/Logo.tsx` — the logo used across the app (`animated` prop for large placements).

### Regenerating the still logo and icons

After changing the model, regenerate every still from it:

```bash
npm run dev -- -p 3100          # in one terminal
node scripts/render-logo-icons.mjs   # in another (BASE_URL defaults to http://localhost:3100)
```

The script drives the development-only page `/dev/brand-render` (404 in production).

## Decision (2026-11-21)

Three alternative visual directions and four logo directions were mocked up for comparison. The owner chose to **keep Postcard Sky and the 3D camera logo**. The alternatives were never applied to the app.
