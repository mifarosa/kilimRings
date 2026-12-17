import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { GAP, innerFor, OUTER, ringRadii, wedge } from '../engine/geometry';
import type { Level } from '../engine/levels';
import { floodRegion } from '../engine/flood';
import { RingPaths } from './RingPaths';

interface Props {
  level: Level;
  size: number;
  big: boolean;
  cells: number[];
  hub: number;
  /** wedges the last pick swallowed: they flash once */
  fresh: number[];
  celebrate: boolean;
  disabled: boolean;
  /** tapping a wedge picks its colour */
  onPick: (c: number) => void;
}

/** Flood mode board: nothing turns; the hub's paint spreads over the wedges. */
export function FloodBoard({ level: L, size, big, cells, hub, fresh, celebrate, disabled, onPick }: Props) {
  const radii = useMemo(() => ringRadii(L.k), [L.k]);
  const step = 360 / L.n;
  const board = { k: L.k, n: L.n, colors: L.pal.length, cells, hub };
  const region = floodRegion(board, cells, hub);

  const flash = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!fresh.length) return;
    flash.setValue(0.8);
    Animated.timing(flash, { toValue: 0, duration: 700, useNativeDriver: true }).start();
  }, [fresh, flash]);

  const wedgeOf = (i: number, pad = 0) => {
    const r = Math.floor(i / L.n), j = i % L.n;
    return wedge(radii[r][0] - pad, radii[r][1] + pad, j * step + 0.6, (j + 1) * step - 0.6);
  };
  const cellAt = (lx: number, ly: number): number => {
    const sc = 400 / size;
    const x = (lx - size / 2) * sc, y = (ly - size / 2) * sc;
    const r = Math.hypot(x, y);
    const ring = radii.findIndex(([r1, r2]) => r >= r1 - GAP / 2 && r <= r2 + GAP / 2);
    if (ring < 0) return -1;
    const ang = ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360;
    return ring * L.n + (Math.floor(ang / step) % L.n);
  };
  const seqs = Array.from({ length: L.k }, (_, r) => cells.slice(r * L.n, (r + 1) * L.n));
  const hubR = innerFor(L.k) - 6;

  return (
    <View style={{ width: size, height: size }} testID="flood-board" accessibilityLabel="puzzle board">
      <Svg width={size} height={size} viewBox="-200 -200 400 400">
        {seqs.map((seq, i) => (
          <RingPaths key={i} seq={seq} pal={L.pal} r1={radii[i][0]} r2={radii[i][1]} big={big} />
        ))}
        {/* the paint you own: a white rim around every flooded wedge */}
        {!celebrate && region.map((on, i) => (on ? <Path key={`rg${i}`} d={wedgeOf(i)} fill="none" stroke="#ffffff" strokeWidth={2.5} /> : null))}
        {/* the paint pot */}
        <Circle r={hubR} fill={L.pal[hub]} stroke="#f3b94a" strokeWidth={4} />
        <Path d={`M0 ${-hubR * 0.55}C${hubR * 0.4} ${-hubR * 0.1} ${hubR * 0.42} ${hubR * 0.45} 0 ${hubR * 0.5}C${-hubR * 0.42} ${hubR * 0.45} ${-hubR * 0.4} ${-hubR * 0.1} 0 ${-hubR * 0.55}Z`} fill="rgba(255,255,255,0.75)" />
        {celebrate && <Circle r={OUTER + 6} fill="none" stroke="#3ecf7a" strokeWidth={6} />}
      </Svg>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, opacity: flash }}>
        <Svg width={size} height={size} viewBox="-200 -200 400 400">
          {fresh.map((i) => <Path key={`fr${i}`} d={wedgeOf(i, 1)} fill="#ffffff" />)}
        </Svg>
      </Animated.View>
      <View
        style={{ position: 'absolute', left: 0, top: 0, width: size, height: size }}
        onStartShouldSetResponder={() => !disabled}
        onResponderRelease={(e) => {
          const i = cellAt(e.nativeEvent.locationX, e.nativeEvent.locationY);
          if (i >= 0) onPick(cells[i]);
        }}
      />
    </View>
  );
}
