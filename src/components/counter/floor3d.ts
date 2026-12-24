// Realistic 3D tables with sofas for the counter's floor plan (three.js). Browser-only:
// textures are drawn on <canvas> the first time they're needed.
//
// buildSet({ seats, status, occupied }) → THREE.Group, table centred at the origin, long side along X.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { FloorStatus } from "@/lib/api-types";
import { footprint, tableLength, type Turn } from "@/lib/layout";
import { currentBrandColor } from "@/lib/theme-color";
import { STATUS } from "./status";

export { THREE };

/* ---------- procedural textures (made once, shared) ---------- */

let seed = 7;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat: [number, number] = [1, 1]) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 4;
  return t;
}

function lazy<T>(make: () => T) {
  let v: T | undefined;
  return () => (v ??= make());
}

const woodTex = lazy(() =>
  canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = "#b98a5e";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const y = rand() * h, a = 0.05 + rand() * 0.12;
      g.strokeStyle = rand() > 0.5 ? `rgba(120,78,44,${a})` : `rgba(230,190,140,${a})`;
      g.lineWidth = 0.6 + rand() * 2.2;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x / 60 + i) * 2.5);
      g.stroke();
    }
  }),
);

const fabricTex = lazy(() =>
  canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(0,0,0,${rand() * 0.05})`;
      g.fillRect(rand() * w, rand() * h, 1, 1);
    }
    for (let y = 0; y < h; y += 2) {
      g.fillStyle = "rgba(0,0,0,0.025)";
      g.fillRect(0, y, w, 1);
    }
  }, [3, 3]),
);

/** Bright, slightly speckled floor (the approved "rugs" look). */
export const floorTex = lazy(() =>
  canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#fbfaf7";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = `rgba(120,110,95,${rand() * 0.025})`;
      g.fillRect(rand() * w, rand() * h, 2, 2);
    }
  }, [10, 10]),
);

export function floorMaterial(repeat = 10) {
  const map = floorTex().clone();
  map.repeat.set(repeat, repeat);
  map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.9, emissive: "#ffffff", emissiveIntensity: 0.42 });
}

const rugTex = lazy(() => {
  const t = canvasTex(512, 512, (g, W, H) => {
    g.fillStyle = "#e9dcc3";
    g.beginPath();
    g.roundRect(8, 8, W - 16, H - 16, 70);
    g.fill();
    for (let i = 0; i < 6000; i++) {
      g.fillStyle = `rgba(120,100,70,${rand() * 0.06})`;
      g.fillRect(8 + rand() * (W - 16), 8 + rand() * (H - 16), 2, 1);
    }
    g.strokeStyle = "#cdb995";
    g.lineWidth = 10;
    g.beginPath();
    g.roundRect(34, 34, W - 68, H - 68, 52);
    g.stroke();
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
});

/* ---------- materials (shared) ---------- */

const M = lazy(() => ({
  wood: new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.48 }),
  woodEdge: new THREE.MeshStandardMaterial({ color: "#8d6440", roughness: 0.55 }),
  metal: new THREE.MeshStandardMaterial({ color: "#1d1d1d", roughness: 0.35, metalness: 0.7 }),
  frame: new THREE.MeshStandardMaterial({ color: "#6d7a58", roughness: 0.85, map: fabricTex() }),
  cushion: new THREE.MeshStandardMaterial({ color: "#e4ddcf", roughness: 0.95, map: fabricTex() }),
  back: new THREE.MeshStandardMaterial({ color: "#d8d0bf", roughness: 0.95, map: fabricTex() }),
  plate: new THREE.MeshStandardMaterial({ color: "#fbfbf9", roughness: 0.25 }),
  glass: new THREE.MeshStandardMaterial({ color: "#e6f2f4", roughness: 0.05, transparent: true, opacity: 0.45 }),
  water: new THREE.MeshStandardMaterial({ color: "#cfe6ea", roughness: 0.1, transparent: true, opacity: 0.55 }),
  napkin: new THREE.MeshStandardMaterial({ color: "#eef0e6", roughness: 0.9 }),
  plant: new THREE.MeshStandardMaterial({ color: "#5f8a3a", roughness: 0.8 }),
  rug: new THREE.MeshStandardMaterial({ map: rugTex(), transparent: true, roughness: 1 }),
  food: ["#c8742e", "#d9a441", "#b5502a", "#8f5a2a", "#e0b85c", "#a8632d"].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 })),
}));

const glowMats = new Map<string, THREE.MeshBasicMaterial>();
/** Soft coloured light on the floor around a busy table (one texture per colour). */
function glowMaterial(color: string) {
  let m = glowMats.get(color);
  if (!m) {
    const tex = canvasTex(512, 512, (g, W, H) => {
      const pad = 70;
      g.shadowColor = color;
      g.shadowBlur = 60;
      g.strokeStyle = color;
      g.lineWidth = 10;
      g.globalAlpha = 0.9;
      g.beginPath();
      g.roundRect(pad, pad, W - 2 * pad, H - 2 * pad, 120);
      g.stroke();
      g.globalAlpha = 0.1;
      g.fillStyle = color;
      g.fill();
    });
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    glowMats.set(color, m);
  }
  return m;
}

/* ---------- geometry helpers ---------- */

function rbox(w: number, h: number, d: number, r: number, mat: THREE.Material) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)), mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}
function cyl(rt: number, rb: number, h: number, mat: THREE.Material, seg = 24) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}
function flat(w: number, d: number, mat: THREE.Material, y: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  return m;
}

/** Food is on the plates once it has been served. */
const FOOD_ON: FloorStatus[] = ["eating", "bill", "cleaning"];

/* ---------- one table with a sofa on each long side ---------- */

/** Sofas take the shop's theme colour (a soft fabric shade of it); set before each table is built. */
function syncThemeMaterials() {
  M().frame.color.set(currentBrandColor("--color-sofa", "#6d7a58"));
}

export function buildSet({ seats, status = "free", occupied = false, glow = true, rug = true }: {
  seats: number;
  status?: FloorStatus;
  occupied?: boolean;
  glow?: boolean;
  rug?: boolean;
}) {
  syncThemeMaterials();
  const m = M();
  const g = new THREE.Group();
  const back = Math.ceil(seats / 2), front = Math.floor(seats / 2);
  const L = tableLength(seats), D = 0.8, H = 0.75;

  // table: wood top with a darker edge, black metal legs
  const top = rbox(L, 0.05, D, 0.02, m.wood);
  top.position.y = H;
  g.add(top);
  const edge = rbox(L - 0.02, 0.02, D - 0.02, 0.01, m.woodEdge);
  edge.position.y = H - 0.035;
  g.add(edge);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = cyl(0.022, 0.018, H - 0.05, m.metal, 12);
      leg.position.set(sx * (L / 2 - 0.12), (H - 0.05) / 2, sz * (D / 2 - 0.12));
      g.add(leg);
    }
  }

  // sofas (booth style): base frame, one cushion per seat, back cushions
  const sofa = (n: number, side: number) => {
    if (!n) return;
    const s = new THREE.Group();
    const SL = L + 0.1, seatD = 0.58, z0 = D / 2 + 0.12 + seatD / 2;
    const base = rbox(SL, 0.36, seatD, 0.05, m.frame);
    base.position.set(0, 0.18, 0);
    s.add(base);
    const backW = rbox(SL, 0.8, 0.16, 0.06, m.frame);
    backW.position.set(0, 0.4, seatD / 2 + 0.06);
    s.add(backW);
    for (const ax of [-1, 1]) {
      const arm = rbox(0.12, 0.62, seatD + 0.16, 0.05, m.frame);
      arm.position.set(ax * (SL / 2 + 0.04), 0.31, 0.06);
      s.add(arm);
    }
    const cw = SL / n;
    for (let i = 0; i < n; i++) {
      const x = -SL / 2 + cw * (i + 0.5);
      const c = rbox(cw - 0.03, 0.14, seatD - 0.06, 0.06, m.cushion);
      c.position.set(x, 0.43, -0.02);
      s.add(c);
      const b = rbox(cw - 0.05, 0.36, 0.13, 0.06, m.back);
      b.position.set(x, 0.67, seatD / 2 - 0.05);
      b.rotation.x = -0.12;
      s.add(b);
    }
    s.position.z = side * z0;
    if (side < 0) s.rotation.y = Math.PI;
    g.add(s);
  };
  sofa(back, -1);
  sofa(front, 1);

  // place settings: plate (+ food once served) and a glass for each guest, folded napkins at a free table
  const food = FOOD_ON.includes(status);
  const place = (i: number, n: number, side: number) => {
    const x = -L / 2 + (L / n) * (i + 0.5), z = side * (D / 2 - 0.2);
    if (occupied) {
      const p = cyl(0.11, 0.09, 0.015, m.plate);
      p.position.set(x, H + 0.033, z);
      g.add(p);
      if (food) {
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 10), m.food[(i * 3 + (side > 0 ? 2 : 0)) % m.food.length]);
        f.scale.set(1, 0.38, 1);
        f.position.set(x, H + 0.05, z);
        f.castShadow = true;
        g.add(f);
      }
      const gl = cyl(0.03, 0.026, 0.11, m.glass, 16);
      gl.position.set(x + 0.15, H + 0.08, z - side * 0.05);
      g.add(gl);
      const wa = cyl(0.027, 0.024, 0.06, m.water, 16);
      wa.position.set(x + 0.15, H + 0.058, z - side * 0.05);
      g.add(wa);
    } else {
      const nap = rbox(0.12, 0.012, 0.17, 0.004, m.napkin);
      nap.position.set(x, H + 0.032, z);
      g.add(nap);
    }
  };
  for (let i = 0; i < back; i++) place(i, back, -1);
  for (let i = 0; i < front; i++) place(i, Math.max(front, 1), 1);

  // small vase in the middle
  const vase = cyl(0.035, 0.03, 0.12, m.plate, 16);
  vase.position.set(0, H + 0.085, 0);
  g.add(vase);
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), m.plant);
  leaf.position.set(0, H + 0.18, 0);
  leaf.scale.set(1, 1.3, 1);
  leaf.castShadow = true;
  g.add(leaf);

  if (rug) {
    const r = flat(L + 1.7, D + 2 * 0.76 + 1.0, m.rug, 0.003);
    r.receiveShadow = true;
    g.add(r);
  }
  if (glow && status !== "free") g.add(flat(L + 1.5, D + 2 * 0.7 + 1.3, glowMaterial(STATUS[status].color), 0.006));
  return g;
}

/* ---------- outlines on the floor (edit mode) ---------- */

const outlineMats = new Map<string, THREE.MeshBasicMaterial>();
/** Rounded outline the size of a table's footprint: drop spot, old spot, selection. */
export function outline(seats: number, turn: Turn, style: "drop" | "blocked" | "was" | "selected") {
  const f = footprint(seats, turn);
  const brand = currentBrandColor(); // the shop's own theme colour
  const key = `${style}-${f.w.toFixed(2)}-${f.d.toFixed(2)}-${style === "drop" ? brand : style === "selected" ? currentBrandColor("--color-ink-text", "#141414") : ""}`;
  let mat = outlineMats.get(key);
  if (!mat) {
    const S = { drop: [brand, 0.16, true, 11], blocked: ["#f26b3a", 0.14, true, 11], was: ["#9a9a92", 0.05, true, 9], selected: [currentBrandColor("--color-ink-text", "#141414"), 0.04, false, 10] } as const;
    const [color, fill, dashed, width] = S[style];
    const c = document.createElement("canvas");
    c.width = Math.round(f.w * 110);
    c.height = Math.round(f.d * 110);
    const g = c.getContext("2d")!;
    g.beginPath();
    g.roundRect(10, 10, c.width - 20, c.height - 20, 60);
    g.globalAlpha = fill;
    g.fillStyle = color;
    g.fill();
    g.globalAlpha = 1;
    if (dashed) g.setLineDash([30, 20]);
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false });
    outlineMats.set(key, mat);
  }
  return flat(f.w, f.d, mat, 0.012);
}

/** Frees the geometries of a table set (materials and textures are shared and kept). */
export function disposeSet(o: THREE.Object3D) {
  o.traverse((x) => {
    if (x instanceof THREE.Mesh) x.geometry.dispose();
  });
}

/* ---------- renderer + lights ---------- */

export function makeRenderer(canvas: HTMLCanvasElement) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.22;
  r.outputColorSpace = THREE.SRGBColorSpace;
  return r;
}

export function addLights(scene: THREE.Scene, shadowMap = 2048) {
  scene.add(new THREE.HemisphereLight("#ffffff", "#d8d2c6", 1.25));
  const sun = new THREE.DirectionalLight("#fff6ea", 2.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowMap, shadowMap);
  sun.shadow.radius = 6;
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight("#eef4ff", 0.55);
  fill.position.set(8, 6, -4);
  scene.add(fill);
  /** Points the sun's shadows at an area of the floor (centre + half size). */
  const aim = (cx: number, cz: number, span: number) => {
    sun.position.set(cx - 6, 12, cz + 8);
    sun.target.position.set(cx, 0, cz);
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 40 + span });
    sun.shadow.camera.updateProjectionMatrix();
  };
  aim(0, 0, 12);
  return aim;
}
