// Verifies the TypeScript engine matches the PWA's game.js and that every level is solvable.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { applySwap, hintSwap, swapSolved } from '../src/engine/swap';
import { floodDone, floodMove, solveFlood } from '../src/engine/flood';
import { floodGeo } from '../src/engine/floodShapes';
import { buildLevel, hintFor, hintRule, applyMove, isSolved, LEVEL_COUNT, PER_PANO, ruleMove, startMask, starsFor } from '../src/engine/levels';

const src = fs.readFileSync(process.argv[2], 'utf8').split('\n');
// lines 54..199 of the PWA hold the pure logic (rng, panels, generation, solver, hints)
const code = src.slice(53, 199).join('\n') + '\n;this.buildLevel=buildLevel;this.hintFor=hintFor;this.applyMove=applyMove;this.isSolved=isSolved;';
const ctx: any = {};
vm.createContext(ctx);
vm.runInContext(code, ctx);

const md = (x: number, n: number) => ((x % n) + n) % n;
/** Independent re-statement of each mode's goal; the solved state found by the hints must satisfy it. */
function checkMode(a: ReturnType<typeof buildLevel>, offs: number[], i: number) {
  const at = (r: number, p: number) => a.seqs[r][md(p - offs[r], a.n)];
  const positions = Array.from({ length: a.n }, (_, p) => p);
  if (a.mode === 'path') assert.ok(positions.some((p) => a.seqs.every((_, r) => at(r, p) === 0)), `path corridor L${i}`);
  if (a.mode === 'neighbor') {
    for (let r = 0; r < a.k - 1; r++) for (const p of positions) assert.notEqual(at(r, p), at(r + 1, p), `neighbor clash L${i}`);
  }
  if (a.mode === 'ray') for (const p of positions) assert.ok(a.seqs.every((_, r) => at(r, p) === at(0, p)), `ray L${i}`);
  if (a.mode === 'mirror') for (let r = 0; r < a.k; r++) for (const p of positions) assert.equal(at(r, p), at(r, a.n - 1 - p), `mirror L${i}`);
  if (a.mode === 'sound') for (let r = 0; r < a.k; r++) assert.equal(at(r, 0), a.melody![r], `melody L${i}`);
  if (a.mode === 'memory') for (let r = 0; r < a.k; r++) assert.ok(a.sym[r].includes(md(offs[r], a.n)), `memory L${i}`);
  // number modes, restated from scratch
  const spoke = (p: number) => a.seqs.map((_, r) => at(r, p));
  const sum = (p: number) => spoke(p).reduce((x, y) => x + y, 0);
  if (a.mode === 'sum' || a.mode === 'window') for (const p of positions) assert.equal(sum(p), a.targets![0], `sum L${i}`);
  if (a.mode === 'safe') for (const p of positions) assert.equal(sum(p), a.targets![p], `safe L${i}`);
  if (a.mode === 'sudoku') for (const p of positions) assert.deepEqual(spoke(p).slice().sort(), [1, 2, 3, 4], `sudoku L${i}`);
  if (a.mode === 'window') assert.ok(a.covers && a.covers.length > 0, `covers L${i}`);
  // a freshly built level is never solved at the start
  assert.ok(!isSolved(a, a.start), `start not solved L${i}`);
}
let pars: number[] = [];
const t0 = Date.now();
// Panels 0-6 are untouched PWA levels; later panels use chained bridges (harder), so they only need to be solvable.
const PWA_LEVELS = 35;
for (let i = 0; i < LEVEL_COUNT; i++) {
  const a = buildLevel(i);
  const b = i < PWA_LEVELS ? ctx.buildLevel(i) : null;
  if (b) {
    for (const key of ['seqs', 'start', 'links', 'locked', 'tips']) b[key] = JSON.parse(JSON.stringify(b[key])); // drop vm-realm prototypes
    const pairs = a.groups.map((g) => [g[0][0], g[1][0], g[0][1] * g[1][1]]);
    assert.deepEqual(a.seqs, b.seqs, `seqs L${i}`);
    assert.deepEqual(a.start, b.start, `start L${i}`);
    assert.deepEqual(pairs, b.links, `links L${i}`);
    assert.deepEqual(a.locked, b.locked, `locked L${i}`);
    assert.deepEqual(a.tips, b.tips, `tips L${i}`);
    assert.equal(a.par, b.par, `par L${i}`);
    assert.deepEqual(Array.from(a.dist), Array.from(b.dist), `dist L${i}`);
  }
  assert.ok(a.par >= 1 && a.par < 255, `par range L${i}`);
  if (a.mode === 'flood') {
    // flood mode: follow the solver's picks one at a time (like the hint button) to the end
    const fb = floodGeo(a.floodShape!);
    // the graph must be symmetric (if a touches b, b touches a) and every cell reachable from the hub
    fb.nb.forEach((ns, x) => ns.forEach((y) => assert.ok(fb.nb[y].includes(x), `flood graph symmetric L${i}`)));
    assert.equal(fb.paths.length, a.floodStart!.length, `flood geometry size L${i}`);
    let cells = a.floodStart!, hub = a.floodHub!, n = 0;
    assert.ok(!floodDone(cells, hub), `flood start not solved L${i}`);
    while (!floodDone(cells, hub)) {
      const sol = solveFlood(fb, cells, hub);
      assert.ok(sol && sol.length, `flood hint L${i}`);
      cells = floodMove(fb, cells, hub, sol![0]);
      hub = sol![0];
      assert.ok(++n <= 40, `flood loop L${i}`);
    }
    assert.equal(n, a.par, `flood hint path = par L${i}`);
    pars.push(a.par);
    continue;
  }
  if (a.mode === 'swap') {
    // swap mode: follow swap hints from the scrambled board; must reach the target in exactly `par` swaps
    let cells = a.swapStart!.map((r) => r.slice());
    assert.ok(!swapSolved(a.seqs, cells), `swap start not solved L${i}`);
    let n = 0;
    while (!swapSolved(a.seqs, cells)) {
      const h = hintSwap(a.swapMaps!, cells);
      assert.ok(h, `swap hint L${i}`);
      assert.notEqual(cells[h!.ring][h!.a], cells[h!.ring][h!.b], `swap changes colours L${i}`);
      cells = applySwap(cells, h!.ring, h!.a, h!.b);
      assert.ok(++n <= 20, `swap loop L${i}`);
    }
    assert.equal(n, a.par, `swap hint path = par L${i}`);
    // every wedge stays in its ring: the multiset of colours per ring never changes
    a.seqs.forEach((row, r) => assert.deepEqual(a.swapStart![r].slice().sort(), row.slice().sort(), `swap colours L${i}`));
    pars.push(a.par);
    continue;
  }
  // follow hints to the end: must solve in exactly `par` moves
  let offs = a.start.slice();
  let mask = startMask(a, offs);
  let moves = 0;
  while (!isSolved(a, offs)) {
    const h = a.rule ? hintRule(a, offs, mask) : hintFor(a, offs);
    assert.ok(h, `hint L${i}`);
    if (a.rule) {
      const r = ruleMove(a, offs, mask, h!.ring, ((h!.steps % a.n) + a.n) % a.n);
      assert.ok(r, `rule move legal L${i}`);
      offs = r!.offs;
      mask = r!.mask;
    } else {
      offs = applyMove(a, offs, h!.ring, h!.steps);
    }
    moves++;
    assert.ok(moves <= 40, `loop L${i}`);
  }
  if (a.mode) checkMode(a, offs, i);
  assert.ok(a.par >= 1 && a.par <= 12, `par sane L${i}: ${a.par}`);
  assert.equal(moves, a.par, `hint path = par L${i}`);
  pars.push(a.par);
}
// rule semantics
{
  const L = buildLevel(120); // once
  const first = L.start.findIndex((_, r) => r >= 0);
  const m1 = ruleMove(L, L.start, 0, first, 1);
  assert.ok(m1, 'once: first turn allowed');
  assert.equal(ruleMove(L, m1!.offs, m1!.mask, first, 2), null, 'once: second turn of the same ring refused');
  const K = buildLevel(127); // lockon with bridges
  assert.equal(startMask(K, K.start), 0, 'lockon: nothing starts locked');
}
assert.equal(starsFor(3, 3), 3);
assert.equal(starsFor(5, 3), 2);
assert.equal(starsFor(6, 3), 1);
console.log(`OK: ${LEVEL_COUNT} levels (first ${PWA_LEVELS} identical to PWA), all solved by hints in par moves (${Date.now() - t0} ms)`);
console.log('pars:', pars.join(' '));
