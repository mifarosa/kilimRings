/**
 * Pure game logic (no React / no platform APIs).
 * Ported 1:1 from the PWA so level data, pars and hints are identical.
 */

import { scrambleSwap, swapCost, swapDistMap } from './swap';
import { makeFloodBoard, solveFlood } from './flood';
import { floodGeo, type FloodShape } from './floodShapes';

export type Style = 'kilim' | 'cini' | 'ramp' | 'mosaic';
/** Extra rule of a panel: 'once' = each ring may be turned one time; 'lockon' = a ring that settles locks. */
export type Rule = 'once' | 'lockon';
/** How the wedges are drawn (default: colour + motif). */
export type Skin = 'zebra' | 'dots' | 'path' | 'num';
/**
 * Game modes (besides the classic 'match' with a target pattern):
 * path: open a corridor for the ball; neighbor: no equal colours across neighbouring rings;
 * ray: every spoke one colour; mirror: every ring left-right symmetric; memory: match, target only flashes;
 * sound: find the colours whose notes make the melody.
 */
export type Mode = 'path' | 'neighbor' | 'ray' | 'mirror' | 'memory' | 'sound' | 'swap' | 'flood' | NumMode;
/**
 * Number modes: every wedge holds a digit (1-5), checked per spoke (centre to rim).
 * sum: every spoke adds up to the same number; safe: every spoke has its own target;
 * sudoku: no digit twice in a spoke; window: like sum, but some wedges are covered.
 */
export type NumMode = 'sum' | 'safe' | 'sudoku' | 'window';
export const NUM_MODES: Mode[] = ['sum', 'safe', 'sudoku', 'window'];
export const isNumMode = (m?: Mode): m is NumMode => !!m && NUM_MODES.includes(m);

export interface Pano {
  name: string;
  chapter: number; // 0 Kilim, 1 Cini, 2 Ebru, 3 Mozaik
  style: Style;
  rings: number;
  n: number;
  colors: number;
  /** number of bridge groups */
  links: number;
  /** rings per bridge group (2 = pair, 3 = triple, 4 = quad) */
  grp: number;
  locks: number;
  /** bridge groups share rings (a-b, b-c ...), so one drag can disturb rings that were already fixed */
  chain?: boolean;
  rule?: Rule;
  skin?: Skin;
  mode?: Mode;
  /** prototype panel: always open, does not move the story progress */
  proto?: boolean;
  /** flood mode board shape (default rings); `rings` is the size: square side 2*rings+1, hexagon radius = rings */
  shape?: 'square' | 'hex';
  pal: string[];
}

/** Bridge group: members turn together. Member j moves by sign_j * sign_i * d when ring i is dragged by d. */
export type Group = [number, 1 | -1][];

export interface Level {
  idx: number;
  pano: number;
  inP: number;
  k: number; // ring count
  n: number; // segments per ring
  pal: string[];
  seqs: number[][]; // colour indices per ring
  sym: number[][]; // rotation offsets that look identical to the solved pattern
  locked: boolean[];
  groups: Group[];
  tips: string[]; // i18n keys
  start: number[];
  par: number;
  dist: Uint8Array;
  rule?: Rule;
  skin?: Skin;
  mode?: Mode;
  /** modes whose goal is not a product of per-ring offsets: 1 = solved state (index = encode(offs)) */
  goalSet?: Uint8Array;
  /** sound mode: target colour per ring, read at the reader line */
  melody?: number[];
  /** number modes: target sum per board position (sum, safe, window) */
  targets?: number[];
  /** window mode: fixed covers [ring, position] that hide what passes under them */
  covers?: [number, number][];
  /** swap mode: the scrambled board (seqs is the target) and the fewest-swaps table per ring */
  swapStart?: number[][];
  swapMaps?: Map<string, number>[];
  /** flood mode: starting colours (flat, index = ring * n + position) and the hub's starting paint */
  floodStart?: number[];
  floodHub?: number;
  floodShape?: FloodShape;
}

export const PER_PANO = 5;

const CINI = ['#1f4e9c', '#f4f1e6', '#27a3b8', '#c8452d', '#e8b04a', '#2b6f4e'];
const EBRU = ['#2a3a8f', '#59b3c9', '#f2d16b', '#e0793b', '#a8325a', '#4c9a6a'];
/** number modes: index = digit (0 unused); sudoku colours each digit, the sum family tints by ring instead */
const NUM_PAL = ['#1a1420', '#8f3348', '#2c5a92', '#a07a1d', '#2f7a5f', '#6b4596'];
const FLOOD_PAL = ['#c8452d', '#e8b04a', '#2f7f86', '#6b3f8c', '#f1e4c3', '#3f7d4e'];
const MOZAIK = ['#b3382c', '#f0c14b', '#2f7f86', '#efe4c8', '#6b3f8c', '#3f7d4e'];

export const CHAPTERS = ['Kilim', 'Çini', 'Ebru', 'Mozaik', 'Atölye', 'Modlar', 'Boya Dök', 'Boya Dök: Kare', 'Boya Dök: Altıgen'];

