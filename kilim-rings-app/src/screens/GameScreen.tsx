import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../AppContext';
import { Board, type BoardHandle } from '../components/Board';
import { SwapBoard, type Cell } from '../components/SwapBoard';
import { FloodBoard } from '../components/FloodBoard';
import { floodDone, floodMove, floodRegion, solveFlood } from '../engine/flood';
import { floodGeo } from '../engine/floodShapes';
import { RingPaths } from '../components/RingPaths';
import { Btn, IconBtn } from '../components/ui';
import { lum, ringRadii, SHAPES } from '../engine/geometry';
import { applyMove, buildLevel, colorAt, hintFor, hintRule, isSolved, LEVEL_COUNT, PANOS, ringStates, ruleMove, solveRule, starsFor, startMask, type Level } from '../engine/levels';
import { applySwap, hintSwap, swapSolved } from '../engine/swap';
import { haptic, playMelody, playNote, playSfx } from '../feedback';
import { C, SERIF } from '../theme';

interface Game {
  offs: number[];
  /** swap mode: current wedges per ring */
  cells: number[][];
  /** flood mode: current colours (flat) and the hub's paint */
  fcells: number[];
  fhub: number;
  moves: number;
  /** rule state (once: turned rings, lockon: settled rings) */
  mask: number;
  undo: { offs: number[]; cells: number[][]; fcells: number[]; fhub: number; moves: number; mask: number }[];
  done: boolean;
  busy: boolean;
}

export function GameScreen({ idx, onBack, onGoto, onMap }: { idx: number; onBack: () => void; onGoto: (i: number) => void; onMap: () => void }) {
  const { t, S, save, update } = useApp();
  const insets = useSafeAreaInsets();
  const [L, setL] = useState<Level | null>(null);

  // BFS for the biggest levels takes a few hundred ms: let the "loading" frame paint first
  useEffect(() => {
    setL(null);
    const h = setTimeout(() => setL(buildLevel(idx)), 30);
    return () => clearTimeout(h);
  }, [idx]);

  if (!L) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 12, alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={{ color: C.muted }}>{t('loading')}</Text>
      </View>
    );
  }
  return <Play key={L.idx} L={L} onBack={onBack} onGoto={onGoto} onMap={onMap} t={t} S={S} save={save} update={update} insets={insets} />;
}

type PlayProps = {
  L: Level; onBack: () => void; onGoto: (i: number) => void; onMap: () => void;
  t: ReturnType<typeof useApp>['t']; S: ReturnType<typeof useApp>['S'];
  save: ReturnType<typeof useApp>['save']; update: ReturnType<typeof useApp>['update'];
  insets: { top: number; bottom: number };
};

