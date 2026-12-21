/* The background, drawn live: a wire pipeline with neon dots running along it.
 *
 * The still plate (`/pipe-plate.svg`) is the same pipeline drawn once, and it stays as the picture a
 * visitor gets when the browser has no WebGL or the system asks for reduced motion. This module
 * lays the live scene over it: the pipes are a wireframe mesh, and every dot is clamped to the
 * polyline it belongs to, so it rounds the elbow of its own pipe and never cuts the corner.
 *
 * Four draw calls — the pipe wire, the dot heads, the trails, and nothing else.
 */
import * as THREE from 'three';

type Vec3 = readonly [number, number, number];

const CYAN: readonly [number, number, number] = [0.32, 0.78, 1.0];
const ORANGE: readonly [number, number, number] = [0.96, 0.51, 0.13];

const PIPE_RADIUS = 0.22;
const RING_STEP = 0.34;
const RING_SIDES = 14;
const TRAIL = 8;
const TRAIL_SPAN = 0.55;

export const PIPES: readonly Vec3[][] = [
  [
    [-7.2, -1.55, -0.8],
    [-2.3, -1.55, -0.8],
    [-2.3, 0.75, -0.8],
    [2.6, 0.75, -0.8],
    [2.6, -2.4, -0.8],
  ],
  [
    [-6.4, 1.85, -3.1],
    [-0.4, 1.85, -3.1],
    [-0.4, -2.5, -3.1],
  ],
  [
    [-6.0, -0.5, -4.9],
    [5.2, -0.5, -4.9],
  ],
  [
    [-4.6, 2.6, -6.4],
    [4.4, 2.6, -6.4],
    [4.4, 0.4, -6.4],
  ],
];

interface Path {
  pts: Float32Array;
  cum: Float32Array;
  total: number;
}

interface Dot {
  path: Path;
  at: number;
  speed: number;
  colour: readonly [number, number, number];
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(a: Vec3): Vec3 {
  const len = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / len, a[1] / len, a[2] / len];
}

/** Every waypoint joined by straight runs, with the arc length at each sample. */
function buildPath(waypoints: readonly Vec3[], step = 0.22): Path {
  const pts: number[] = [];
  const cum: number[] = [];
  let length = 0;
  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const run = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const steps = Math.max(1, Math.round(run / step));
    for (let s = i === 0 ? 0 : 1; s <= steps; s += 1) {
      const t = s / steps;
      pts.push(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
      cum.push(length + run * t);
    }
    length += run;
  }
  return { pts: Float32Array.from(pts), cum: Float32Array.from(cum), total: length };
}

function pointAt(path: Path, distance: number, out: number[]): void {
  const want = Math.min(Math.max(distance, 0), path.total);
  let lo = 0;
  let hi = path.cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (path.cum[mid] <= want) lo = mid;
    else hi = mid;
  }
  const span = path.cum[hi] - path.cum[lo] || 1;
  const t = (want - path.cum[lo]) / span;
  out[0] = path.pts[lo * 3] + (path.pts[hi * 3] - path.pts[lo * 3]) * t;
  out[1] = path.pts[lo * 3 + 1] + (path.pts[hi * 3 + 1] - path.pts[lo * 3 + 1]) * t;
  out[2] = path.pts[lo * 3 + 2] + (path.pts[hi * 3 + 2] - path.pts[lo * 3 + 2]) * t;
}

/** The wire: a rail at the four compass points of each run, and a ring every RING_STEP. */
function buildWire(waypoints: readonly Vec3[]): { positions: number[]; colours: number[] } {
  const positions: number[] = [];
  const colours: number[] = [];
  const push = (a: Vec3, b: Vec3, brightness: number) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    for (let v = 0; v < 2; v += 1) {
      colours.push(CYAN[0] * brightness, CYAN[1] * brightness, CYAN[2] * brightness);
    }
  };
  for (let i = 0; i < waypoints.length - 1; i += 1) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const dir = norm(sub(b, a));
    // a riser is parallel to the world up vector, so it takes a different reference
    const side = norm(cross(dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const up = norm(cross(side, dir));
    const run = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const rail = (angle: number): Vec3 => [
      side[0] * Math.cos(angle) * PIPE_RADIUS + up[0] * Math.sin(angle) * PIPE_RADIUS,
      side[1] * Math.cos(angle) * PIPE_RADIUS + up[1] * Math.sin(angle) * PIPE_RADIUS,
      side[2] * Math.cos(angle) * PIPE_RADIUS + up[2] * Math.sin(angle) * PIPE_RADIUS,
    ];
    for (let k = 0; k < 4; k += 1) {
      const offset = rail((k * Math.PI) / 2);
      push(
        [a[0] + offset[0], a[1] + offset[1], a[2] + offset[2]],
        [b[0] + offset[0], b[1] + offset[1], b[2] + offset[2]],
        0.42,
      );
    }
    const rings = Math.max(1, Math.round(run / RING_STEP));
    for (let r = 0; r <= rings; r += 1) {
      const t = r / rings;
      const cx = a[0] + (b[0] - a[0]) * t;
      const cy = a[1] + (b[1] - a[1]) * t;
      const cz = a[2] + (b[2] - a[2]) * t;
      for (let s = 0; s < RING_SIDES; s += 1) {
        const t0 = (s / RING_SIDES) * Math.PI * 2;
        const t1 = ((s + 1) / RING_SIDES) * Math.PI * 2;
        const p0 = rail(t0);
        const p1 = rail(t1);
        push(
          [cx + p0[0], cy + p0[1], cz + p0[2]],
          [cx + p1[0], cy + p1[1], cz + p1[2]],
          0.30,
        );
      }
    }
  }
  return { positions, colours };
}