export const PANOS: Pano[] = [
  { name: 'Konya', chapter: 0, style: 'kilim', grp: 2, rings: 2, n: 8, colors: 4, links: 0, locks: 0, pal: ['#b8322a', '#e8b04a', '#1f6f78', '#f1e4c3', '#5b3a8a', '#d9702f'] },
  { name: 'Hatay', chapter: 0, style: 'kilim', grp: 2, rings: 3, n: 8, colors: 4, links: 0, locks: 0, pal: ['#a63d40', '#f0c05a', '#2a7f62', '#f6ead0', '#4a4e9a', '#e07a3f'] },
  { name: 'Van', chapter: 0, style: 'kilim', grp: 2, rings: 3, n: 12, colors: 5, links: 0, locks: 0, pal: ['#c8452d', '#f3b94a', '#2f8f83', '#f3e6c8', '#7c4a9e', '#e07a3f'] },
  { name: 'Kars', chapter: 0, style: 'kilim', grp: 2, rings: 3, n: 12, colors: 5, links: 1, locks: 0, pal: ['#8f2d56', '#f2cc6b', '#2b6f9e', '#f4ead5', '#3f7d4e', '#d96c3a'] },
  { name: 'Denizli', chapter: 0, style: 'kilim', grp: 2, rings: 4, n: 12, colors: 5, links: 0, locks: 0, pal: ['#c0392b', '#f1c40f', '#16817a', '#f4e8cd', '#6c3f8f', '#e67e22'] },
  { name: 'Sivas', chapter: 0, style: 'kilim', grp: 2, rings: 4, n: 12, colors: 5, links: 0, locks: 1, pal: ['#a8322d', '#e9b949', '#2c6e8f', '#f1e6cc', '#58478f', '#d9763a'] },
  { name: 'Kayseri', chapter: 0, style: 'kilim', grp: 2, rings: 4, n: 12, colors: 5, links: 1, locks: 1, pal: ['#b5472f', '#eab64f', '#34857a', '#f5ebd2', '#7a4a8a', '#dd7b3c'] },
  { name: 'Muğla', chapter: 0, style: 'kilim', grp: 2, rings: 4, n: 12, colors: 5, links: 2, locks: 0, chain: true, pal: ['#9d3a4e', '#efc364', '#287c8a', '#f4e9d1', '#4f5aa0', '#d8703f'] },
  { name: 'Bergama', chapter: 0, style: 'kilim', grp: 2, rings: 5, n: 12, colors: 5, links: 0, locks: 0, pal: ['#c4412c', '#f0b848', '#2e8a70', '#f2e5c6', '#6b4496', '#e27d3d'] },
  { name: 'Antep', chapter: 0, style: 'kilim', grp: 2, rings: 5, n: 12, colors: 5, links: 2, locks: 0, chain: true, pal: ['#b23a35', '#ecbc55', '#2a7a86', '#f6ecd3', '#5d4a9b', '#d9733b'] },
  { name: 'Niğde', chapter: 0, style: 'kilim', grp: 2, rings: 5, n: 12, colors: 5, links: 2, locks: 1, chain: true, pal: ['#a0352f', '#e8b552', '#31826f', '#f3e7cb', '#704c92', '#dd783d'] },
  { name: 'Erzurum', chapter: 0, style: 'kilim', grp: 2, rings: 5, n: 12, colors: 5, links: 3, locks: 0, chain: true, pal: ['#bb4630', '#f2bd4c', '#2d8d85', '#f4e8ce', '#7e4d9d', '#e07e40'] },
  // Chapters 2-4 use 5-6 rings (6 rings need n = 8 to keep the state space small).
  // A bridge group couples rings, so independent knobs (= par) drop; difficulty comes from the coupling instead.
  // ---- chapter 2: Cini (triple bridges), two-tone tiles with one or two accents
  { name: 'İznik', chapter: 1, style: 'cini', grp: 2, rings: 5, n: 8, colors: 4, links: 3, locks: 0, chain: true, pal: CINI },
  { name: 'Kütahya', chapter: 1, style: 'cini', grp: 2, rings: 6, n: 8, colors: 5, links: 3, locks: 0, chain: true, pal: CINI },
  { name: 'Bursa', chapter: 1, style: 'cini', grp: 2, rings: 6, n: 8, colors: 5, links: 3, locks: 1, chain: true, pal: CINI },
  { name: 'Edirne', chapter: 1, style: 'cini', grp: 2, rings: 6, n: 8, colors: 6, links: 4, locks: 0, chain: true, pal: CINI },
  // ---- chapter 3: Ebru (triple, then quad bridges), colour ramps
  { name: 'Manisa', chapter: 2, style: 'ramp', grp: 2, rings: 6, n: 8, colors: 5, links: 3, locks: 0, chain: true, pal: EBRU },
  { name: 'Aydın', chapter: 2, style: 'ramp', grp: 2, rings: 6, n: 8, colors: 6, links: 4, locks: 1, chain: true, pal: EBRU },
  { name: 'Uşak', chapter: 2, style: 'ramp', grp: 2, rings: 6, n: 8, colors: 5, links: 4, locks: 0, chain: true, pal: EBRU },
  { name: 'Sinop', chapter: 2, style: 'ramp', grp: 2, rings: 6, n: 8, colors: 6, links: 5, locks: 0, chain: true, pal: EBRU },
  // ---- chapter 4: Mozaik, irregular patterns with locks and big bridge groups
  { name: 'Muş', chapter: 3, style: 'mosaic', grp: 2, rings: 6, n: 8, colors: 5, links: 4, locks: 0, chain: true, pal: MOZAIK },
  { name: 'Bitlis', chapter: 3, style: 'mosaic', grp: 2, rings: 6, n: 8, colors: 5, links: 4, locks: 1, chain: true, pal: MOZAIK },
  { name: 'Hakkari', chapter: 3, style: 'mosaic', grp: 2, rings: 6, n: 8, colors: 6, links: 5, locks: 0, chain: true, pal: MOZAIK },
  { name: 'Ağrı', chapter: 3, style: 'mosaic', grp: 2, rings: 6, n: 8, colors: 6, links: 4, locks: 1, chain: true, pal: MOZAIK },
  // ---- chapter 5: Atelier (prototype). New rules and looks; small boards because the solver tracks the rule state too.
  { name: 'Zebra', chapter: 4, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 4, links: 2, locks: 0, chain: true, rule: 'once', skin: 'zebra', proto: true, pal: ['#6b1f3a', '#2a3a8f', '#8f4a1d', '#1f6f78', '#3f7d4e', '#5b3a8a'] },
  { name: 'Benek', chapter: 4, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 4, links: 2, locks: 0, chain: true, rule: 'lockon', skin: 'dots', proto: true, pal: ['#c8452d', '#e8b04a', '#2f7f86', '#6b3f8c', '#3f7d4e', '#d9702f'] },
  // ---- chapter 6: Modes (prototype), one panel per mode. 4 rings, 8 segments.
  { name: 'Yol', chapter: 5, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 4, links: 2, locks: 0, chain: true, mode: 'path', skin: 'path', proto: true, pal: ['#0d0a14', '#b3382c', '#2f7f86', '#e8b04a'] },
  { name: 'Komşu Renk', chapter: 5, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 6, links: 2, locks: 0, chain: true, mode: 'neighbor', proto: true, pal: MOZAIK },
  { name: 'Işın', chapter: 5, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 5, links: 2, locks: 0, chain: true, mode: 'ray', proto: true, pal: EBRU },
  { name: 'Ayna', chapter: 5, style: 'kilim', grp: 2, rings: 4, n: 8, colors: 5, links: 2, locks: 0, chain: true, mode: 'mirror', proto: true, pal: CINI },
  { name: 'Hafıza', chapter: 5, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 5, links: 2, locks: 0, chain: true, mode: 'memory', proto: true, pal: MOZAIK },
  { name: 'Toplam', chapter: 5, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 5, links: 2, locks: 0, chain: true, mode: 'sum', skin: 'num', proto: true, pal: NUM_PAL },
  { name: 'Kasa Şifresi', chapter: 5, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 5, links: 2, locks: 0, chain: true, mode: 'safe', skin: 'num', proto: true, pal: NUM_PAL },
  { name: 'Halka Sudoku', chapter: 5, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 4, links: 2, locks: 0, chain: true, mode: 'sudoku', skin: 'num', proto: true, pal: NUM_PAL },
  { name: 'Pencere', chapter: 5, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 5, links: 2, locks: 0, chain: true, mode: 'window', skin: 'num', proto: true, pal: NUM_PAL },
  { name: 'Ses', chapter: 5, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 6, links: 2, locks: 0, chain: true, mode: 'sound', proto: true, pal: ['#c8452d', '#e8b04a', '#2f8f83', '#6b3f8c', '#3f7d4e', '#2a3a8f'] },
  { name: 'Takas', chapter: 5, style: 'kilim', grp: 2, rings: 4, n: 8, colors: 4, links: 0, locks: 0, mode: 'swap', proto: true, pal: ['#c8452d', '#e8b04a', '#2f7f86', '#f1e4c3', '#5b3a8a', '#d9702f'] },
  // ---- chapter 7: Flood ("Boya Dök"), no turning at all. Boards grow, colours and patches get finer.
  { name: 'Damla', chapter: 6, style: 'mosaic', grp: 2, rings: 2, n: 8, colors: 3, links: 0, locks: 0, mode: 'flood', proto: true, pal: FLOOD_PAL },
  { name: 'Kova', chapter: 6, style: 'mosaic', grp: 2, rings: 3, n: 8, colors: 3, links: 0, locks: 0, mode: 'flood', proto: true, pal: FLOOD_PAL },
  { name: 'Fırça', chapter: 6, style: 'mosaic', grp: 2, rings: 3, n: 8, colors: 4, links: 0, locks: 0, mode: 'flood', proto: true, pal: FLOOD_PAL },
  { name: 'Küp', chapter: 6, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 4, links: 0, locks: 0, mode: 'flood', proto: true, pal: FLOOD_PAL },
  { name: 'Kök Boya', chapter: 6, style: 'mosaic', grp: 2, rings: 4, n: 12, colors: 4, links: 0, locks: 0, mode: 'flood', proto: true, pal: FLOOD_PAL },
  { name: 'Cehri', chapter: 6, style: 'mosaic', grp: 2, rings: 5, n: 12, colors: 5, links: 0, locks: 0, mode: 'flood', proto: true, pal: FLOOD_PAL },
  { name: 'Kırmız', chapter: 6, style: 'mosaic', grp: 2, rings: 6, n: 12, colors: 5, links: 0, locks: 0, mode: 'flood', proto: true, pal: FLOOD_PAL },
  { name: 'Çivit', chapter: 6, style: 'mosaic', grp: 2, rings: 6, n: 12, colors: 6, links: 0, locks: 0, mode: 'flood', proto: true, pal: FLOOD_PAL },
  { name: 'Usta', chapter: 6, style: 'mosaic', grp: 2, rings: 6, n: 16, colors: 6, links: 0, locks: 0, mode: 'flood', proto: true, pal: FLOOD_PAL },
  // ---- chapters 8-9: the same game on a square grid and on hexagons (size: square side 2*rings+1, hex radius rings)
  { name: 'Pazar', chapter: 7, style: 'mosaic', grp: 2, rings: 2, n: 8, colors: 3, links: 0, locks: 0, mode: 'flood', shape: 'square', proto: true, pal: FLOOD_PAL },
  { name: 'Çarşı', chapter: 7, style: 'mosaic', grp: 2, rings: 2, n: 8, colors: 4, links: 0, locks: 0, mode: 'flood', shape: 'square', proto: true, pal: FLOOD_PAL },
  { name: 'Avlu', chapter: 7, style: 'mosaic', grp: 2, rings: 3, n: 8, colors: 4, links: 0, locks: 0, mode: 'flood', shape: 'square', proto: true, pal: FLOOD_PAL },
  { name: 'Hamam', chapter: 7, style: 'mosaic', grp: 2, rings: 3, n: 8, colors: 5, links: 0, locks: 0, mode: 'flood', shape: 'square', proto: true, pal: FLOOD_PAL },
  { name: 'Kervansaray', chapter: 7, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 5, links: 0, locks: 0, mode: 'flood', shape: 'square', proto: true, pal: FLOOD_PAL },
  { name: 'Saray', chapter: 7, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 6, links: 0, locks: 0, mode: 'flood', shape: 'square', proto: true, pal: FLOOD_PAL },
  { name: 'Petek', chapter: 8, style: 'mosaic', grp: 2, rings: 2, n: 8, colors: 3, links: 0, locks: 0, mode: 'flood', shape: 'hex', proto: true, pal: FLOOD_PAL },
  { name: 'Arı', chapter: 8, style: 'mosaic', grp: 2, rings: 2, n: 8, colors: 4, links: 0, locks: 0, mode: 'flood', shape: 'hex', proto: true, pal: FLOOD_PAL },
  { name: 'Kovan', chapter: 8, style: 'mosaic', grp: 2, rings: 3, n: 8, colors: 4, links: 0, locks: 0, mode: 'flood', shape: 'hex', proto: true, pal: FLOOD_PAL },
  { name: 'Bal', chapter: 8, style: 'mosaic', grp: 2, rings: 3, n: 8, colors: 5, links: 0, locks: 0, mode: 'flood', shape: 'hex', proto: true, pal: FLOOD_PAL },
  { name: 'Polen', chapter: 8, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 5, links: 0, locks: 0, mode: 'flood', shape: 'hex', proto: true, pal: FLOOD_PAL },
  { name: 'Kraliçe', chapter: 8, style: 'mosaic', grp: 2, rings: 4, n: 8, colors: 6, links: 0, locks: 0, mode: 'flood', shape: 'hex', proto: true, pal: FLOOD_PAL },
];
export const LEVEL_COUNT = PANOS.length * PER_PANO;

