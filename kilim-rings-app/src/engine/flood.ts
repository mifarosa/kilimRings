/**
 * Flood mode ("Boya Dök"): the hub holds paint. Picking a colour repaints the hub and every wedge already
 * flooded, then the paint swallows every touching wedge of that colour. Goal: one colour everywhere.
 * Ring 0 is the outer ring, ring k-1 touches the hub. Cells are flat: index = ring * n + position.
 */

export interface FloodBoard {
  k: number;
  n: number;
  colors: number;
  cells: number[];
  hub: number;
}

export function neighbours(k: number, n: number): number[][] {
  const out: number[][] = [];
  for (let r = 0; r < k; r++) {
    for (let j = 0; j < n; j++) {
      const a = [r * n + ((j + 1) % n), r * n + ((j + n - 1) % n)];
      if (r > 0) a.push((r - 1) * n + j);
      if (r < k - 1) a.push((r + 1) * n + j);
      out.push(a);
    }
  }
  return out;
}

/** Wedges flooded with the hub's paint: reachable from the hub through wedges of the hub colour. */
export function floodRegion(b: FloodBoard, cells = b.cells, hub = b.hub): boolean[] {
  const { k, n } = b;
  const nb = neighbours(k, n);
  const inR = new Array<boolean>(k * n).fill(false);
  const st: number[] = [];
  for (let j = 0; j < n; j++) {
    const i = (k - 1) * n + j;
    if (cells[i] === hub) {
      inR[i] = true;
      st.push(i);
    }
  }
  while (st.length) {
    const i = st.pop()!;
    for (const m of nb[i]) if (!inR[m] && cells[m] === hub) {
      inR[m] = true;
      st.push(m);
    }
  }
  return inR;
}

/** Pick a colour: the flooded wedges take it, and the paint spreads. Returns the new cells. */
export function floodMove(b: FloodBoard, cells: number[], hub: number, c: number): number[] {
  const inR = floodRegion(b, cells, hub);
  return cells.map((v, i) => (inR[i] ? c : v));
}

export const floodDone = (cells: number[], hub: number) => cells.every((v) => v === hub);

// ---------------------------------------------------------------------------------------------
// Solver: the board is contracted into same-colour components. A state is the set of flooded
// components; colours outside never change. IDA* with two admissible bounds:
// colours still outside, and the farthest component (in component steps) from the flood.
// ---------------------------------------------------------------------------------------------

interface Graph {
  col: number[];
  adj: number[][];
  /** components touching the hub */
  inner: number[];
}

function contract(b: FloodBoard, cells: number[]): { g: Graph; compOf: number[] } {
  const { k, n } = b;
  const nb = neighbours(k, n);
  const compOf = new Array<number>(k * n).fill(-1);
  const col: number[] = [];
  for (let i = 0; i < k * n; i++) {
    if (compOf[i] >= 0) continue;
    const id = col.length;
    col.push(cells[i]);
    compOf[i] = id;
    const st = [i];
    while (st.length) {
      const x = st.pop()!;
      for (const m of nb[x]) if (compOf[m] < 0 && cells[m] === cells[i]) {
        compOf[m] = id;
        st.push(m);
      }
    }
  }
  const adjS = col.map(() => new Set<number>());
  for (let i = 0; i < k * n; i++) for (const m of nb[i]) if (compOf[m] !== compOf[i]) adjS[compOf[i]].add(compOf[m]);
  const inner = new Set<number>();
  for (let j = 0; j < n; j++) inner.add(compOf[(k - 1) * n + j]);
  return { g: { col, adj: adjS.map((s) => [...s]), inner: [...inner] }, compOf };
}