function glowSprite(): THREE.Texture {
  const size = 64;
  const plate = document.createElement('canvas');
  plate.width = size;
  plate.height = size;
  const ctx = plate.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.16, 'rgba(220,244,255,0.75)');
  grad.addColorStop(0.42, 'rgba(120,205,255,0.20)');
  grad.addColorStop(1, 'rgba(60,160,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(plate);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Runs the scene on the canvas. Returns a stop function. */
export function startPipeScene(canvas: HTMLCanvasElement): () => void {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (calm.matches) return () => {};

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'low-power',
    });
  } catch {
    return () => {};
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 40);
  camera.position.set(0.2, 0.15, 8.4);
  camera.lookAt(0, 0.1, -2.2);

  const rig = new THREE.Group();
  scene.add(rig);

  const wirePositions: number[] = [];
  const wireColours: number[] = [];
  const paths: Path[] = [];
  for (const pipe of PIPES) {
    const wire = buildWire(pipe);
    wirePositions.push(...wire.positions);
    wireColours.push(...wire.colours);
    paths.push(buildPath(pipe));
  }

  const wireGeometry = new THREE.BufferGeometry();
  wireGeometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(wirePositions), 3));
  wireGeometry.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(wireColours), 3));
  const wire = new THREE.LineSegments(
    wireGeometry,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  rig.add(wire);

  const dots: Dot[] = [];
  paths.forEach((path, index) => {
    const runs = Math.max(3, Math.round(path.total / 1.25));
    for (let i = 0; i < runs; i += 1) {
      dots.push({
        path,
        at: (i / runs) * path.total + Math.random() * 0.4,
        speed: 0.55 + Math.random() * 0.75,
        colour: index === 0 && i % 3 === 1 ? ORANGE : CYAN,
      });
    }
  });

  const samplesPerDot = TRAIL + 1;
  const dotPositions = new Float32Array(Math.max(1, dots.length * samplesPerDot) * 3);
  const dotColours = new Float32Array(Math.max(1, dots.length * samplesPerDot) * 3);
  const dotGeometry = new THREE.BufferGeometry();
  dotGeometry.setAttribute('position', new THREE.BufferAttribute(dotPositions, 3));
  dotGeometry.setAttribute('color', new THREE.BufferAttribute(dotColours, 3));
  const dotMaterial = new THREE.PointsMaterial({
    map: glowSprite(),
    vertexColors: true,
    size: 0.85,
    sizeAttenuation: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(dotGeometry, dotMaterial);
  points.frustumCulled = false; // all-zero first buffer: three would cache an empty bounding sphere
  rig.add(points);

  const scratch = [0, 0, 0];
  function drawDots(): void {
    let p = 0;
    for (const dot of dots) {
      const span = Math.min(TRAIL_SPAN, dot.path.total * 0.5);
      for (let i = 0; i < samplesPerDot; i += 1) {
        const back = span * (1 - i / TRAIL);
        pointAt(dot.path, dot.at - back, scratch);
        dotPositions[p] = scratch[0];
        dotPositions[p + 1] = scratch[1];
        dotPositions[p + 2] = scratch[2];
        const weight = Math.pow(i / TRAIL, 1.6);
        dotColours[p] = dot.colour[0] * weight;
        dotColours[p + 1] = dot.colour[1] * weight;
        dotColours[p + 2] = dot.colour[2] * weight;
        p += 3;
      }
    }
    dotGeometry.attributes.position.needsUpdate = true;
    dotGeometry.attributes.color.needsUpdate = true;
  }

  function resize(): void {
    const width = canvas.clientWidth || window.innerWidth;
    const height = canvas.clientHeight || window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }

  let running = false;
  let last = 0;
  let drift = 0;

  function frame(now: number): void {
    if (!running) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    drift += dt;
    for (const dot of dots) {
      dot.at += dot.speed * dt;
      if (dot.at - TRAIL_SPAN > dot.path.total) dot.at = 0;
    }
    rig.rotation.z = Math.sin(drift * 0.06) * 0.004;
    rig.position.y = Math.sin(drift * 0.09) * 0.05;
    drawDots();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  function start(): void {
    if (running) return;
    running = true;
    last = 0;
    requestAnimationFrame(frame);
  }

  function stop(): void {
    running = false;
  }

  drawDots();
  resize();
  canvas.classList.add('is-on');

  window.addEventListener('resize', resize, { passive: true });

  const watch = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => (entry.isIntersecting ? start() : stop()));
    },
    { threshold: 0.01 },
  );
  watch.observe(canvas);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else start();
  });

  calm.addEventListener('change', (event) => {
    if (event.matches) {
      stop();
      canvas.classList.remove('is-on');
    } else {
      canvas.classList.add('is-on');
      start();
    }
  });

  return () => {
    stop();
    watch.disconnect();
    renderer.dispose();
  };
}