/** Deterministic seeded RNG. */
export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mod = (x: number, n: number) => ((x % n) + n) % n;

function rotSeq(seq: number[], o: number): number[] {
  const n = seq.length;
  const r = new Array<number>(n);
  for (let k = 0; k < n; k++) r[k] = seq[mod(k - o, n)];
  return r;
}

/** All rotation offsets under which the ring looks unchanged. */
export function symSet(seq: number[]): number[] {
  const n = seq.length;
  const out: number[] = [];
  for (let o = 0; o < n; o++) {
    const r = rotSeq(seq, o);
    let ok = true;
    for (let k = 0; k < n; k++) {
      if (r[k] !== seq[k]) {
        ok = false;
        break;
      }
    }
    if (ok) out.push(o);
  }
  return out;
}

/** Mirrored motif (kilim-like), no equal neighbours, rejected if too rotationally symmetric. */
export function makeSeq(rng: () => number, n: number, colors: number, style: Style = 'kilim'): number[] {
  if (style !== 'kilim') return makeStyledSeq(rng, n, colors, style);
  for (let tries = 0; tries < 200; tries++) {
    const half: number[] = [];
    for (let k = 0; k < n / 2; k++) {
      let c: number;
      let g = 0;
      do {
        c = Math.floor(rng() * colors);
        g++;
      } while (k > 0 && c === half[k - 1] && g < 20);
      half.push(c);
    }
    const seq = half.concat(half.slice().reverse());
    if (new Set(seq).size < Math.min(3, colors)) continue;
    if (symSet(seq).length <= 2) return seq;
  }
  return Array.from({ length: n }, (_, k) => k % colors);
}

