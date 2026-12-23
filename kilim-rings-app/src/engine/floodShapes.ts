/**
 * Board shapes for flood mode, all in the 400x400 view box centred on (0,0) with a hub in the middle.
 * ring: k rings of n wedges; square: an s x s grid (s odd) whose centre cell is the hub;
 * hex: hexagons up to `size` steps from the central hexagon (the hub).
 */
import { innerFor, pt, ringRadii, wedge } from './geometry';
import { neighbours, type FloodGraph } from './flood';

export type FloodShape = { kind: 'ring'; k: number; n: number } | { kind: 'square'; size: number } | { kind: 'hex'; size: number };

export interface FloodGeo extends FloodGraph {
  /** SVG path per cell */
  paths: string[];
  /** cell centre, for the motif and for taps */
  centers: [number, number][];
  /** motif size */
  motif: number;
  /** rotation of the motif per cell (wedges point outwards) */
  angle: number[];
  hubR: number;
}

const f = (v: number) => v.toFixed(2);

function ringGeo(k: number, n: number): FloodGeo {
  const radii = ringRadii(k);
  const step = 360 / n;
  const paths: string[] = [], centers: [number, number][] = [], angle: number[] = [];
  for (let r = 0; r < k; r++) {
    for (let j = 0; j < n; j++) {
      paths.push(wedge(radii[r][0], radii[r][1], j * step + 0.6, (j + 1) * step - 0.6));
      centers.push(pt((radii[r][0] + radii[r][1]) / 2, (j + 0.5) * step));
      angle.push((j + 0.5) * step);
    }
  }
  const inner = Array.from({ length: n }, (_, j) => (k - 1) * n + j);
  return { nb: neighbours(k, n), inner, paths, centers, angle, motif: (radii[0][1] - radii[0][0]) * 0.26, hubR: innerFor(k) - 6 };
}

function squareGeo(s: number): FloodGeo {
  const cs = 384 / s;
  const mid = (s - 1) / 2;
  const id = new Map<string, number>();
  const cellsRC: [number, number][] = [];
  for (let r = 0; r < s; r++) for (let c = 0; c < s; c++) {
    if (r === mid && c === mid) continue;
    id.set(`${r},${c}`, cellsRC.length);
    cellsRC.push([r, c]);
  }
  const at = (r: number, c: number) => id.get(`${r},${c}`);
  const nb = cellsRC.map(([r, c]) =>
    [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]].map(([a, b]) => at(a, b)).filter((x): x is number => x !== undefined));
  const inner = [[mid - 1, mid], [mid + 1, mid], [mid, mid - 1], [mid, mid + 1]].map(([a, b]) => at(a, b)!);
  const paths = cellsRC.map(([r, c]) => {
    const x = -192 + c * cs + 1.5, y = -192 + r * cs + 1.5, w = cs - 3;
    return `M${f(x)} ${f(y)}h${f(w)}v${f(w)}h${f(-w)}Z`;
  });
  const centers = cellsRC.map(([r, c]) => [-192 + (c + 0.5) * cs, -192 + (r + 0.5) * cs] as [number, number]);
  return { nb, inner, paths, centers, angle: cellsRC.map(() => 0), motif: cs * 0.24, hubR: cs * 0.46 };
}

function hexGeo(R: number): FloodGeo {
  // pointy-top hexagons in axial coordinates; size picked so the board fits the view box
  const sz = Math.min(384 / (Math.sqrt(3) * (2 * R + 1)), 384 / (3 * R + 2));
  const id = new Map<string, number>();
  const qr: [number, number][] = [];
  for (let r = -R; r <= R; r++) for (let q = -R; q <= R; q++) {
    if (Math.abs(q + r) > R || (q === 0 && r === 0)) continue;
    id.set(`${q},${r}`, qr.length);
    qr.push([q, r]);
  }
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]];
  const nb = qr.map(([q, r]) => dirs.map(([a, b]) => id.get(`${q + a},${r + b}`)).filter((x): x is number => x !== undefined));
  const inner = dirs.map(([a, b]) => id.get(`${a},${b}`)!);
  const centers = qr.map(([q, r]) => [sz * Math.sqrt(3) * (q + r / 2), sz * 1.5 * r] as [number, number]);
  const paths = centers.map(([x, y]) => {
    let d = '';
    for (let i = 0; i < 6; i++) {
      const a = ((60 * i - 30) * Math.PI) / 180;
      d += `${i ? 'L' : 'M'}${f(x + (sz - 1.5) * Math.cos(a))} ${f(y + (sz - 1.5) * Math.sin(a))}`;
    }
    return d + 'Z';
  });
  return { nb, inner, paths, centers, angle: qr.map(() => 0), motif: sz * 0.42, hubR: sz * 0.85 };
}

const cache = new Map<string, FloodGeo>();
export function floodGeo(s: FloodShape): FloodGeo {
  const key = JSON.stringify(s);
  let g = cache.get(key);
  if (!g) {
    g = s.kind === 'ring' ? ringGeo(s.k, s.n) : s.kind === 'square' ? squareGeo(s.size) : hexGeo(s.size);
    cache.set(key, g);
  }
  return g;
}
