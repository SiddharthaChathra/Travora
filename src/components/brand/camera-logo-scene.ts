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
export const INTRO_SECONDS = 3.4;

const PALETTE = {
  body: 0x1d6fd1,
  ring: 0xe8eef5,
  accent: 0xff7a59,
  sun: 0xffb347,
  inner: 0x0f2a4d,
  iris: 0x0b2f66,
  ridgeFar: 0x8fbfe9,
  ridgeMid: 0x3f7fc0,
  ridgeNear: 0x1d5aa6,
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
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.set(size, size, 1);
  return s;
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;

  const scene = new THREE.Scene();
  const envTarget = studioEnvironment(renderer);
  scene.environment = envTarget.texture;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  // Framed so the camera fills ~85% of a 4:3 box, with room for the intro swing.
  camera.position.set(0, 0.15, 7.7);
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
  const LENS = new THREE.Vector2(-0.12, -0.12);
  const LR = 1.08;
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
    new THREE.MeshPhysicalMaterial({ color: PALETTE.inner, roughness: 0.05, clearcoat: 1, metalness: 0.2 }),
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

  // Landscape inside the lens.
  const scenery = new THREE.Group();
  scenery.position.set(LENS.x, LENS.y, 0);
  pivot.add(scenery);
  const R = LR - 0.02;
  const skyMap = canvasTexture(4, 256, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, '#9fd0ff');
    grd.addColorStop(0.55, '#e4f3ff');
    grd.addColorStop(0.75, '#ffe9cf');
    grd.addColorStop(1, '#ffffff');
    g.fillStyle = grd;
    g.fillRect(0, 0, 4, 256);
  });
  const sky = new THREE.Mesh(new THREE.CircleGeometry(R, 72), new THREE.MeshBasicMaterial({ map: skyMap }));
  sky.position.z = -0.25;
  scenery.add(sky);
  const sun = new THREE.Mesh(new THREE.CircleGeometry(0.27, 48), new THREE.MeshBasicMaterial({ color: PALETTE.sun }));
  sun.position.set(0.38, 0.12, -0.2);
  scenery.add(sun);
  const sunGlow = glowSprite(PALETTE.sun, 1.5, 0.7);
  sunGlow.position.set(0.38, 0.12, -0.19);
  scenery.add(sunGlow);
  const ridge = (fn: (x: number) => number, hex: number, z: number) => {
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
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshStandardMaterial({ color: hex, roughness: 0.9 }));
    m.position.z = z;
    scenery.add(m);
  };
  ridge((x) => -0.02 + 0.32 * Math.exp(-((x + 0.45) ** 2) / 0.08) + 0.22 * Math.exp(-((x - 0.55) ** 2) / 0.1), PALETTE.ridgeFar, -0.14);
  ridge((x) => -0.22 + 0.26 * Math.exp(-((x + 0.2) ** 2) / 0.06) + 0.2 * Math.exp(-((x - 0.7) ** 2) / 0.07), PALETTE.ridgeMid, -0.06);
  ridge((x) => -0.42 + 0.14 * Math.exp(-((x + 0.75) ** 2) / 0.05) + 0.12 * Math.exp(-((x - 0.25) ** 2) / 0.09), PALETTE.ridgeNear, 0.02);
  const birds = [0, 1].map((i) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.07, 0.03, 0, 0, 0, 0, 0, 0, 0, 0.07, 0.03, 0], 3));
    const b = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: PALETTE.bird }));
    b.position.set(-0.35 + i * 0.22, 0.45 - i * 0.08, 0.08);
    scenery.add(b);
    return b;
  });

  // Aperture that opens to reveal the scene.
  const irisMat = new THREE.MeshStandardMaterial({ color: PALETTE.iris, roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide });
  const iris = new THREE.Mesh(new THREE.RingGeometry(0.001, R + 0.02, 72), irisMat);
  iris.position.z = 0.14;
  scenery.add(iris);

  // River ribbon: from the valley, out of the lens and over the camera body.
  const riverCurve = new THREE.CatmullRomCurve3(
    [[0.05, -0.28], [-0.12, -0.5], [0.08, -0.76], [-0.16, -1.02], [-0.5, -1.22], [-0.85, -1.36]].map(([x, y]) => new THREE.Vector3(x + LENS.x, y + LENS.y, 0)),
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
    const w = 0.025 + 0.2 * Math.pow(t, 1.4);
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
  const shimmer = new THREE.Mesh(riverGeo, new THREE.MeshBasicMaterial({ map: shimmerMap, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.35 }));
  shimmer.position.z = FRONT + 0.035;
  shimmer.renderOrder = 3;
  pivot.add(shimmer);

  // Glass dome, glint and shutter flash.
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.75, 64, 20, 0, Math.PI * 2, 0, 0.6),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.07, clearcoat: 1, envMapIntensity: 1.2, depthWrite: false }),
  );
  dome.rotation.x = Math.PI / 2;
  dome.position.set(LENS.x, LENS.y, 0.66 - 1.75 * Math.cos(0.6) + 0.02);
  dome.renderOrder = 4;
  pivot.add(dome);
  const glint = glowSprite(0xffffff, 0.7, 0);
  glint.renderOrder = 5;
  pivot.add(glint);
  const flash = glowSprite(0xfff4e0, 0.2, 0);
  flash.position.set(1.3, 0.75, FRONT + 0.3);
  flash.renderOrder = 6;
  pivot.add(flash);

  const shadow = glowSprite(0x0b2f66, 1, 0);
  shadow.material.blending = THREE.NormalBlending;
  shadow.position.set(0, -2.0, -0.6);
  shadow.scale.set(5.4, 1.1, 1);
  logo.add(shadow);

  let irisRadius = -1;
  function setIris(open: number) {
    if (Math.abs(open - irisRadius) < 1e-4) return;
    irisRadius = open;
    iris.geometry.dispose();
    iris.geometry = new THREE.RingGeometry(Math.max(0.001, open * (R + 0.02)), R + 0.03, 72);
    iris.visible = open < 0.999;
  }

  function update(t: number, now: number) {
    const a = seg(t, 0, 0.95);
    const pop = easeOutBack(a);
    pivot.scale.setScalar(Math.max(0.001, 0.55 + 0.45 * pop));
    const idle = seg(t, 3.2, 4.2);
    pivot.rotation.y = (1 - easeOutCubic(a)) * -1.25 + Math.sin(now * 0.55) * 0.22 * idle;
    pivot.rotation.x = 0.08 + Math.sin(now * 0.42) * 0.05 * idle;
    logo.position.y = 0.15 + Math.sin(now * 0.9) * 0.06 * idle + (1 - easeOutCubic(a)) * -0.4;
    shadow.material.opacity = 0.16 * a;
    shadow.scale.x = 5.4 - Math.sin(now * 0.9) * 0.25 * idle;

    const b = easeOutBack(seg(t, 0.45, 1.25));
    barrelPivot.position.z = -0.45 * (1 - b);
    barrelPivot.rotation.z = (1 - b) * 1.2;

    const ir = easeInOut(seg(t, 1.0, 1.85));
    setIris(ir);
    iris.rotation.z = ir * 1.6;

    const s = easeOutCubic(seg(t, 1.4, 2.6));
    sun.position.y = -0.45 + 0.6 * s;
    sunGlow.position.y = sun.position.y;
    sunGlow.material.opacity = 0.7 * s * (0.85 + 0.15 * Math.sin(now * 2));
    birds.forEach((bd, i) => {
      bd.visible = t > 1.8;
      bd.position.x = -0.35 + i * 0.22 + ((now * 0.06 + i * 0.1) % 0.6) - 0.1;
      bd.scale.y = 0.6 + 0.6 * Math.abs(Math.sin(now * 5 + i));
    });

    const rv = easeInOut(seg(t, 1.6, 2.7));
    riverGeo.setDrawRange(0, Math.floor(RN * rv) * 6);
    shimmerMap.offset.y = -now * 0.35;

    const f = seg(t, 2.7, 3.15);
    flash.material.opacity = Math.sin(f * Math.PI);
    flash.scale.setScalar(0.2 + 3.2 * Math.sin(f * Math.PI));
    const gw = seg((now % 4.5) / 4.5, 0, 0.25);
    glint.material.opacity = t > 3 ? Math.sin(gw * Math.PI) * 0.9 : 0;
    glint.position.set(LENS.x - 0.6 + gw * 1.1, LENS.y + 0.55 - gw * 0.5, 0.75);
    sweep.intensity = t > 3 ? 6 * Math.sin(gw * Math.PI) : 0;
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
      pivot.rotation.set(0.06, -0.18, 0);
      logo.position.y = 0.1;
      shadow.visible = false;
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