/** Non-kilim families. Each one is rejected until the ring has at most 2 rotation symmetries. */
function makeStyledSeq(rng: () => number, n: number, colors: number, style: Style): number[] {
  for (let tries = 0; tries < 400; tries++) {
    let seq: number[] = [];
    if (style === 'cini') {
      // two-tone chequer with one or two accent tiles
      const a = Math.floor(rng() * colors);
      let b = Math.floor(rng() * colors);
      if (b === a) b = (b + 1) % colors;
      seq = Array.from({ length: n }, (_, j) => (j % 2 ? b : a));
      const accents = 1 + Math.floor(rng() * 2);
      for (let q = 0; q < accents; q++) {
        let c = Math.floor(rng() * colors);
        while (c === a || c === b) c = Math.floor(rng() * colors);
        seq[Math.floor(rng() * n)] = c;
      }
    } else if (style === 'ramp') {
      // colour ramp that wraps around: the wrap point breaks the symmetry
      const step = rng() < 0.5 ? 1 : colors - 1;
      const off = Math.floor(rng() * colors);
      seq = Array.from({ length: n }, (_, j) => (off + j * step) % colors);
    } else {
      // mosaic: irregular, no equal neighbours (also around the seam)
      for (let j = 0; j < n; j++) {
        let c: number;
        let g = 0;
        do {
          c = Math.floor(rng() * colors);
          g++;
        } while (g < 30 && ((j > 0 && c === seq[j - 1]) || (j === n - 1 && c === seq[0])));
        seq.push(c);
      }
    }
    if (new Set(seq).size < Math.min(3, colors)) continue;
    if (symSet(seq).length <= 2) return seq;
  }
  return Array.from({ length: n }, (_, k) => k % colors);
}

type Space = Pick<Level, 'k' | 'n'>;

export function encode(L: Space, offs: number[]): number {
  let s = 0;
  let m = 1;
  for (let i = 0; i < L.k; i++) {
    s += mod(offs[i], L.n) * m;
    m *= L.n;
  }
  return s;
}

function decode(L: Space, s: number, out: number[]): number[] {
  for (let i = 0; i < L.k; i++) {
    out[i] = s % L.n;
    s = (s - out[i]) / L.n;
  }
  return out;
}

export function applyMove(L: Pick<Level, 'k' | 'n' | 'groups'>, offs: number[], i: number, d: number): number[] {
  const r = offs.slice();
  r[i] += d;
  for (const g of L.groups) {
    const me = g.find(([ring]) => ring === i);
    if (!me) continue;
    for (const [j, sj] of g) if (j !== i) r[j] += sj * me[1] * d;
  }
  for (let q = 0; q < L.k; q++) r[q] = mod(r[q], L.n);
  return r;
}

export function isSolved(L: Pick<Level, 'k' | 'n' | 'sym'> & { goalSet?: Uint8Array }, offs: number[]): boolean {
  if (L.goalSet) return L.goalSet[encode(L, offs)] === 1;
  for (let i = 0; i < L.k; i++) {
    if (L.sym[i].indexOf(mod(offs[i], L.n)) < 0) return false;
  }
  return true;
}

/** Multi-source BFS from every solved state: dist[state] = minimum number of moves left. */
function solveSpace(L: Pick<Level, 'k' | 'n' | 'sym' | 'locked' | 'groups'> & { goalSet?: Uint8Array }): Uint8Array {
  const { k, n } = L;
  const size = Math.pow(n, k);
  const dist = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  let qh = 0;
  let qt = 0;
  const lists = L.sym.map((s, i) => (L.locked[i] ? [0] : s));
  const build = (i: number, cur: number[]) => {
    if (i === k) {
      const e = encode(L, cur);
      if (dist[e] === 255) {
        dist[e] = 0;
        queue[qt++] = e;
      }
      return;
    }
    for (const o of lists[i]) {
      cur[i] = o;
      build(i + 1, cur);
    }
  };
  if (L.goalSet) {
    for (let e = 0; e < size; e++) if (L.goalSet[e]) {
      dist[e] = 0;
      queue[qt++] = e;
    }
  } else {
    build(0, new Array<number>(k).fill(0));
  }
  const pw: number[] = [];
  for (let i = 0, m = 1; i < k; i++, m *= n) pw.push(m);
  // moves[i] = [ring, ratio] pairs that change when ring i is dragged (itself + linked partners)
  const moves: [number, number][][] = [];
  for (let i = 0; i < k; i++) {
    if (L.locked[i]) continue;
    const mv: [number, number][] = [[i, 1]];
    for (const g of L.groups) {
      const me = g.find(([ring]) => ring === i);
      if (me) for (const [j, sj] of g) if (j !== i) mv.push([j, sj * me[1]]);
    }
    moves.push(mv);
  }
  const cur = new Array<number>(k);
  while (qh < qt) {
    const s = queue[qh++];
    const ds = dist[s] + 1;
    decode(L, s, cur);
    for (const mv of moves) {
      for (let d = 1; d < n; d++) {
        // the encoding is linear in the digits, so the neighbour index is a sum of per-ring digit changes
        let nx = s;
        for (const [r, ratio] of mv) {
          const od = cur[r];
          nx += (mod(od + ratio * d, n) - od) * pw[r];
        }
        if (dist[nx] === 255) {
          dist[nx] = ds;
          queue[qt++] = nx;
        }
      }
    }
  }
  return dist;
}

