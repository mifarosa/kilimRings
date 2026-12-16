/**
 * Swap mode: rings never turn. The player taps two wedges of the same ring and they trade places.
 * Each ring is solved on its own, so the fewest swaps for the board is the sum over rings.
 */

const key = (seq: number[]) => seq.join(',');

/** Fewest swaps from every arrangement of this ring's wedges to the target (BFS from the target; swaps undo themselves). */
export function swapDistMap(target: number[]): Map<string, number> {
  const dist = new Map<string, number>([[key(target), 0]]);
  let frontier = [target];
  const n = target.length;
  for (let d = 1; frontier.length; d++) {
    const next: number[][] = [];
    for (const s of frontier) {
      for (let a = 0; a < n; a++) {
        for (let b = a + 1; b < n; b++) {
          if (s[a] === s[b]) continue;
          const t = s.slice();
          t[a] = s[b];
          t[b] = s[a];
          const kk = key(t);
          if (dist.has(kk)) continue;
          dist.set(kk, d);
          next.push(t);
        }
      }
    }
    frontier = next;
  }
  return dist;
}

export const swapCost = (maps: Map<string, number>[], cells: number[][]) =>
  cells.reduce((acc, row, r) => acc + (maps[r].get(key(row)) ?? 99), 0);

export const swapSolved = (target: number[][], cells: number[][]) => cells.every((row, r) => row.every((v, j) => v === target[r][j]));

export function applySwap(cells: number[][], ring: number, a: number, b: number): number[][] {
  const out = cells.map((row) => row.slice());
  out[ring][a] = cells[ring][b];
  out[ring][b] = cells[ring][a];
  return out;
}

export interface SwapHint {
  ring: number;
  a: number;
  b: number;
}

/** A swap that brings the board one step closer to the target. */
export function hintSwap(maps: Map<string, number>[], cells: number[][]): SwapHint | null {
  for (let r = 0; r < cells.length; r++) {
    const row = cells[r];
    const d = maps[r].get(key(row)) ?? 0;
    if (d === 0) continue;
    for (let a = 0; a < row.length; a++) {
      for (let b = a + 1; b < row.length; b++) {
        if (row[a] === row[b]) continue;
        const t = row.slice();
        t[a] = row[b];
        t[b] = row[a];
        if ((maps[r].get(key(t)) ?? 99) === d - 1) return { ring: r, a, b };
      }
    }
  }
  return null;
}

/** Scramble the target with random swaps until the fewest-swaps count is exactly `want`. */
export function scrambleSwap(rng: () => number, target: number[][], maps: Map<string, number>[], want: number): number[][] {
  const n = target[0].length;
  for (let tries = 0; tries < 200; tries++) {
    let cells = target.map((row) => row.slice());
    for (let step = 0; step < 4 * want; step++) {
      const r = Math.floor(rng() * cells.length);
      const a = Math.floor(rng() * n);
      const b = Math.floor(rng() * n);
      if (a === b || cells[r][a] === cells[r][b]) continue;
      const next = applySwap(cells, r, a, b);
      const c = swapCost(maps, next);
      if (c > want) continue;
      cells = next;
      if (c === want) return cells;
    }
  }
  // never expected: one swap away
  for (let a = 1; a < n; a++) if (target[0][a] !== target[0][0]) return applySwap(target, 0, 0, a);
  return target.map((row) => row.slice());
}
