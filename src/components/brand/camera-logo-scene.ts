import * as THREE from 'three';

/**
 * The Travora logo as a 3D scene: the camera from the original mark (body,
 * round lens, mountains, sun, birds, river flowing out of the lens), finished
 * in "Sky Enamel". Kept framework-free so the same model renders the animated
 * logo and the still icons (scripts/render-logo-icons.mjs).
 */

export interface CameraLogo {
  /** t = seconds since the intro started; now = seconds since page load (drives idle motion). */
  update(t: number, now: number): void;
  render(): void;
  resize(width: number, height: number): void;
  /** Pose and lighting used for still icons. */
  setStillPose(): void;
  dispose(): void;
}

/** Seconds until the intro has settled into its idle loop. */
export const INTRO_SECONDS = 1.9;

const PALETTE = {
  body: 0x1d6fd1,
  ring: 0xe8eef5,
  accent: 0xff7a59,
  sun: 0xffb347,
  inner: 0x2c5f99,
  bird: 0x1d3e66,
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const easeOutBack = (x: number) => 1 + 2.5 * Math.pow(x - 1, 3) + 1.5 * Math.pow(x - 1, 2);
const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function canvasTexture(width: number, height: number, paint: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  paint(c.getContext('2d')!);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Additive light that leaves the canvas alpha untouched. Plain additive blending
 * also adds alpha, so over a light page a glow on a transparent canvas showed as a grey ring.
 */
function lightBlend(material: THREE.Material) {
  material.blending = THREE.CustomBlending;
  material.blendEquation = THREE.AddEquation;
  material.blendSrc = THREE.SrcAlphaFactor;
  material.blendDst = THREE.OneFactor;
  material.blendSrcAlpha = THREE.ZeroFactor;
  material.blendDstAlpha = THREE.OneFactor;
  return material;
}

function glowSprite(hex: number, size: number, opacity: number) {
  const color = '#' + hex.toString(16).padStart(6, '0');
  const map = canvasTexture(128, 128, (g) => {
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, '#ffffff');
    grd.addColorStop(0.3, color);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  });
  const s = new THREE.Sprite(lightBlend(new THREE.SpriteMaterial({ map, transparent: true, opacity, depthWrite: false })) as THREE.SpriteMaterial);
  s.scale.set(size, size, 1);
  return s;
}

/** A glow that lies flat in its layer (a camera-facing sprite would slice into nearby layers when the logo sways). */
function glowDisc(hex: number, size: number, opacity: number) {
  const sprite = glowSprite(hex, 1, opacity);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    lightBlend(new THREE.MeshBasicMaterial({ map: sprite.material.map, transparent: true, opacity, depthWrite: false, toneMapped: false })) as THREE.MeshBasicMaterial,
  );
  sprite.material.dispose();
  return mesh;
}