export function buildLevel(idx: number): Level {
  const pano = Math.floor(idx / PER_PANO);
  const inP = idx % PER_PANO;
  const P = PANOS[pano];
  const rng = mulberry32(1000 + idx * 7919);
  const k = P.rings;
  const n = P.n;
  let seqs: number[][] = [];
  let sym: number[][] = [];
  let goalSet: Uint8Array | undefined;
  let melody: number[] | undefined;
  let targets: number[] | undefined;
  let covers: [number, number][] | undefined;
  const locked = new Array<boolean>(k).fill(false);
  const groups: Group[] = [];
  const tips: string[] = [];
  if (P.mode === 'flood') {
    // several candidate boards; the panel's 1st level takes an easy one, the 5th the hardest
    const cands: { cells: number[]; hub: number; par: number }[] = [];
    const shape: FloodShape = P.shape === 'square' ? { kind: 'square', size: 2 * k + 1 } : P.shape === 'hex' ? { kind: 'hex', size: k } : { kind: 'ring', k, n };
    const geo = floodGeo(shape);
    for (let c = 0; c < 10; c++) {
      const b = makeFloodBoard(rng, geo, P.colors, 0.3);
      const sol = solveFlood(b, b.cells, b.hub);
      if (sol && sol.length >= 2) cands.push({ cells: b.cells, hub: b.hub, par: sol.length });
    }
    cands.sort((a, b) => a.par - b.par);
    const pick = cands[Math.min(cands.length - 1, Math.round((inP / (PER_PANO - 1)) * (cands.length - 1)))];
    if (shape.kind === 'ring') for (let i = 0; i < k; i++) seqs.push(pick.cells.slice(i * n, (i + 1) * n));
    return {
      idx, pano, inP, k, n, pal: P.pal, seqs, sym: seqs.map(() => [0]), locked, groups,
      tips: inP === 0 && pano > 0 && PANOS[pano - 1].mode !== 'flood' ? ['m_flood'] : [], start: new Array<number>(k).fill(0),
      par: pick.par, dist: new Uint8Array(1), mode: 'flood', floodStart: pick.cells, floodHub: pick.hub, floodShape: shape,
    };
  }
  if (P.mode === 'swap') {
    // rings do not turn: the board is scrambled by swaps, par = fewest swaps
    for (let i = 0; i < k; i++) seqs.push(makeSeq(rng, n, P.colors, P.style));
    const swapMaps = seqs.map(swapDistMap);
    const swapStart = scrambleSwap(rng, seqs, swapMaps, [2, 3, 4, 5, 6][inP]);
    return {
      idx, pano, inP, k, n, pal: P.pal, seqs, sym: seqs.map(() => [0]), locked, groups,
      tips: inP === 0 ? ['m_swap'] : [], start: new Array<number>(k).fill(0), par: swapCost(swapMaps, swapStart),
      dist: new Uint8Array(1), mode: 'swap', swapStart, swapMaps,
    };
  }
  if (P.mode) {
    const m = buildModeBoard(P.mode, rng, k, n, P.colors);
    seqs = m.seqs;
    sym = m.sym;
    goalSet = m.goalSet;
    melody = m.melody;
    targets = m.targets;
    covers = m.covers;
  } else {
    for (let i = 0; i < k; i++) {
      seqs.push(makeSeq(rng, n, P.colors, P.style));
      sym.push(symSet(seqs[i]));
    }
  }
  const adv = inP >= 2; // links and locks appear from the 3rd level of a panel
  if (adv && P.locks) {
    locked[rng() < 0.5 ? 0 : k - 1] = true;
    tips.push('t_lock');
  }
  const free: number[] = [];
  for (let i = 0; i < k; i++) if (!locked[i]) free.push(i);
  if (adv && P.links && P.chain && free.length >= 1 + P.links * (P.grp - 1)) {
    // chained groups: every new group re-uses exactly one ring of the previous ones
    const used: number[] = [];
    for (let q = 0; q < P.links; q++) {
      let cand = free.filter((i) => !used.includes(i));
      const members: number[] = [];
      if (q > 0) members.push(used[Math.floor(rng() * used.length)]);
      while (members.length < P.grp) {
        const pick = cand[Math.floor(rng() * cand.length)];
        members.push(pick);
        cand = cand.filter((i) => i !== pick);
      }
      members.forEach((i) => !used.includes(i) && used.push(i));
      const g: Group = [[members[0], 1]];
      for (let m = 1; m < members.length; m++) g.push([members[m], rng() < 0.5 ? -1 : 1]);
      groups.push(g);
    }
    tips.push('t_chain');
  } else if (adv && P.links && free.length >= P.grp) {
    const used = new Set<number>();
    for (let q = 0; q < P.links; q++) {
      let cand = free.filter((i) => !used.has(i));
      if (cand.length < P.grp) break;
      const members: number[] = [];
      for (let m = 0; m < P.grp; m++) {
        const pick = cand[Math.floor(rng() * cand.length)];
        members.push(pick);
        cand = cand.filter((i) => i !== pick);
      }
      members.forEach((i) => used.add(i));
      // pairs keep the original 75% "opposite direction" rule; bigger groups mix directions more evenly
      const g: Group = [[members[0], 1]];
      for (let m = 1; m < members.length; m++) g.push([members[m], rng() < (P.grp === 2 ? 0.75 : 0.6) ? -1 : 1]);
      groups.push(g);
    }
    if (groups.length) tips.push(P.grp === 2 ? 't_link' : 't_group');
  }
  if (P.mode && inP === 0) tips.splice(0, tips.length, 'm_' + P.mode);
  if (idx === 0) tips.splice(0, tips.length, 't_drag');

  const dist = solveSpace({ k, n, sym, locked, groups, goalSet });

  if (P.rule) {
    // rule panels: the start is picked by a search that knows the rule (a plain distance would be wrong)
    const RL: RuleLevel = { k, n, sym, groups, rule: P.rule };
    if (inP === 0) tips.splice(0, tips.length, P.rule === 'once' ? 't_once' : 't_lockon');
    const tpR = P.rule === 'once' ? [2, 3, 3, 4, 4][inP] : [2, 3, 3, 4, 5][inP];
    let bestR: number[] | null = null;
    let bestLen = 0;
    let bestScore = 1e9;
    for (let s = 0; s < 150; s++) {
      const offs = new Array<number>(k).fill(0);
      for (let i = 0; i < k; i++) offs[i] = Math.floor(rng() * n);
      if (isSolved(RL, offs)) continue;
      const m0 = startMask(RL, offs);
      if (P.rule === 'lockon' && m0) continue; // nothing may start locked
      const path = solveRule(RL, offs, m0);
      if (!path || !path.length) continue;
      // prefer starts where the rule really costs extra moves compared to free play
      const plain = dist[encode(RL, offs)];
      const score = Math.abs(path.length - tpR) * 2 + (plain !== 255 && path.length > plain ? 0 : 1);
      if (score < bestScore) {
        bestScore = score;
        bestR = offs;
        bestLen = path.length;
        if (score === 0) break;
      }
    }
    if (!bestR) {
      // never expected; keeps the level playable: one ring turned away from solved
      bestR = sym.map((q) => q[0]);
      bestR[free[0]] = (bestR[free[0]] + 1) % n;
      const path = solveRule(RL, bestR, startMask(RL, bestR));
      bestLen = path ? path.length : 1;
    }
    return { idx, pano, inP, k, n, pal: P.pal, seqs, sym, locked, groups, tips, start: bestR, par: bestLen, dist, rule: P.rule, skin: P.skin };
  }
  // independent rotations left after bridge groups couple rings together
  const dof = free.length - groups.reduce((acc, g) => acc + g.length - 1, 0);
  // chapter 1 keeps the original formula (identical to the PWA); later chapters scale with ring count and group size
  // so that coupling rings together never makes a level easier than the plain levels before it
  // chained levels: moves are commutative, so par can never exceed the ring count; ask for 2 below it
  // on the first chained level of a panel and the full ring count on the last one
  const tp = P.mode
    ? [2, 2, 3, 3, 4][inP]
    : adv && groups.length && P.chain
    ? Math.max(3, Math.min(k, k - 2 + (inP - 2)))
    : P.chapter === 0
      ? Math.max(2, Math.min(9, dof + Math.floor(inP / 2)))
      : Math.max(3, Math.min(9, k - 1 + (P.grp - 2) + Math.floor(inP / 2)));
  let best: number[] | null = null;
  let bestD = 99;
  const big = P.chain || groups.some((g) => g.length >= 3);
  for (let s = 0; s < 800; s++) {
    const offs = new Array<number>(k).fill(0);
    if (!big) {
      // pairs (and no groups): random states, keep reachable ones (identical to the original generator)
      for (const i of free) offs[i] = Math.floor(rng() * n);
    } else {
      // bigger groups: most random states are unreachable, so scramble a solved state instead
      if (goalSet) {
        // goal is not a product of rings: start from a random solved state
        const goals: number[] = [];
        for (let e = 0; e < goalSet.length; e++) if (goalSet[e]) goals.push(e);
        decode({ k, n }, goals[Math.floor(rng() * goals.length)], offs);
      } else {
        for (let i = 0; i < k; i++) offs[i] = locked[i] ? 0 : sym[i][0];
      }
      const steps = tp + 2 + Math.floor(rng() * 4);
      for (let m = 0; m < steps; m++) {
        const ring = free[Math.floor(rng() * free.length)];
        const cur = applyMove({ k, n, groups }, offs, ring, 1 + Math.floor(rng() * (n - 1)));
        for (let i = 0; i < k; i++) offs[i] = cur[i];
      }
    }
    const d = dist[encode({ k, n }, offs)];
    if (d === 255 || d === 0) continue;
    const diff = Math.abs(d - tp);
    if (diff < bestD) {
      bestD = diff;
      best = offs;
      if (diff === 0) break;
    }
  }
  if (!best) {
    best = new Array<number>(k).fill(0);
    best[free[0]] = 1;
  }
  const par = dist[encode({ k, n }, best)];
  return { idx, pano, inP, k, n, pal: P.pal, seqs, sym, locked, groups, tips, start: best, par, dist, skin: P.skin, mode: P.mode, goalSet, melody, targets, covers };
}