function Play({ L, onBack, onGoto, onMap, t, S, save, update, insets }: PlayProps) {
  const swapStart = () => (L.swapStart ?? []).map((row) => row.slice());
  const g = useRef<Game>({ offs: L.start.slice(), cells: swapStart(), fcells: L.floodStart ?? [], fhub: L.floodHub ?? 0, moves: 0, mask: startMask(L, L.start), undo: [], done: false, busy: false });
  const handle = useRef<BoardHandle | null>(null);
  const [offs, setOffs] = useState(L.start.slice());
  const [cells, setCells] = useState(swapStart());
  const [sel, setSel] = useState<Cell | null>(null);
  const [fcells, setFcells] = useState(L.floodStart ?? []);
  const [fhub, setFhub] = useState(L.floodHub ?? 0);
  const [fresh, setFresh] = useState<number[]>([]);
  const [hintColor, setHintColor] = useState(-1);
  const [hintCells, setHintCells] = useState<Cell[]>([]);
  const [moves, setMoves] = useState(0);
  const [mask, setMask] = useState(startMask(L, L.start));
  const [stuck, setStuck] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [done, setDone] = useState(false);
  const [hintRing, setHintRing] = useState(-1);
  const [win, setWin] = useState<null | { stars: number }>(null);
  const [boardSize, setBoardSize] = useState(0);
  const [zoom, setZoom] = useState(false);
  // memory mode: the target flashes at the start and can be peeked at twice more
  const [peek, setPeek] = useState(L.mode === 'memory');
  const [peeks, setPeeks] = useState(2);
  const peekTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const melodyStop = useRef<() => void>(() => {});
  const { width: winW } = useWindowDimensions();
  const [toastMsg, setToastMsg] = useState('');
  const toastOp = useRef(new Animated.Value(0)).current;
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const winTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const opt = save.opt;

  const toast = useCallback((msg: string, ms = 3200) => {
    setToastMsg(msg);
    Animated.timing(toastOp, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => Animated.timing(toastOp, { toValue: 0, duration: 250, useNativeDriver: true }).start(), ms);
  }, [toastOp]);

  useEffect(() => {
    if (L.tips.length) toast(L.tips.map((k) => (S as any)[k] as string).join('  '), 5200);
    let h: ReturnType<typeof setTimeout> | undefined;
    if (L.mode === 'memory') peekTimer.current = setTimeout(() => setPeek(false), 4500);
    if (L.mode === 'sound' && L.melody) h = setTimeout(() => (melodyStop.current = playMelody(L.melody!, opt.sound)), 900);
    return () => {
      clearTimeout(h);
      melodyStop.current();
      clearTimeout(peekTimer.current);
      clearTimeout(toastTimer.current);
      clearTimeout(winTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sync = () => {
    setOffs(g.current.offs.slice());
    setCells(g.current.cells.map((row) => row.slice()));
    setFcells(g.current.fcells);
    setFhub(g.current.fhub);
    setMoves(g.current.moves);
    setMask(g.current.mask);
    setCanUndo(g.current.undo.length > 0);
  };

  const checkWin = () => {
    const G = g.current;
    if (G.done || !(L.mode === 'swap' ? swapSolved(L.seqs, G.cells) : L.mode === 'flood' ? floodDone(G.fcells, G.fhub) : isSolved(L, G.offs))) return;
    G.done = true;
    setDone(true);
    if (L.mode === 'sound' && L.melody) melodyStop.current = playMelody(L.melody, opt.sound);
    else playSfx('win', opt.sound);
    haptic.win(opt.haptic);
    const st = starsFor(G.moves, L.par);
    update((s) => ({
      ...s,
      stars: { ...s.stars, [L.idx]: Math.max(s.stars[L.idx] || 0, st) },
      // prototype panels never move the story progress
      unlocked: PANOS[L.pano].proto ? s.unlocked : Math.max(s.unlocked, Math.min(LEVEL_COUNT - 1, L.idx + 1)),
    }));
    clearTimeout(winTimer.current);
    winTimer.current = setTimeout(() => setWin({ stars: st }), 700);
  };

  const onMove = (ring: number, steps: number) => {
    const G = g.current;
    if (L.rule) {
      const d = ((steps % L.n) + L.n) % L.n;
      if (d === 0) {
        sync();
        return;
      }
      const r = ruleMove(L, G.offs, G.mask, ring, d);
      if (!r) {
        // the rule forbids this drag: put the rings back
        G.busy = true;
        playSfx('bad', opt.sound);
        haptic.warn(opt.haptic);
        toast(t('locked'), 1400);
        sync();
        if (handle.current) handle.current.animateTo(G.offs, () => (G.busy = false));
      else G.busy = false; // swap mode has no turning rings to animate
        return;
      }
      G.undo.push({ offs: G.offs.slice(), cells: G.cells, fcells: G.fcells, fhub: G.fhub, moves: G.moves, mask: G.mask });
      G.offs = r.offs;
      G.mask = r.mask;
      G.moves++;
      handle.current?.snapTo(G.offs);
      playSfx('snap', opt.sound);
      haptic.snap(opt.haptic);
      sync();
      if (!isSolved(L, G.offs)) {
        const dead = solveRule(L, G.offs, G.mask) === null;
        setStuck(dead);
        if (dead) {
          playSfx('bad', opt.sound);
          toast(t('stuck'), 4000);
        }
      }
      checkWin();
      return;
    }
    // a drag that ends where it started (no turn, or whole turns) is not a move
    if (((steps % L.n) + L.n) % L.n !== 0) {
      G.undo.push({ offs: G.offs.slice(), cells: G.cells, fcells: G.fcells, fhub: G.fhub, moves: G.moves, mask: G.mask });
      G.offs = applyMove(L, G.offs, ring, steps);
      G.moves++;
      handle.current?.snapTo(G.offs);
      if (L.mode === 'sound') playNote(colorAt(L, ring, 0, G.offs[ring]), opt.sound);
      else playSfx('snap', opt.sound);
      haptic.snap(opt.haptic);
    }
    sync();
    checkWin();
  };

  // swap mode: trade two wedges of one ring; wedges that land on their target colour flash
  const [fixed, setFixed] = useState<Cell[]>([]);
  const doSwap = (ring: number, a: number, b: number) => {
    const G = g.current;
    if (G.cells[ring][a] === G.cells[ring][b]) {
      // same colour: swapping changes nothing, so it is not a move
      haptic.tick(opt.haptic);
      return;
    }
    setHintCells([]);
    G.undo.push({ offs: G.offs.slice(), cells: G.cells, fcells: G.fcells, fhub: G.fhub, moves: G.moves, mask: G.mask });
    G.cells = applySwap(G.cells, ring, a, b);
    G.moves++;
    const now = ([a, b] as number[]).filter((j) => G.cells[ring][j] === L.seqs[ring][j]).map((j) => [ring, j] as Cell);
    setFixed(now);
    if (now.length) {
      playSfx('snap', opt.sound);
      haptic.snap(opt.haptic);
    } else {
      playSfx('tick', opt.sound);
      haptic.tick(opt.haptic);
    }
    sync();
    checkWin();
  };
  // tap a wedge, then another wedge of the same ring; a tap on another ring picks that wedge instead
  const onSwapTap = (c: Cell) => {
    if (g.current.done) return;
    if (!sel || sel[0] !== c[0]) {
      setSel(c);
      playSfx('tick', opt.sound);
      haptic.tick(opt.haptic);
      return;
    }
    setSel(null);
    if (sel[1] !== c[1]) doSwap(c[0], sel[1], c[1]);
  };
  const onSwapDrop = (from: Cell, to: Cell) => {
    setSel(null);
    if (g.current.done) return;
    if (from[0] !== to[0]) {
      playSfx('bad', opt.sound);
      haptic.warn(opt.haptic);
      toast(t('swapRing'), 1600);
      return;
    }
    doSwap(from[0], from[1], to[1]);
  };

  // flood mode: pick a colour; the paint takes it and spreads
  const floodBoard = L.floodShape ? floodGeo(L.floodShape) : { nb: [], inner: [] };
  const onFloodPick = (c: number) => {
    const G = g.current;
    if (G.done || c === G.fhub) return;
    const before = floodRegion(floodBoard, G.fcells, G.fhub);
    const next = floodMove(floodBoard, G.fcells, G.fhub, c);
    G.undo.push({ offs: G.offs.slice(), cells: G.cells, fcells: G.fcells, fhub: G.fhub, moves: G.moves, mask: G.mask });
    G.fcells = next;
    G.fhub = c;
    G.moves++;
    const after = floodRegion(floodBoard, next, c);
    const got = after.map((on, i) => (on && !before[i] ? i : -1)).filter((i) => i >= 0);
    setFresh(got);
    setHintColor(-1);
    if (got.length) {
      playSfx('snap', opt.sound);
      haptic.snap(opt.haptic);
    } else {
      playSfx('tick', opt.sound);
      haptic.tick(opt.haptic);
    }
    sync();
    checkWin();
  };

  const onTick = () => {
    playSfx('tick', opt.sound);
    haptic.tick(opt.haptic);
  };
  const dyn = ringStates(L, mask);
  const onLockedTap = (ring: number) => {
    playSfx('bad', opt.sound);
    haptic.warn(opt.haptic);
    const st = dyn[ring];
    toast(st === 'used' ? t('usedRing') : st === 'pinned' ? t('pinnedRing') : t('locked'), 1600);
  };

  const run = (fn: () => void) => {
    const G = g.current;
    if (G.done || G.busy) return;
    fn();
  };

  const doHint = () =>
    run(() => {
      if (L.mode === 'flood') {
        const sol = solveFlood(floodBoard, g.current.fcells, g.current.fhub);
        if (!sol || !sol.length) return;
        setHintColor(sol[0]);
        toast(t('h_pick'), 2400);
        return;
      }
      if (L.mode === 'swap') {
        const hs = hintSwap(L.swapMaps!, g.current.cells);
        if (!hs) return;
        setSel(null);
        setHintCells([[hs.ring, hs.a], [hs.ring, hs.b]]);
        toast(t('h_swap'), 3600);
        return;
      }
      const h = L.rule ? hintRule(L, g.current.offs, g.current.mask) : hintFor(L, g.current.offs);
      if (!h) {
        if (L.rule) toast(t('stuck'), 3000);
        return;
      }
      setHintRing(h.ring);
      const names = S.ringNames;
      const nm = h.ring === L.k - 1 ? names[4] : names[h.ring];
      toast(`${nm} ${t('h_ring')} ${Math.abs(h.steps)} ${h.steps > 0 ? t('h_cw') : t('h_ccw')}`, 4200);
    });

  const doUndo = () =>
    run(() => {
      const G = g.current;
      const u = G.undo.pop();
      if (!u) return;
      setHintRing(-1);
      setHintCells([]);
      setSel(null);
      G.offs = u.offs.slice();
      G.cells = u.cells;
      G.fcells = u.fcells;
      G.fhub = u.fhub;
      setFresh([]);
      setHintColor(-1);
      G.moves = u.moves;
      G.mask = u.mask;
      setStuck(false);
      G.busy = true;
      sync();
      if (handle.current) handle.current.animateTo(G.offs, () => (G.busy = false));
      else G.busy = false; // swap mode has no turning rings to animate
    });

  const doRestart = () => {
    const G = g.current;
    if (G.busy) return;
    clearTimeout(winTimer.current);
    setWin(null);
    setHintRing(-1);
    G.done = false;
    setDone(false);
    G.offs = L.start.slice();
    G.cells = swapStart();
    G.fcells = L.floodStart ?? [];
    G.fhub = L.floodHub ?? 0;
    setFresh([]);
    setHintColor(-1);
    setSel(null);
    setFixed([]);
    setHintCells([]);
    G.moves = 0;
    G.mask = startMask(L, L.start);
    G.undo = [];
    setStuck(false);
    G.busy = true;
    sync();
    if (handle.current) handle.current.animateTo(G.offs, () => (G.busy = false));
      else G.busy = false; // swap mode has no turning rings to animate
  };

  const R = ringRadii(L.k);
  return (
    <View style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.bar}>
        <IconBtn testID="game-back" glyph="‹" label={t('back')} onPress={onMap} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.gTitle} testID="g-title">{t('level')} {L.idx + 1} / {LEVEL_COUNT}</Text>
          <Text style={styles.gSub}>{t('pano')} {L.pano + 1} · {PANOS[L.pano].name}</Text>
          {L.mode && <Text style={styles.gRule} testID="g-goal">{t('goal')}: {t(('m_' + L.mode) as any)}</Text>}
          {L.rule && <Text style={styles.gRule} testID="g-rule">{t('rule')}: {t(L.rule === 'once' ? 'r_once' : 'r_lockon')}</Text>}
        </View>
        {(!L.mode || L.mode === 'swap') && (
          <Pressable
            testID="target-thumb"
            accessibilityRole="button"
            accessibilityLabel={t('targetZoom')}
            onPress={() => setZoom(true)}
            style={{ alignItems: 'center', gap: 2 }}
          >
            <Svg width={72} height={72} viewBox="-200 -200 400 400">
              {L.seqs.map((s, i) => (
                <RingPaths key={i} seq={s} pal={L.pal} r1={R[i][0]} r2={R[i][1]} big={opt.contrast} skin={L.skin} />
              ))}
            </Svg>
            <Text style={styles.targetLbl}>{t('target')} 🔍</Text>
          </Pressable>
        )}
        {L.mode === 'memory' && (
          <Pressable
            testID="peek"
            accessibilityRole="button"
            accessibilityLabel={t('peek')}
            disabled={peeks <= 0 || peek}
            onPress={() => {
              setPeeks((q) => q - 1);
              setPeek(true);
              clearTimeout(peekTimer.current);
              peekTimer.current = setTimeout(() => setPeek(false), 3000);
            }}
            style={[styles.modeBtn, (peeks <= 0 || peek) && { opacity: 0.4 }]}
          >
            <Text style={styles.modeGlyph}>👁</Text>
            <Text style={styles.targetLbl}>{t('peek')} {peeks}</Text>
          </Pressable>
        )}
        {L.mode === 'sound' && (
          <Pressable
            testID="listen"
            accessibilityRole="button"
            accessibilityLabel={t('listen')}
            onPress={() => {
              melodyStop.current();
              melodyStop.current = playMelody(L.melody ?? [], opt.sound);
            }}
            style={styles.modeBtn}
          >
            <Text style={styles.modeGlyph}>🔊</Text>
            <Text style={styles.targetLbl}>{t('listen')}</Text>
          </Pressable>
        )}
      </View>

      <View
        style={styles.boardWrap}
        onLayout={(e) => setBoardSize(Math.floor(Math.min(e.nativeEvent.layout.width, e.nativeEvent.layout.height)))}
      >
        {boardSize > 0 && L.mode === 'swap' && (
          <SwapBoard
            level={L}
            size={boardSize}
            big={opt.contrast}
            cells={cells}
            sel={sel}
            hint={hintCells}
            fixed={fixed}
            ghost={L.inP < 3}
            celebrate={done}
            disabled={done}
            onTap={onSwapTap}
            onDrop={onSwapDrop}
          />
        )}
        {boardSize > 0 && L.mode === 'flood' && (
          <FloodBoard
            level={L}
            size={boardSize}
            big={opt.contrast}
            cells={fcells}
            hub={fhub}
            fresh={fresh}
            celebrate={done}
            disabled={done}
            onPick={onFloodPick}
          />
        )}
        {boardSize > 0 && L.mode !== 'swap' && L.mode !== 'flood' && (
          <Board
            level={L}
            size={boardSize}
            big={opt.contrast}
            offs={offs}
            assist={opt.assist && !L.goalSet}
            dyn={L.rule ? dyn : undefined}
            hintRing={hintRing}
            celebrate={done}
            disabled={done}
            onTick={onTick}
            onLockedTap={onLockedTap}
            onMove={(r, s) => {
              setHintRing(-1);
              onMove(r, s);
            }}
            handleRef={handle}
          />
        )}
      </View>

      {L.mode === 'flood' && (
        <View style={styles.palette} testID="flood-palette">
          {Array.from(new Set(L.floodStart)).sort().map((c) => (
            <Pressable
              key={c}
              testID={`pick-${c}`}
              accessibilityRole="button"
              accessibilityLabel={`colour ${c + 1}`}
              disabled={done || c === fhub}
              onPress={() => run(() => onFloodPick(c))}
              style={[
                styles.swatch,
                { backgroundColor: L.pal[c], opacity: c === fhub ? 0.35 : 1 },
                c === hintColor && { borderColor: '#ffffff', borderWidth: 5 },
              ]}
            >
              <Svg width={26} height={26} viewBox="-15 -15 30 30">
                <Path d={SHAPES[c % SHAPES.length](11)} fill={lum(L.pal[c]) > 0.55 ? '#2a1f3d' : '#fff6df'} />
              </Svg>
            </Pressable>
          ))}
        </View>
      )}
      <View style={styles.status}>
        <Text style={styles.statusTxt} testID="moves">{t('moves')}: {moves}</Text>
        {L.rule === 'once' && (
          <Text style={styles.statusTxt} testID="rights">{t('rights')}: {dyn.filter((d) => d === 'free').length}</Text>
        )}
        <Text style={styles.statusTxt}>{t('par')}: {L.par}</Text>
      </View>
      {stuck && <Text style={styles.stuck} testID="stuck">{t('stuck')}</Text>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn testID="btn-undo" label={`↶ ${t('undo')}`} onPress={doUndo} disabled={!canUndo} />
        <Btn testID="btn-hint" label={`💡 ${t('hint')}`} onPress={doHint} kind="accent" />
        <Btn testID="btn-restart" label={`⟲ ${t('restart')}`} onPress={doRestart} />
      </View>

      <Animated.View pointerEvents="none" style={[styles.toast, { top: insets.top + 88, opacity: toastOp }]}>
        <Text style={{ color: C.ink, fontSize: 14, textAlign: 'center' }}>{toastMsg}</Text>
      </Animated.View>

      {(zoom || peek) && (
        <Pressable testID="target-zoom" style={styles.zoom} onPress={() => { setZoom(false); setPeek(false); }} accessibilityLabel={t('close')}>
          <Text style={styles.zoomTitle}>{t('target')}</Text>
          <Svg width={Math.min(winW - 32, 420)} height={Math.min(winW - 32, 420)} viewBox="-200 -200 400 400">
            {L.seqs.map((s, i) => (
              <RingPaths key={i} seq={s} pal={L.pal} r1={R[i][0]} r2={R[i][1]} big skin={L.skin} />
            ))}
          </Svg>
          <Text style={{ color: C.muted }}>{t('tapToClose')}</Text>
        </Pressable>
      )}

      {win && (
        <View style={[styles.win, { paddingBottom: insets.bottom + 16 }]} testID="win">
          <View style={styles.winCard}>
            <Text style={styles.winTitle}>{t('won')}</Text>
            <Text style={styles.winStars}>
              {[1, 2, 3].map((n) => (
                <Text key={n} style={n <= win.stars ? undefined : { color: '#5a4c83' }}>★</Text>
              ))}
            </Text>
            <Text style={{ color: C.muted, textAlign: 'center' }}>
              {t('moves')}: {moves} · {t('par')}: {L.par}
              {L.idx + 1 >= LEVEL_COUNT ? `  ${t('allDone')}` : ''}
            </Text>
            {L.idx + 1 < LEVEL_COUNT && <Btn testID="btn-next" big kind="primary" label={t('next')} onPress={() => onGoto(L.idx + 1)} />}
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Btn label={t('replay')} onPress={doRestart} />
              <Btn label={t('collection')} onPress={onMap} />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 16 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56 },
  gTitle: { color: C.ink, fontWeight: '800', fontSize: 18 },
  gSub: { color: C.muted, fontSize: 13 },
  modeBtn: { alignItems: 'center', gap: 2, width: 72 },
  modeGlyph: { fontSize: 36, lineHeight: 44 },
  gRule: { color: C.gold, fontSize: 13, fontWeight: '700' },
  palette: { flexDirection: 'row', justifyContent: 'center', gap: 12, paddingTop: 8 },
  swatch: { width: 50, height: 50, borderRadius: 25, borderWidth: 3, borderColor: '#140f19', alignItems: 'center', justifyContent: 'center' },
  stuck: { color: '#ff9d8f', textAlign: 'center', fontWeight: '700', paddingBottom: 8 },
  targetLbl: { fontSize: 10, color: C.muted, textTransform: 'uppercase', letterSpacing: 1 },
  boardWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 0 },
  status: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6, paddingTop: 6, paddingBottom: 10 },
  statusTxt: { color: C.muted, fontSize: 14 },
  toast: { position: 'absolute', left: 16, right: 16, backgroundColor: 'rgba(0,0,0,0.55)', padding: 10, borderRadius: 12 },
  zoom: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(21,15,38,0.94)', alignItems: 'center', justifyContent: 'center', gap: 16 },
  zoomTitle: { color: C.ink, fontFamily: SERIF, fontSize: 24, fontWeight: '700' },
  win: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(21,15,38,0.8)', justifyContent: 'flex-end', paddingHorizontal: 16 },
  winCard: { backgroundColor: C.card, borderWidth: 2, borderColor: C.gold, borderRadius: 24, padding: 16, paddingTop: 20, gap: 12 },
  winTitle: { color: C.ink, fontFamily: SERIF, fontSize: 24, fontWeight: '700', textAlign: 'center' },
  winStars: { fontSize: 44, letterSpacing: 6, color: C.gold, textAlign: 'center' },
});
