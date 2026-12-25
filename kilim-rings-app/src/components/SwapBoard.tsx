import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { GAP, INNER, innerFor, OUTER, pt, ringRadii, wedge } from '../engine/geometry';
import type { Level } from '../engine/levels';
import { RingPaths } from './RingPaths';

/** A wedge on the board: [ring, index]. */
export type Cell = [number, number];

interface Props {
  level: Level;
  size: number;
  big: boolean;
  cells: number[][];
  /** first tapped wedge, waiting for its partner */
  sel: Cell | null;
  /** hint: the two wedges to swap */
  hint: Cell[];
  /** wedges that just reached their target colour: they flash once */
  fixed: Cell[];
  /** easy levels: every wrong slot shows the colour it wants */
  ghost: boolean;
  celebrate: boolean;
  disabled: boolean;
  onTap: (c: Cell) => void;
  /** drag-and-drop: a wedge dropped on another wedge */
  onDrop: (from: Cell, to: Cell) => void;
}

const same = (a: Cell | null, b: Cell | null) => !!a && !!b && a[0] === b[0] && a[1] === b[1];

/** Swap mode board: rings stay still. Tap two wedges of a ring, or drag one onto another. */
export function SwapBoard({ level: L, size, big, cells, sel, hint, fixed, ghost, celebrate, disabled, onTap, onDrop }: Props) {
  const radii = useMemo(() => ringRadii(L.k), [L.k]);
  const step = 360 / L.n;
  const sc = 400 / size;
  const [drag, setDrag] = useState<null | { from: Cell; over: Cell | null; x: number; y: number; sx: number; sy: number; moved: boolean }>(null);

  const toBoard = (lx: number, ly: number) => ({ x: (lx - size / 2) * sc, y: (ly - size / 2) * sc });
  const cellAt = (lx: number, ly: number): Cell | null => {
    const { x, y } = toBoard(lx, ly);
    const r = Math.hypot(x, y);
    if (r < innerFor(L.k) - 4 || r > OUTER + 10) return null;
    const ring = radii.findIndex(([r1, r2]) => r >= r1 - GAP / 2 && r <= r2 + GAP / 2 + 6);
    if (ring < 0) return null;
    const ang = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
    return [ring, Math.floor(ang / step) % L.n];
  };

  // a quick white flash on wedges that just fell into place
  const flash = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!fixed.length) return;
    flash.setValue(0.75);
    Animated.timing(flash, { toValue: 0, duration: 650, useNativeDriver: true }).start();
  }, [fixed, flash]);

  const wedgeOf = (c: Cell, pad = 0) => wedge(radii[c[0]][0] - pad, radii[c[0]][1] + pad, c[1] * step + 0.6, (c[1] + 1) * step - 0.6);
  const outline = (c: Cell, color: string, w: number, k: string) => <Path key={k} d={wedgeOf(c)} fill="none" stroke={color} strokeWidth={w} />;

  const active = drag ? drag.from : sel;
  const correct: Cell[] = [];
  const wrong: Cell[] = [];
  cells.forEach((row, r) => row.forEach((v, j) => (v === L.seqs[r][j] ? correct : wrong).push([r, j])));

  return (
    <View style={{ width: size, height: size }} testID="swap-board" accessibilityLabel="puzzle board">
      <Svg width={size} height={size} viewBox="-200 -200 400 400">
        {cells.map((seq, i) => (
          <RingPaths key={i} seq={seq} pal={L.pal} r1={radii[i][0]} r2={radii[i][1]} big={big} skin={L.skin} />
        ))}
        {/* wedges already in place get a thin gold rim */}
        {!celebrate && correct.map((c) => outline(c, '#f3b94a', 2.5, `ok${c[0]}-${c[1]}`))}
        {/* easy levels: a small dot at the inner edge of a wrong slot shows the colour it wants */}
        {ghost && !celebrate && wrong.map(([r, j]) => {
          const [x, y] = pt(radii[r][0] + 8, (j + 0.5) * step);
          return <Circle key={`gh${r}-${j}`} cx={x} cy={y} r={6} fill={L.pal[L.seqs[r][j]]} stroke="#140f19" strokeWidth={2} strokeDasharray="2 2" />;
        })}
        {/* a picked wedge dims the other rings: only its own ring can take the swap */}
        {active && radii.map(([r1, r2], i) =>
          i === active[0] ? null : <Circle key={`dim${i}`} r={(r1 + r2) / 2} fill="none" stroke="rgba(20,12,36,0.5)" strokeWidth={r2 - r1} />,
        )}
        {hint.map((c, q) => outline(c, '#ffffff', 5, `h${q}`))}
        {active && outline(active, '#ffd27a', 6, 'sel')}
        {drag?.over && !same(drag.over, drag.from) && drag.over[0] === drag.from[0] && outline(drag.over, '#ffffff', 6, 'over')}
        <G transform={`scale(${innerFor(L.k) / INNER})`}>
          <Circle r={INNER - 4} fill="#3a2c52" stroke="#f3b94a" strokeWidth={3} />
          <Circle r={INNER - 20} fill="#f3b94a" />
          <Path d="M0 -20L14 0L0 20L-14 0Z" fill="#c8452d" />
          <Path d="M0 -9L6.5 0L0 9L-6.5 0Z" fill="#f6ecd2" />
        </G>
        {celebrate && <Circle r={OUTER + 6} fill="none" stroke="#3ecf7a" strokeWidth={6} />}
        {/* the picked-up piece follows the finger */}
        {drag?.moved && (() => {
          const { x, y } = toBoard(drag.x, drag.y);
          return <Circle cx={x} cy={y - 30} r={20} fill={L.pal[cells[drag.from[0]][drag.from[1]]]} stroke="#ffffff" strokeWidth={3} />;
        })()}
      </Svg>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, opacity: flash }}>
        <Svg width={size} height={size} viewBox="-200 -200 400 400">
          {fixed.map((c) => <Path key={`fx${c[0]}-${c[1]}`} d={wedgeOf(c, 1)} fill="#ffffff" />)}
        </Svg>
      </Animated.View>
      {/* empty layer on top so touch coordinates are relative to the board */}
      <View
        style={{ position: 'absolute', left: 0, top: 0, width: size, height: size }}
        onStartShouldSetResponder={() => !disabled}
        onMoveShouldSetResponder={() => !disabled}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          const { locationX: x, locationY: y } = e.nativeEvent;
          const c = cellAt(x, y);
          setDrag(c ? { from: c, over: c, x, y, sx: x, sy: y, moved: false } : null);
        }}
        onResponderMove={(e) => {
          if (!drag) return;
          const { locationX: x, locationY: y } = e.nativeEvent;
          const moved = drag.moved || Math.hypot(x - drag.sx, y - drag.sy) > 12;
          setDrag({ ...drag, over: cellAt(x, y), x, y, moved });
        }}
        onResponderRelease={() => {
          const d = drag;
          setDrag(null);
          if (!d) return;
          if (d.moved && d.over && !same(d.over, d.from)) onDrop(d.from, d.over);
          else if (!d.moved) onTap(d.from);
        }}
        onResponderTerminate={() => setDrag(null)}
      />
    </View>
  );
}