export interface Hint {
  ring: number;
  steps: number; // signed, + is clockwise
}

export function hintFor(L: Level, offs: number[]): Hint | null {
  const cur = L.dist[encode(L, offs)];
  if (cur === 0 || cur === 255) return null;
  let best: Hint | null = null;
  for (let i = 0; i < L.k; i++) {
    if (L.locked[i]) continue;
    for (let d = 1; d < L.n; d++) {
      const nx = applyMove(L, offs, i, d);
      if (L.dist[encode(L, nx)] === cur - 1) {
        const signed = d > L.n / 2 ? d - L.n : d;
        if (!best || Math.abs(signed) < Math.abs(best.steps)) best = { ring: i, steps: signed };
      }
    }
  }
  return best;
}

/** 3 stars if at or under par, 2 within two extra moves, otherwise 1. */
export function starsFor(moves: number, par: number): 1 | 2 | 3 {
  return moves <= par ? 3 : moves <= par + 2 ? 2 : 1;
}


// ---------------------------------------------------------------------------------------------
// Rules (prototype). The state of a rule level is the ring offsets plus a bit mask:
//   once:   bit i = ring i has been turned (it may not be turned again)
//   lockon: bit i = ring i has settled (it is locked; a locked ring also pins the rings bridged to it)
// ---------------------------------------------------------------------------------------------

