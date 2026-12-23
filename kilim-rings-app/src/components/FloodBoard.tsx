import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { lum, OUTER, SHAPES } from '../engine/geometry';
import type { Level } from '../engine/levels';
import { floodRegion } from '../engine/flood';
import { floodGeo } from '../engine/floodShapes';

interface Props {
  level: Level;
  size: number;
  big: boolean;
  cells: number[];
  hub: number;
  /** cells the last pick swallowed: they flash once */
  fresh: number[];
  celebrate: boolean;
  disabled: boolean;
  /** tapping a cell picks its colour */
  onPick: (c: number) => void;
}

/** Flood mode board (rings, square or hexagons): nothing moves; the hub's paint spreads over the cells. */
export function FloodBoard({ level: L, size, big, cells, hub, fresh, celebrate, disabled, onPick }: Props) {
  const geo = useMemo(() => floodGeo(L.floodShape!), [L.floodShape]);
  const region = floodRegion(geo, cells, hub);

  const flash = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!fresh.length) return;
    flash.setValue(0.8);
    Animated.timing(flash, { toValue: 0, duration: 700, useNativeDriver: true }).start();
  }, [fresh, flash]);

  // a tap picks the cell whose centre is nearest (cells are convex and evenly spread)
  const cellAt = (lx: number, ly: number): number => {
    const sc = 400 / size;
    const x = (lx - size / 2) * sc, y = (ly - size / 2) * sc;
    if (Math.hypot(x, y) < geo.hubR) return -1;
    let best = -1, bd = Infinity;
    geo.centers.forEach(([cx, cy], i) => {
      const d = (cx - x) ** 2 + (cy - y) ** 2;
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return bd < (geo.motif * 5) ** 2 ? best : -1;
  };
  const ms = geo.motif * (big ? 1.3 : 1);
  const hr = geo.hubR;

  return (
    <View style={{ width: size, height: size }} testID="flood-board" accessibilityLabel="puzzle board">
      <Svg width={size} height={size} viewBox="-200 -200 400 400">
        {geo.paths.map((d, i) => {
          const col = L.pal[cells[i]];
          const [x, y] = geo.centers[i];
          return (
            <G key={i}>
              <Path d={d} fill={col} stroke="#241a3d" strokeWidth={2} />
              <G transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${geo.angle[i].toFixed(1)})`}>
                <Path d={SHAPES[cells[i] % SHAPES.length](ms)} fill={lum(col) > 0.55 ? '#2a1f3d' : '#fff6df'} />
              </G>
            </G>
          );
        })}
        {/* the paint you own: a white rim around every flooded cell */}
        {!celebrate && region.map((on, i) => (on ? <Path key={`rg${i}`} d={geo.paths[i]} fill="none" stroke="#ffffff" strokeWidth={2.5} /> : null))}
        {/* the paint pot */}
        <Circle r={hr} fill={L.pal[hub]} stroke="#f3b94a" strokeWidth={4} />
        <Path d={`M0 ${-hr * 0.55}C${hr * 0.4} ${-hr * 0.1} ${hr * 0.42} ${hr * 0.45} 0 ${hr * 0.5}C${-hr * 0.42} ${hr * 0.45} ${-hr * 0.4} ${-hr * 0.1} 0 ${-hr * 0.55}Z`} fill="rgba(255,255,255,0.75)" />
        {celebrate && L.floodShape?.kind === 'ring' && <Circle r={OUTER + 6} fill="none" stroke="#3ecf7a" strokeWidth={6} />}
      </Svg>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, opacity: flash }}>
        <Svg width={size} height={size} viewBox="-200 -200 400 400">
          {fresh.map((i) => <Path key={`fr${i}`} d={geo.paths[i]} fill="#ffffff" />)}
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