/** Fewest colour picks to finish, and the picks themselves. `limit` caps the search (null if not found). */
export function solveFlood(b: FloodBoard, cells: number[], hub: number, limit = 40): number[] | null {
  const { g } = contract(b, cells);
  const V = g.col.length;
  const start = new Array<boolean>(V).fill(false);
  for (const c of g.inner) if (g.col[c] === hub) start[c] = true;

  const grow = (flooded: boolean[], c: number): boolean[] => {
    const f = flooded.slice();
    // absorb every component of colour c touching the flood (or the hub)
    const st: number[] = [];
    const touch = (x: number) => {
      if (!f[x] && g.col[x] === c) {
        f[x] = true;
        st.push(x);
      }
    };
    for (const x of g.inner) touch(x);
    for (let x = 0; x < V; x++) if (flooded[x]) for (const m of g.adj[x]) touch(m);
    // components of colour c are never adjacent to each other, so one pass is enough
    st.length = 0;
    return f;
  };
  const h = (f: boolean[]): number => {
    const left = new Set<number>();
    for (let x = 0; x < V; x++) if (!f[x]) left.add(g.col[x]);
    // farthest component from the flood, counting the hub as flooded
    const d = new Array<number>(V).fill(-1);
    let q: number[] = [];
    for (let x = 0; x < V; x++) if (f[x]) {
      d[x] = 0;
      q.push(x);
    }
    for (const x of g.inner) if (d[x] < 0) {
      d[x] = 1;
      q.push(x);
    }
    let far = 0;
    for (let qi = 0; qi < q.length; qi++) {
      const x = q[qi];
      far = Math.max(far, d[x]);
      for (const m of g.adj[x]) if (d[m] < 0) {
        d[m] = d[x] + 1;
        q.push(m);
      }
    }
    q = [];
    return Math.max(left.size, far);
  };
  const frontierColours = (f: boolean[]): number[] => {
    const s = new Set<number>();
    for (const x of g.inner) if (!f[x]) s.add(g.col[x]);
    for (let x = 0; x < V; x++) if (f[x]) for (const m of g.adj[x]) if (!f[m]) s.add(g.col[m]);
    return [...s];
  };
  // a colour whose every remaining component touches the flood can be taken right away (never worse)
  const forced = (f: boolean[], fc: number[]): number => {
    for (const c of fc) {
      const grown = grow(f, c);
      let all = true;
      for (let x = 0; x < V && all; x++) if (g.col[x] === c && !grown[x]) all = false;
      if (all) return c;
    }
    return -1;
  };

  const path: number[] = [];
  let nodes = 0;
  const dfs = (f: boolean[], depth: number, bound: number): number => {
    const hv = h(f);
    if (hv === 0) return -1; // solved
    if (depth + hv > bound) return depth + hv;
    if (++nodes > 2_000_000) return Infinity;
    const fc = frontierColours(f);
    const fo = forced(f, fc);
    const order = fo >= 0 ? [fo] : fc;
    let min = Infinity;
    for (const c of order) {
      path.push(c);
      const r = dfs(grow(f, c), depth + 1, bound);
      if (r === -1) return -1;
      path.pop();
      if (r < min) min = r;
    }
    return min;
  };
  let bound = h(start);
  if (bound === 0) return [];
  while (bound <= limit) {
    const r = dfs(start, 0, bound);
    if (r === -1) return path.slice();
    if (r === Infinity) return null;
    bound = r;
  }
  return null;
}

/** A random board with patches of colour (each wedge copies a neighbour with probability `clump`). */
export function makeFloodBoard(rng: () => number, k: number, n: number, colors: number, clump: number): FloodBoard {
  const cells = new Array<number>(k * n).fill(-1);
  for (let r = 0; r < k; r++) {
    for (let j = 0; j < n; j++) {
      const near: number[] = [];
      if (j > 0) near.push(cells[r * n + j - 1]);
      if (r > 0) near.push(cells[(r - 1) * n + j]);
      cells[r * n + j] = near.length && rng() < clump ? near[Math.floor(rng() * near.length)] : Math.floor(rng() * colors);
    }
  }
  return { k, n, colors, cells, hub: Math.floor(rng() * colors) };
}