export type RuleLevel = Pick<Level, 'k' | 'n' | 'sym' | 'groups'> & { rule?: Rule };
export type RingDyn = 'free' | 'used' | 'locked' | 'pinned';

const bitOf = (i: number) => 1 << i;

function partnersOf(L: Pick<Level, 'groups'>, i: number): number[] {
  const out: number[] = [];
  for (const g of L.groups) if (g.some(([r]) => r === i)) for (const [j] of g) if (j !== i) out.push(j);
  return out;
}

/** Mask a level starts with (lockon: rings that already sit right start locked). */
export function startMask(L: RuleLevel, offs: number[]): number {
  if (L.rule !== 'lockon') return 0;
  let m = 0;
  for (let r = 0; r < L.k; r++) if (L.sym[r].indexOf(mod(offs[r], L.n)) >= 0) m |= bitOf(r);
  return m;
}

/** Which rings cannot be dragged right now, and why. */
export function ringStates(L: RuleLevel, mask: number): RingDyn[] {
  const out = new Array<RingDyn>(L.k).fill('free');
  if (!L.rule) return out;
  for (let i = 0; i < L.k; i++) if (mask & bitOf(i)) out[i] = L.rule === 'once' ? 'used' : 'locked';
  if (L.rule === 'lockon') {
    for (let i = 0; i < L.k; i++) {
      if (out[i] === 'free' && partnersOf(L, i).some((j) => mask & bitOf(j))) out[i] = 'pinned';
    }
  }
  return out;
}

/** One drag under the level's rule; null when the rule forbids it. */
export function ruleMove(L: RuleLevel, offs: number[], mask: number, i: number, d: number): { offs: number[]; mask: number } | null {
  if (!L.rule) return { offs: applyMove(L, offs, i, d), mask };
  if (mask & bitOf(i)) return null;
  if (L.rule === 'lockon') for (const j of partnersOf(L, i)) if (mask & bitOf(j)) return null;
  const nx = applyMove(L, offs, i, d);
  let nm = mask;
  if (L.rule === 'once') nm |= bitOf(i);
  else for (let r = 0; r < L.k; r++) if (L.sym[r].indexOf(nx[r]) >= 0) nm |= bitOf(r);
  return { offs: nx, mask: nm };
}

/** Shortest list of drags {ring, d} that solves the level from this state; null = dead end. */
export function solveRule(L: RuleLevel, offs: number[], mask: number): { ring: number; d: number }[] | null {
  if (isSolved(L, offs)) return [];
  const { k, n } = L;
  const M = 1 << k;
  const size = Math.pow(n, k) * M;
  const from = new Int32Array(size).fill(-1);
  const via = new Int16Array(size);
  const queue = new Int32Array(size);
  const start = encode(L, offs) * M + mask;
  from[start] = start;
  queue[0] = start;
  let qh = 0;
  let qt = 1;
  const cur = new Array<number>(k);
  while (qh < qt) {
    const s = queue[qh++];
    const m = s % M;
    decode(L, (s - m) / M, cur);
    for (let i = 0; i < k; i++) {
      for (let d = 1; d < n; d++) {
        const r = ruleMove(L, cur, m, i, d);
        if (!r) continue;
        const key = encode(L, r.offs) * M + r.mask;
        if (from[key] !== -1) continue;
        from[key] = s;
        via[key] = i * 16 + d;
        if (isSolved(L, r.offs)) {
          const path: { ring: number; d: number }[] = [];
          for (let q = key; q !== start; q = from[q]) path.push({ ring: via[q] >> 4, d: via[q] & 15 });
          return path.reverse();
        }
        queue[qt++] = key;
      }
    }
  }
  return null;
}

export function hintRule(L: RuleLevel, offs: number[], mask: number): Hint | null {
  const path = solveRule(L, offs, mask);
  if (!path || !path.length) return null;
  const { ring, d } = path[0];
  return { ring, steps: d > L.n / 2 ? d - L.n : d };
}


// ---------------------------------------------------------------------------------------------
// Modes. Colour of ring i at board position p (0 = first wedge clockwise of the top) is
// seqs[i][(p - off_i) mod n], the same rotation the Board draws.
// ---------------------------------------------------------------------------------------------

type Cells = Pick<Level, 'seqs' | 'k' | 'n'>;

export const colorAt = (L: Pick<Level, 'seqs' | 'n'>, ring: number, pos: number, off: number) => L.seqs[ring][mod(pos - off, L.n)];

/** Neighbor mode: [ringPair, position] where ring i and ring i+1 show the same colour. */
export function conflicts(L: Cells, offs: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < L.k - 1; i++) {
    for (let p = 0; p < L.n; p++) if (colorAt(L, i, p, offs[i]) === colorAt(L, i + 1, p, offs[i + 1])) out.push([i, p]);
  }
  return out;
}

/** Path mode: positions where every ring has a gap (value 0), i.e. a corridor from hub to rim. */
export function openPositions(L: Cells, offs: number[]): number[] {
  const out: number[] = [];
  for (let p = 0; p < L.n; p++) {
    let ok = true;
    for (let i = 0; i < L.k && ok; i++) ok = colorAt(L, i, p, offs[i]) === 0;
    if (ok) out.push(p);
  }
  return out;
}

/** Ray mode: positions where every ring shows the same colour. */
export function uniformRays(L: Cells, offs: number[]): number[] {
  const out: number[] = [];
  for (let p = 0; p < L.n; p++) {
    let ok = true;
    for (let i = 1; i < L.k && ok; i++) ok = colorAt(L, i, p, offs[i]) === colorAt(L, 0, p, offs[0]);
    if (ok) out.push(p);
  }
  return out;
}

/** Offsets at which a ring reads the same left and right of the vertical axis. */
export function mirrorSet(seq: number[]): number[] {
  const n = seq.length;
  const out: number[] = [];
  for (let o = 0; o < n; o++) {
    const r = rotSeq(seq, o);
    let ok = true;
    for (let k = 0; k < n && ok; k++) ok = r[k] === r[n - 1 - k];
    if (ok) out.push(o);
  }
  return out;
}

