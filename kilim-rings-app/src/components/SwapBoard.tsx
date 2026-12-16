import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { GAP, INNER, innerFor, OUTER, ringRadii, wedge } from '../engine/geometry';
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
  celebrate: boolean;
  disabled: boolean;
  onTap: (c: Cell) => void;
}

/** Swap mode board: rings stay still; tap a wedge, then another wedge of the same ring. */
export function SwapBoard({ level: L, size, big, cells, sel, hint, celebrate, disabled, onTap }: Props) {
  const radii = useMemo(() => ringRadii(L.k), [L.k]);
  const step = 360 / L.n;

  const cellAt = (lx: number, ly: number): Cell | null => {
    const sc = 400 / size;
    const x = (lx - size / 2) * sc;
    const y = (ly - size / 2) * sc;
    const r = Math.hypot(x, y);
    if (r < innerFor(L.k) - 4 || r > OUTER + 10) return null;
    const ring = radii.findIndex(([r1, r2]) => r >= r1 - GAP / 2 && r <= r2 + GAP / 2 + 6);
    if (ring < 0) return null;
    const ang = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
    return [ring, Math.floor(ang / step) % L.n];
  };

  const outline = (c: Cell, color: string, w: number, k: string) => (
    <Path key={k} d={wedge(radii[c[0]][0], radii[c[0]][1], c[1] * step + 0.6, (c[1] + 1) * step - 0.6)} fill="none" stroke={color} strokeWidth={w} />
  );

  return (
    <View style={{ width: size, height: size }} testID="swap-board" accessibilityLabel="puzzle board">
      <Svg width={size} height={size} viewBox="-200 -200 400 400">
        {cells.map((seq, i) => (
          <RingPaths key={i} seq={seq} pal={L.pal} r1={radii[i][0]} r2={radii[i][1]} big={big} skin={L.skin} />
        ))}
        {/* a selected wedge dims the other rings: only its own ring can take the swap */}
        {sel && radii.map(([r1, r2], i) =>
          i === sel[0] ? null : <Circle key={`dim${i}`} r={(r1 + r2) / 2} fill="none" stroke="rgba(20,12,36,0.5)" strokeWidth={r2 - r1} />,
        )}
        {hint.map((c, q) => outline(c, '#ffffff', 5, `h${q}`))}
        {sel && outline(sel, '#ffd27a', 6, 'sel')}
        <G transform={`scale(${innerFor(L.k) / INNER})`}>
          <Circle r={INNER - 4} fill="#3a2c52" stroke="#f3b94a" strokeWidth={3} />
          <Circle r={INNER - 20} fill="#f3b94a" />
          <Path d="M0 -20L14 0L0 20L-14 0Z" fill="#c8452d" />
          <Path d="M0 -9L6.5 0L0 9L-6.5 0Z" fill="#f6ecd2" />
        </G>
        {celebrate && <Circle r={OUTER + 6} fill="none" stroke="#3ecf7a" strokeWidth={6} />}
      </Svg>
      {/* empty layer on top so touch coordinates are relative to the board */}
      <View
        style={{ position: 'absolute', left: 0, top: 0, width: size, height: size }}
        onStartShouldSetResponder={() => !disabled}
        onResponderRelease={(e) => {
          const c = cellAt(e.nativeEvent.locationX, e.nativeEvent.locationY);
          if (c) onTap(c);
        }}
      />
    </View>
  );
}