function roundedRect(w: number, h: number, r: number, cx = 0, cy = 0) {
  const s = new THREE.Shape();
  const x = cx - w / 2;
  const y = cy - h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Soft studio environment so the enamel and metal have something to reflect. */
function studioEnvironment(renderer: THREE.WebGLRenderer) {
  const env = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 32, 16);
  const top = new THREE.Color(0xeaf4ff);
  const mid = new THREE.Color(0x9cc6ee);
  const bottom = new THREE.Color(0xffe1c7);
  const colors: number[] = [];
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 10;
    const c = y > 0 ? mid.clone().lerp(top, y) : mid.clone().lerp(bottom, -y);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  env.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const panel = (w: number, h: number, hex: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  panel(8, 3, 0xffffff, -3, 5, 5);
  panel(4, 6, 0xfff0dd, 7, 1, 2);
  panel(5, 2, 0xcfe6ff, -6, -1, 3);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(env, 0.03);
  pmrem.dispose();
  return target;
}

export function createCameraLogo(canvas: HTMLCanvasElement, opts: { preserveDrawingBuffer?: boolean } = {}): CameraLogo {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: opts.preserveDrawingBuffer ?? false });
  // Up to 3x so the logo stays crisp on high-density phone screens.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
  // Neutral tone mapping keeps the brand colours true (ACES desaturated and softened them).
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  const envTarget = studioEnvironment(renderer);
  scene.environment = envTarget.texture;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  // Framed so the camera fills ~85% of a 4:3 box, with room for the intro swing.
  // Straight-on and close: no top/bottom faces showing, details as large as possible.
  camera.position.set(0, 0.0, 7.4);
  camera.lookAt(0, 0.0, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x9cbad8, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.8);
  key.position.set(-3, 5, 7);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffb38f, 2.0);
  rim.position.set(5, 2, -4);
  scene.add(rim);
  const sweep = new THREE.PointLight(0xffffff, 0, 8, 1.5);
  scene.add(sweep);

  const bodyMat = new THREE.MeshPhysicalMaterial({ color: PALETTE.body, roughness: 0.32, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.1 });
  const ringMat = new THREE.MeshPhysicalMaterial({ color: PALETTE.ring, roughness: 0.18, metalness: 0.95, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.3 });
  const accentMat = new THREE.MeshPhysicalMaterial({ color: PALETTE.accent, roughness: 0.3, clearcoat: 1 });
  const innerMat = new THREE.MeshStandardMaterial({ color: PALETTE.inner, roughness: 0.6, metalness: 0.2 });

  const logo = new THREE.Group();
  const pivot = new THREE.Group();
  logo.add(pivot);
  scene.add(logo);

  const DEPTH = 0.62;
  const FRONT = DEPTH / 2 + 0.1;
  // Lens sized and placed so the whole metal ring (which stands proud of the body and is
  // enlarged by perspective) stays inside the body outline: one clean silhouette.
  const LENS = new THREE.Vector2(-0.1, -0.02);
  const LR = 0.96;
  const extrude = (shape: THREE.Shape, depth: number) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 8, curveSegments: 48 });
    g.translate(0, 0, -depth / 2);
    return g;
  };

  // Body with a round hole for the lens, the top hump, shutter and viewfinder.
  const bodyShape = roundedRect(3.5, 2.45, 0.55, 0, -0.05);
  const hole = new THREE.Path();
  hole.absarc(LENS.x, LENS.y, LR + 0.04, 0, Math.PI * 2, true);
  bodyShape.holes.push(hole);
  pivot.add(new THREE.Mesh(extrude(bodyShape, DEPTH), bodyMat));
  const hump = new THREE.Mesh(extrude(roundedRect(1.45, 0.7, 0.26, -0.18, 1.32), DEPTH - 0.08), bodyMat);
  hump.position.z = -0.02;
  pivot.add(hump);
  const shutter = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.16, 40), accentMat);
  shutter.position.set(1.05, 1.25, -0.02);
  pivot.add(shutter);
  const finder = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.17, 0.12, 40),
    new THREE.MeshPhysicalMaterial({ color: 0x0f2a4d, roughness: 0.05, clearcoat: 1, metalness: 0.2 }),
  );
  finder.rotation.x = Math.PI / 2;
  finder.position.set(1.3, 0.72, FRONT + 0.02);
  pivot.add(finder);
  const finderGlint = glowSprite(0xffffff, 0.35, 0.8);
  finderGlint.position.set(1.25, 0.77, FRONT + 0.1);
  pivot.add(finderGlint);

  // Lens barrel (stepped metal ring) and the dark tube behind it.
  const profile = [[LR + 0.04, -0.32], [LR + 0.04, 0.42], [LR + 0.11, 0.45], [LR + 0.11, 0.56], [LR, 0.6], [LR - 0.04, 0.56], [LR - 0.04, -0.3]].map(
    ([r, z]) => new THREE.Vector2(r, z),
  );
  const barrel = new THREE.Mesh(new THREE.LatheGeometry(profile, 96), ringMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(LENS.x, LENS.y, 0);
  const barrelPivot = new THREE.Group();
  barrelPivot.add(barrel);
  pivot.add(barrelPivot);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(LR, LR, 0.7, 96, 1, true), innerMat);
  tube.rotation.x = Math.PI / 2;
  tube.position.set(LENS.x, LENS.y, -0.05);
  pivot.add(tube);

  // Landscape inside the lens: a bright postcard sunrise. Unlit (MeshBasic)
  // materials keep it vivid at every size, from the splash to a 32 px icon.
  const scenery = new THREE.Group();
  scenery.position.set(LENS.x, LENS.y, 0);
  pivot.add(scenery);
  const R = LR - 0.02;
  const flat = (geo: THREE.BufferGeometry, color: number, z: number, opacity = 1) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: false }));
    m.position.z = z;
    scenery.add(m);
    return m;
  };
  const skyMap = canvasTexture(4, 256, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, '#6db8ff');
    grd.addColorStop(0.35, '#a9d6ff');
    grd.addColorStop(0.55, '#e0f1ff');
    grd.addColorStop(0.72, '#ffe2bf');
    grd.addColorStop(1, '#fff5e8');
    g.fillStyle = grd;
    g.fillRect(0, 0, 4, 256);
  });
  const sky = new THREE.Mesh(new THREE.CircleGeometry(R, 72), new THREE.MeshBasicMaterial({ map: skyMap, toneMapped: false }));
  sky.position.z = -0.3;
  scenery.add(sky);

  // Sun with slowly turning rays.
  const sunGroup = new THREE.Group();
  sunGroup.position.set(0.36, 0.34, -0.27);
  scenery.add(sunGroup);
  const rayShapes: THREE.Shape[] = [];
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(Math.cos(a - 0.08) * 0.52, Math.sin(a - 0.08) * 0.52);
    s.lineTo(Math.cos(a + 0.08) * 0.52, Math.sin(a + 0.08) * 0.52);
    rayShapes.push(s);
  }
  const rays = new THREE.Mesh(new THREE.ShapeGeometry(rayShapes), new THREE.MeshBasicMaterial({ color: PALETTE.sun, transparent: true, opacity: 0.28, toneMapped: false }));
  sunGroup.add(rays);
  const sunGlow = glowDisc(PALETTE.sun, 1.7, 0.75);
  sunGlow.position.z = 0.005;
  sunGroup.add(sunGlow);
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(0.25, 48), new THREE.MeshBasicMaterial({ color: 0xffb53d, toneMapped: false }));
  sunDisc.position.z = 0.01;
  sunGroup.add(sunDisc);

  // Drifting clouds.
  const cloud = (scale: number) => {
    const g = new THREE.Group();
    [[-0.13, 0, 0.1], [0, 0.04, 0.13], [0.13, 0, 0.09], [0.05, -0.03, 0.1]].forEach(([x, y, r]) => {
      const c = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96, toneMapped: false }));
      c.position.set(x, y, 0);
      g.add(c);
    });
    g.scale.setScalar(scale);
    scenery.add(g);
    return g;
  };
  const clouds = [
    { mesh: cloud(0.8), y: 0.62, z: -0.24, offset: -0.55, speed: 0.03 },
    { mesh: cloud(0.55), y: 0.4, z: -0.23, offset: 0.9, speed: 0.022 },
  ];
  clouds.forEach((c) => (c.mesh.position.z = c.z));

  // Mountains: polygons clipped to the lens circle, with snow on the peaks.
  const ridgeShape = (fn: (x: number) => number) => {
    const s = new THREE.Shape();
    const N = 60;
    for (let i = 0; i <= N; i++) {
      const x = -R + (2 * R * i) / N;
      const lim = Math.sqrt(Math.max(0, R * R - x * x));
      const y = Math.max(-lim, Math.min(lim, fn(x)));
      if (i) s.lineTo(x, y);
      else s.moveTo(x, y);
    }
    for (let i = 1; i < N; i++) {
      const a = -(Math.PI * i) / N;
      s.lineTo(R * Math.cos(a), R * Math.sin(a));
    }
    return s;
  };
  const snowcap = (fn: (x: number) => number, x0: number, x1: number, depth: number) => {
    const s = new THREE.Shape();
    const N = 14;
    for (let i = 0; i <= N; i++) {
      const x = x0 + ((x1 - x0) * i) / N;
      if (i) s.lineTo(x, fn(x));
      else s.moveTo(x, fn(x));
    }
    for (let i = N; i >= 0; i--) {
      const x = x0 + ((x1 - x0) * i) / N;
      s.lineTo(x, fn(x) - depth * (i % 2 ? 0.55 : 1));
    }
    return new THREE.ShapeGeometry(s);
  };
  const far = (x: number) => -0.02 + 0.34 * Math.exp(-((x + 0.45) ** 2) / 0.07) + 0.22 * Math.exp(-((x - 0.58) ** 2) / 0.09);
  const mid = (x: number) => -0.2 + 0.28 * Math.exp(-((x + 0.15) ** 2) / 0.05) + 0.18 * Math.exp(-((x - 0.72) ** 2) / 0.06);
  const near = (x: number) => -0.44 + 0.12 * Math.exp(-((x + 0.78) ** 2) / 0.05) + 0.1 * Math.exp(-((x - 0.3) ** 2) / 0.08);
  flat(new THREE.ShapeGeometry(ridgeShape(far)), 0xa9cff5, -0.18);
  flat(snowcap(far, -0.62, -0.28, 0.09), 0xffffff, -0.175);
  flat(snowcap(far, 0.44, 0.72, 0.06), 0xffffff, -0.175);
  flat(new THREE.ShapeGeometry(ridgeShape(mid)), 0x5d9fe6, -0.1);
  flat(snowcap(mid, -0.28, -0.02, 0.07), 0xffffff, -0.095);
  flat(new THREE.ShapeGeometry(ridgeShape(near)), 0x2b78cf, -0.02);

  // Birds (filled chevrons so they stay visible on small screens).
  const birdShape = new THREE.Shape();
  [[-0.1, 0.045], [0, 0], [0.1, 0.045], [0.1, 0.022], [0, -0.022], [-0.1, 0.022]].forEach(([x, y], i) => (i ? birdShape.lineTo(x, y) : birdShape.moveTo(x, y)));
  const birdGeo = new THREE.ShapeGeometry(birdShape);
  const birds = [0, 1, 2].map((i) => {
    const b = new THREE.Mesh(birdGeo, new THREE.MeshBasicMaterial({ color: PALETTE.bird, toneMapped: false }));
    b.scale.setScalar(1 - i * 0.18);
    b.position.set(0, 0.52 - i * 0.07, 0.06 + i * 0.001);
    scenery.add(b);
    return b;
  });

  // Aperture: overlapping silver blades that slide open like a real camera iris.
  // Blades that move past the lens edge are hidden inside the camera body.
  const BLADES = 7;
  const bladeSpan = ((Math.PI * 2) / BLADES) * 1.45;
  const blades = Array.from({ length: BLADES }, (_, k) => {
    const a0 = (k / BLADES) * Math.PI * 2;
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    for (let i = 0; i <= 16; i++) {
      const a = a0 + (bladeSpan * i) / 16;
      s.lineTo(Math.cos(a) * (R + 0.08), Math.sin(a) * (R + 0.08));
    }
    const mesh = new THREE.Mesh(
      new THREE.ShapeGeometry(s),
      new THREE.MeshStandardMaterial({ color: k % 2 ? 0xc9d5e3 : 0xb7c6d8, metalness: 0.75, roughness: 0.32, side: THREE.DoubleSide }),
    );
    // Each blade collapses toward its own point on the rim, so it never leaves the lens.
    const bis = a0 + bladeSpan / 2;
    const rim = new THREE.Vector2(Math.cos(bis) * R, Math.sin(bis) * R);
    mesh.position.set(-rim.x, -rim.y, 0);
    const g = new THREE.Group();
    g.add(mesh);
    g.position.set(rim.x, rim.y, 0.12 + k * 0.003);
    scenery.add(g);
    return { group: g };
  });
  let apertureOpen = -1;
  function setAperture(open: number) {
    if (Math.abs(open - apertureOpen) < 1e-4) return;
    apertureOpen = open;
    for (const b of blades) {
      b.group.scale.setScalar(Math.max(0.001, 1 - open));
      b.group.rotation.z = open * 0.9;
      b.group.visible = open < 0.999;
    }
  }

  // River ribbon: winds from the valley to the bottom of the lens and fades under the rim
  // (it used to spill over the camera body, which read as a second shape).
  const riverCurve = new THREE.CatmullRomCurve3(
    [[0.04, -0.26], [-0.09, -0.5], [0.05, -0.72], [-0.03, -0.93]].map(([x, y]) => new THREE.Vector3(x + LENS.x, y + LENS.y, 0)),
  );
  const RN = 80;
  const rPos: number[] = [];
  const rUv: number[] = [];
  const rIdx: number[] = [];
  for (let i = 0; i <= RN; i++) {
    const t = i / RN;
    const p = riverCurve.getPoint(t);
    const tan = riverCurve.getTangent(t);
    const n = new THREE.Vector3(-tan.y, tan.x, 0);
    const w = 0.03 + 0.19 * Math.pow(t, 1.1);
    rPos.push(p.x + n.x * w, p.y + n.y * w, 0, p.x - n.x * w, p.y - n.y * w, 0);
    rUv.push(0, t, 1, t);
    if (i < RN) {
      const a = i * 2;
      rIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const riverGeo = new THREE.BufferGeometry();
  riverGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
  riverGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
  riverGeo.setIndex(rIdx);
  const riverMap = canvasTexture(64, 256, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.55, 'rgba(235,246,255,0.95)');
    grd.addColorStop(1, 'rgba(235,246,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 256);
    const edge = g.createLinearGradient(0, 0, 64, 0);
    edge.addColorStop(0, 'rgba(160,205,245,0.9)');
    edge.addColorStop(0.18, 'rgba(160,205,245,0)');
    edge.addColorStop(0.82, 'rgba(160,205,245,0)');
    edge.addColorStop(1, 'rgba(160,205,245,0.9)');
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = edge;
    g.fillRect(0, 0, 64, 256);
  });
  const river = new THREE.Mesh(riverGeo, new THREE.MeshBasicMaterial({ map: riverMap, transparent: true, depthWrite: false }));
  river.position.z = FRONT + 0.03;
  river.renderOrder = 2;
  pivot.add(river);
  // Deterministic streaks so the logo looks identical on every load.
  const shimmerMap = canvasTexture(64, 128, (g) => {
    for (let i = 0; i < 9; i++) {
      const r = (k: number) => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
      g.fillStyle = `rgba(255,255,255,${0.25 + r(1) * 0.35})`;
      g.fillRect(14 + r(2) * 36, r(3) * 128, 2 + r(4) * 3, 10 + r(5) * 18);
    }
  });
  shimmerMap.wrapS = shimmerMap.wrapT = THREE.RepeatWrapping;
  shimmerMap.repeat.set(1, 3);
  const shimmer = new THREE.Mesh(riverGeo, lightBlend(new THREE.MeshBasicMaterial({ map: shimmerMap, transparent: true, depthWrite: false, opacity: 0.35 })) as THREE.MeshBasicMaterial);
  shimmer.position.z = FRONT + 0.035;
  shimmer.renderOrder = 3;
  pivot.add(shimmer);

  // Glass is suggested by a moving glint (a dome mesh showed a hard edge when the camera swayed).
  const glint = glowSprite(0xffffff, 0.7, 0);
  glint.renderOrder = 5;
  pivot.add(glint);
  const flash = glowSprite(0xfff4e0, 0.2, 0);
  flash.position.set(1.3, 0.75, FRONT + 0.3);
  flash.renderOrder = 6;
  pivot.add(flash);


  /** Wraps x into [-span/2, span/2) so drifting elements loop across the lens. */
  const wrap = (x: number, span: number) => ((((x + span / 2) % span) + span) % span) - span / 2;

  // Intro (~1.9 s, short enough to finish on the splash screen):
  //   0.00–0.60 camera swings in · 0.25–0.80 lens barrel slides out
  //   0.55–1.15 aperture blades open · 0.85–1.60 sun rises, river flows out
  //   1.55–1.90 shutter flash · then idle sway, clouds, birds and glints.
  function update(t: number, now: number) {
    const a = seg(t, 0, 0.6);
    const pop = easeOutBack(a);
    pivot.scale.setScalar(Math.max(0.001, 0.55 + 0.45 * pop));
    const idle = seg(t, 1.8, 2.6);
    pivot.rotation.y = (1 - easeOutCubic(a)) * -1.25 + Math.sin(now * 0.55) * 0.16 * idle;
    pivot.rotation.x = Math.sin(now * 0.42) * 0.035 * idle;
    logo.position.y = Math.sin(now * 0.9) * 0.05 * idle + (1 - easeOutCubic(a)) * -0.4;

    const b = easeOutBack(seg(t, 0.25, 0.8));
    barrelPivot.position.z = -0.45 * (1 - b);
    barrelPivot.rotation.z = (1 - b) * 1.2;

    setAperture(easeInOut(seg(t, 0.55, 1.15)));

    const s = easeOutCubic(seg(t, 0.85, 1.6));
    sunGroup.position.y = -0.3 + 0.5 * s;
    rays.rotation.z = now * 0.15;
    rays.material.opacity = 0.32 * s;
    sunGlow.material.opacity = 0.75 * s * (0.85 + 0.15 * Math.sin(now * 2));

    clouds.forEach((c) => {
      c.mesh.position.x = wrap(now * c.speed + c.offset, 2.6);
      c.mesh.position.y = c.y;
    });
    birds.forEach((bd, i) => {
      bd.visible = t > 1.0;
      bd.position.x = wrap(now * 0.08 + i * 0.16 - 0.5, 1.5);
      bd.scale.y = (1 - i * 0.18) * (0.55 + 0.6 * Math.abs(Math.sin(now * 5 + i)));
    });

    const rv = easeInOut(seg(t, 0.9, 1.6));
    riverGeo.setDrawRange(0, Math.floor(RN * rv) * 6);
    shimmerMap.offset.y = -now * 0.35;

    const f = seg(t, 1.55, 1.9);
    flash.material.opacity = 0.85 * Math.sin(f * Math.PI);
    flash.scale.setScalar(0.2 + 1.3 * Math.sin(f * Math.PI));
    const gw = seg((now % 4.5) / 4.5, 0, 0.25);
    glint.material.opacity = t > 1.9 ? Math.sin(gw * Math.PI) * 0.8 : 0;
    glint.position.set(LENS.x - 0.6 + gw * 1.1, LENS.y + 0.55 - gw * 0.5, 0.75);
    sweep.intensity = t > 1.9 ? 6 * Math.sin(gw * Math.PI) : 0;
    sweep.position.set(-2.5 + gw * 5, 1.5, 2.2);
  }

  return {
    update,
    render: () => renderer.render(scene, camera),
    resize(width, height) {
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },
    setStillPose() {
      update(INTRO_SECONDS + 2, 0);
      pivot.rotation.set(0, -0.14, 0);
      logo.position.y = 0;
      glint.material.opacity = 0;
      sweep.intensity = 0;
    },
    dispose() {
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = mesh.material ? ([] as THREE.Material[]).concat(mesh.material) : [];
        mats.forEach((m) => {
          (m as THREE.MeshBasicMaterial).map?.dispose();
          m.dispose();
        });
      });
      envTarget.dispose();
      renderer.dispose();
    },
  };
}