/** Number modes: the digits of one spoke, outer ring first. */
export const spokeVals = (L: Pick<Level, 'seqs' | 'n'>, offs: number[], p: number) => L.seqs.map((_, r) => colorAt(L, r, p, offs[r]));
const sumOf = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** Number modes: is spoke p fine? */
export function spokeOk(L: Pick<Level, 'seqs' | 'n' | 'k' | 'mode' | 'targets'>, offs: number[]): boolean[] {
  const out: boolean[] = [];
  for (let p = 0; p < L.n; p++) {
    const v = spokeVals(L, offs, p);
    switch (L.mode) {
      case 'sum':
      case 'safe':
      case 'window':
        out.push(sumOf(v) === L.targets![p]);
        break;
      case 'sudoku':
        out.push(new Set(v).size === v.length);
        break;
      default:
        out.push(true);
    }
  }
  return out;
}

/** Number modes: a solved board, built spoke by spoke (grid[ring][position]). */
function numGrid(mode: NumMode, rng: () => number, k: number, n: number): { grid: number[][]; targets?: number[] } {
  const d = (lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
  const shuffle = (a: number[]) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const spokes: number[][] = [];
  let targets: number[] | undefined;
  if (mode === 'sum' || mode === 'window') {
    const T = d(2 * k, 3 * k); // 8..12 for 4 rings
    for (let p = 0; p < n; p++) {
      for (;;) {
        const a = Array.from({ length: k - 1 }, () => d(1, 5));
        const last = T - sumOf(a);
        if (last >= 1 && last <= 5) {
          spokes.push(shuffle([...a, last]));
          break;
        }
      }
    }
    targets = new Array(n).fill(T);
  } else if (mode === 'safe') {
    for (let p = 0; p < n; p++) spokes.push(Array.from({ length: k }, () => d(1, 5)));
    targets = spokes.map(sumOf);
  } else {
    for (let p = 0; p < n; p++) spokes.push(shuffle(Array.from({ length: k }, (_, i) => i + 1)));
  }
  const grid = Array.from({ length: k }, (_, r) => spokes.map((sp) => sp[r]));
  return { grid, targets };
}

function goalSetOf(L: Cells, test: (offs: number[]) => boolean): { set: Uint8Array; count: number } {
  const size = Math.pow(L.n, L.k);
  const set = new Uint8Array(size);
  const offs = new Array<number>(L.k);
  let count = 0;
  for (let e = 0; e < size; e++) {
    decode(L, e, offs);
    if (test(offs)) {
      set[e] = 1;
      count++;
    }
  }
  return { set, count };
}

function buildModeBoard(mode: Mode, rng: () => number, k: number, n: number, colors: number) {
  const all = Array.from({ length: n }, (_, o) => o);
  if (isNumMode(mode)) {
    const space = Math.pow(n, k);
    for (let attempt = 0; attempt < 200; attempt++) {
      const { grid: seqs, targets } = numGrid(mode, rng, k, n);
      // a ring that looks the same after a turn would make the goal ambiguous for no reason
      if (seqs.some((q) => symSet(q).length > 1)) continue;
      const L = { seqs, k, n, mode, targets };
      const { set, count } = goalSetOf(L, (o) => spokeOk(L, o).every(Boolean));
      // few solutions: the rule is the target, not luck
      if (count < 1 || count > space * 0.02) continue;
      // window: the ring next to the hub is covered on every other wedge
      const covers: [number, number][] | undefined = mode === 'window'
        ? all.filter((p) => p % 2 === 1).map((p) => [k - 2, p] as [number, number])
        : undefined;
      return { seqs, sym: seqs.map(() => all), goalSet: set, melody: undefined as number[] | undefined, targets, covers };
    }
  }
  for (let attempt = 0; attempt < 80; attempt++) {
    let seqs: number[][] = [];
    let sym: number[][] = [];
    let melody: number[] | undefined;
    if (mode === 'path') {
      // value 0 = gap, 1.. = wall colours
      for (let i = 0; i < k; i++) {
        const seq = Array.from({ length: n }, () => 1 + Math.floor(rng() * (colors - 1)));
        const gaps = rng() < 0.3 ? 3 : 2;
        for (let g = 0; g < gaps; g++) seq[Math.floor(rng() * n)] = 0;
        seqs.push(seq);
      }
    } else if (mode === 'ray') {
      const base = makeSeq(rng, n, colors, 'mosaic');
      for (let i = 0; i < k; i++) seqs.push(rotSeq(base, Math.floor(rng() * n)));
    } else if (mode === 'mirror') {
      for (let i = 0; i < k; i++) seqs.push(makeSeq(rng, n, colors, 'kilim'));
    } else {
      for (let i = 0; i < k; i++) seqs.push(makeSeq(rng, n, colors, 'mosaic'));
    }
    const space = Math.pow(n, k);
    if (mode === 'path' || mode === 'neighbor' || mode === 'ray') {
      const L = { seqs, k, n };
      const test = mode === 'path' ? (o: number[]) => openPositions(L, o).length > 0
        : mode === 'neighbor' ? (o: number[]) => conflicts(L, o).length === 0
        : (o: number[]) => uniformRays(L, o).length === n;
      const { set, count } = goalSetOf(L, test);
      const hi = mode === 'ray' ? space : mode === 'path' ? space * 0.05 : space * 0.1;
      if (count < (mode === 'ray' ? n : 3) || count > hi) continue;
      sym = seqs.map(() => all);
      return { seqs, sym, goalSet: set, melody, targets: undefined, covers: undefined };
    }
    if (mode === 'mirror') sym = seqs.map(mirrorSet);
    else if (mode === 'sound') {
      melody = seqs.map((q) => q[Math.floor(rng() * n)]);
      if (new Set(melody).size < 3) continue; // a melody needs some variety
      // ring i is right when its first wedge (the one at the reader line) has the melody colour
      sym = seqs.map((q, i) => all.filter((o) => q[mod(-o, n)] === melody![i]));
    } else sym = seqs.map(symSet);
    if (sym.some((x) => x.length === 0 || x.length === n)) continue;
    return { seqs, sym, goalSet: undefined, melody, targets: undefined, covers: undefined };
  }
  // never expected: a plain, solvable board
  const seqs = Array.from({ length: k }, () => makeSeq(rng, n, colors, 'mosaic'));
  return {
    seqs, sym: seqs.map(symSet), goalSet: undefined as Uint8Array | undefined, melody: undefined as number[] | undefined,
    targets: undefined as number[] | undefined, covers: undefined as [number, number][] | undefined,
  };
}
