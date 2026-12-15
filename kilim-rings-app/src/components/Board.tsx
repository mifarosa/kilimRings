import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, PanResponder, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { GAP, INNER, innerFor, OUTER, pt, ringRadii, wedge } from '../engine/geometry';
import { conflicts, isNumMode, openPositions, spokeOk, spokeVals, uniformRays, type Level, type RingDyn } from '../engine/levels';
import { RingPaths } from './RingPaths';

export interface BoardHandle {
  /** Animate rings to the given offsets (undo / restart). */
  animateTo: (offs: number[], done?: () => void) => void;
  /** Jump rings to the given offsets without animation. */
  snapTo: (offs: number[]) => void;
}

interface Props {
  level: Level;
  size: number;
  big: boolean;
  /** Current logical offsets (used to draw the "correct ring" outline). */
  offs: number[];
  assist: boolean;
  /** Rule state per ring: used / locked / pinned rings cannot be dragged. */
  dyn?: RingDyn[];
  hintRing: number;
  celebrate: boolean;
  disabled: boolean;
  onTick: () => void;
  onLockedTap: (ring: number) => void;
  /** Called after a drag settles; steps is the signed number of segments (0 = no move). */
  onMove: (ring: number, steps: number) => void;
  handleRef: React.MutableRefObject<BoardHandle | null>;
}

/** Number modes need room outside the rings for the per-spoke badges, so their view box is wider. */
const vbHalf = (L: Level) => (isNumMode(L.mode) ? 232 : 200);
const NUM_TONES = ['#245a5f', '#6b4a26', '#2f3f73', '#5a2d44', '#3f5a2f', '#4a2f5a'];
const BADGE_R = OUTER + 30;
const DUR = 130;

export function Board({ level: L, size, big, offs, assist, dyn, hintRing, celebrate, disabled, onTick, onLockedTap, onMove, handleRef }: Props) {
  const radii = useMemo(() => ringRadii(L.k), [L.k]);
  const stepDeg = 360 / L.n;
  const H = vbHalf(L);
  const VB = `${-H} ${-H} ${2 * H} ${2 * H}`;
  const rot = useRef<Animated.Value[]>([]);
  const rotNum = useRef<number[]>([]);
  if (rot.current.length !== L.k || (rot.current as any).__lvl !== L.idx) {
    rot.current = L.start.map((o) => new Animated.Value(o * stepDeg));
    (rot.current as any).__lvl = L.idx;
    rotNum.current = L.start.map((o) => o * stepDeg);
  }

  // latest props for the (created-once) responder callbacks
  const live = useRef({ L, size, disabled, onTick, onLockedTap, onMove, radii, dyn });
  live.current = { L, size, disabled, onTick, onLockedTap, onMove, radii, dyn };
  const anim = useRef(false);
  const drag = useRef<null | {
    ring: number; last: number; total: number; base: number; lastStep: number;
    parts: { j: number; r: number; base: number }[]; ox: number; oy: number;
  }>(null);

  const setRot = (i: number, deg: number) => {
    rotNum.current[i] = deg;
    rot.current[i].setValue(deg);
  };

  const run = (targets: [number, number][], done?: () => void) => {
    anim.current = true;
    Animated.parallel(
      targets.map(([i, to]) =>
        Animated.timing(rot.current[i], { toValue: to, duration: DUR, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      ),
    ).start(() => {
      targets.forEach(([i, to]) => (rotNum.current[i] = to));
      anim.current = false;
      done?.();
    });
  };

  useEffect(() => {
    handleRef.current = {
      animateTo: (o, done) => {
        // take the shortest way round for each ring
        const targets: [number, number][] = o.map((v, i) => {
          const cur = rotNum.current[i];
          const want = v * (360 / live.current.L.n);
          let d = (((want - cur) % 360) + 540) % 360 - 180;
          if (Math.abs(d) < 1e-6) d = 0;
          return [i, cur + d];
        });
        run(targets, () => {
          o.forEach((v, i) => setRot(i, v * (360 / live.current.L.n)));
          done?.();
        });
      },
      snapTo: (o) => o.forEach((v, i) => setRot(i, v * (360 / live.current.L.n))),
    };
    return () => {
      handleRef.current = null;
    };
  });

  const toBoard = (px: number, py: number, ox: number, oy: number) => {
    const sc = (2 * vbHalf(live.current.L)) / live.current.size;
    return { x: (px - ox - live.current.size / 2) * sc, y: (py - oy - live.current.size / 2) * sc };
  };
  const ringAt = (x: number, y: number) => {
    const r = Math.hypot(x, y);
    const rad = live.current.radii;
    if (r < innerFor(live.current.L.k) - 4 || r > OUTER + 14) return -1;
    for (let i = 0; i < rad.length; i++) {
      if (r >= rad[i][0] - GAP / 2 && r <= rad[i][1] + GAP / 2 + (i === 0 ? 14 : 0)) return i;
    }
    return -1;
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (e) => {
          const c = live.current;
          if (c.disabled || anim.current) return false;
          const ne = e.nativeEvent;
          // location of the touch inside the board gives us the board's page origin for later moves
          const ox = ne.pageX - ne.locationX;
          const oy = ne.pageY - ne.locationY;
          const p = toBoard(ne.pageX, ne.pageY, ox, oy);
          const i = ringAt(p.x, p.y);
          if (i < 0) return false;
          if (c.L.locked[i] || (c.dyn && c.dyn[i] && c.dyn[i] !== 'free')) {
            c.onLockedTap(i);
            return false;
          }
          // a ring can sit in several (chained) bridge groups: every partner follows the drag
          const partners: { j: number; r: number; base: number }[] = [];
          for (const g of c.L.groups) {
            const me = g.find(([ring]) => ring === i);
            if (!me) continue;
            for (const [j, sj] of g) if (j !== i) partners.push({ j, r: sj * me[1], base: rotNum.current[j] });
          }
          drag.current = {
            ring: i,
            last: (Math.atan2(p.y, p.x) * 180) / Math.PI,
            total: 0,
            base: rotNum.current[i],
            lastStep: Math.floor(rotNum.current[i] / (360 / c.L.n)),
            parts: partners,
            ox,
            oy,
          };
          return true;
        },
        onPanResponderMove: (e) => {
          const d = drag.current;
          if (!d) return;
          const ne = e.nativeEvent;
          const p = toBoard(ne.pageX, ne.pageY, d.ox, d.oy);
          const ang = (Math.atan2(p.y, p.x) * 180) / Math.PI;
          let diff = ang - d.last;
          while (diff > 180) diff -= 360;
          while (diff < -180) diff += 360;
          d.total += diff;
          d.last = ang;
          setRot(d.ring, d.base + d.total);
          d.parts.forEach((q) => setRot(q.j, q.base + q.r * d.total));
          const st = Math.floor((d.base + d.total) / (360 / live.current.L.n));
          if (st !== d.lastStep) {
            d.lastStep = st;
            live.current.onTick();
          }
        },
        onPanResponderRelease: () => finish(),
        onPanResponderTerminate: () => finish(),
        onPanResponderTerminationRequest: () => false,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  function finish() {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const sd = 360 / live.current.L.n;
    const steps = Math.round(d.total / sd);
    const targets: [number, number][] = [[d.ring, d.base + steps * sd]];
    d.parts.forEach((q) => targets.push([q.j, q.base + q.r * steps * sd]));
    run(targets, () => {
      live.current.onMove(d.ring, steps);
    });
  }

  // path mode: the ball rolls out through the corridor once it is open
  const ball = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (L.mode === 'path' && celebrate) {
      Animated.timing(ball, { toValue: 1, duration: 750, easing: Easing.in(Easing.quad), useNativeDriver: true }).start();
    } else {
      ball.setValue(0);
    }
  }, [celebrate, L.mode, ball]);

  // pulsing glow for hint ring / celebration
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (hintRing < 0 && !celebrate) {
      pulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.3, duration: 350, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 350, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [hintRing, celebrate, pulse]);

  const hub = (
    <G transform={`scale(${innerFor(L.k) / INNER})`}>
      <Circle r={INNER - 4} fill="#3a2c52" stroke="#f3b94a" strokeWidth={3} />
      <Circle r={INNER - 20} fill="#f3b94a" />
      <Path d="M0 -20L14 0L0 20L-14 0Z" fill="#c8452d" />
      <Path d="M0 -9L6.5 0L0 9L-6.5 0Z" fill="#f6ecd2" />
    </G>
  );

  return (
    <View
      {...responder.panHandlers}
      style={{ width: size, height: size }}
      accessibilityLabel="puzzle board"
      testID="board"
    >
      {L.seqs.map((seq, i) => (
        <Animated.View
          key={`${L.idx}-${i}`}
          pointerEvents="none"
          style={{
            position: 'absolute', left: 0, top: 0, width: size, height: size,
            transform: [{ rotate: rot.current[i].interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] }) }],
          }}
        >
          <Svg width={size} height={size} viewBox={VB}>
            <RingPaths
              seq={seq} pal={L.pal} r1={radii[i][0]} r2={radii[i][1]} big={big} skin={L.skin}
              tone={isNumMode(L.mode) && L.mode !== 'sudoku' && L.mode !== 'parity' ? NUM_TONES[i % NUM_TONES.length] : undefined}
            />
          </Svg>
        </Animated.View>
      ))}
      {/* static overlay: locks, bridges, hub, top marker */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
        <Svg width={size} height={size} viewBox={VB}>
          {L.locked.map((lk, i) =>
            lk ? (
              <G key={`lk${i}`} transform={`translate(0 ${-(radii[i][0] + radii[i][1]) / 2})`}>
                <Rect x={-9} y={-3} width={18} height={14} rx={3} fill="#2a1f3d" stroke="#f3b94a" strokeWidth={2} />
                <Path d="M-5 -3v-4a5 5 0 0 1 10 0v4" fill="none" stroke="#f3b94a" strokeWidth={2.4} />
              </G>
            ) : null,
          )}
          {dyn?.map((st, i) =>
            st === 'free' ? null : (
              <G key={`dy${i}`}>
                <Circle r={(radii[i][0] + radii[i][1]) / 2} fill="none" stroke="rgba(20,12,36,0.55)" strokeWidth={radii[i][1] - radii[i][0]} />
                {st === 'locked' ? (
                  <G transform={`translate(0 ${-(radii[i][0] + radii[i][1]) / 2})`}>
                    <Rect x={-9} y={-3} width={18} height={14} rx={3} fill="#2a1f3d" stroke="#f3b94a" strokeWidth={2} />
                    <Path d="M-5 -3v-4a5 5 0 0 1 10 0v4" fill="none" stroke="#f3b94a" strokeWidth={2.4} />
                  </G>
                ) : null}
              </G>
            ),
          )}
          {L.groups.map((g, gi) => {
            // one dotted bridge per group, each group on its own spoke so they never overlap
            const ys = g.map(([ring]) => (radii[ring][0] + radii[ring][1]) / 2).sort((x, y) => x - y);
            return (
              <G key={`bl${gi}`} transform={`rotate(${gi * 40})`}>
                <Line x1={ys[ys.length - 1]} y1={0} x2={ys[0]} y2={0} stroke="#f3b94a" strokeWidth={5} strokeLinecap="round" strokeDasharray="1 9" />
                {ys.map((y, q) => (
                  <Circle key={q} cx={y} cy={0} r={4.5} fill="#f3b94a" />
                ))}
              </G>
            );
          })}
          {L.mode === 'mirror' && (
            <Line x1={0} y1={-OUTER - 8} x2={0} y2={OUTER + 8} stroke="#f3b94a" strokeWidth={2} strokeDasharray="7 6" opacity={0.85} />
          )}
          {L.mode === 'neighbor' &&
            conflicts(L, offs).map(([i, p]) => {
              const [x, y] = pt((radii[i][0] + radii[i + 1][1]) / 2, (p + 0.5) * stepDeg);
              return <Circle key={`cf${i}-${p}`} cx={x} cy={y} r={5.5} fill="#e5484d" stroke="#fff" strokeWidth={1.5} />;
            })}
          {L.mode === 'ray' &&
            uniformRays(L, offs).map((p) => {
              const a = pt(innerFor(L.k), (p + 0.5) * stepDeg);
              const b = pt(OUTER + 2, (p + 0.5) * stepDeg);
              return <Line key={`ry${p}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#f3b94a" strokeWidth={3} strokeLinecap="round" opacity={0.9} />;
            })}
          {L.mode === 'sound' && (() => {
            const a = pt(innerFor(L.k), stepDeg / 2);
            const b = pt(OUTER + 6, stepDeg / 2);
            return <Line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#f3b94a" strokeWidth={3} strokeLinecap="round" />;
          })()}
          {L.covers?.map(([r, p]) => {
            const m = pt((radii[r][0] + radii[r][1]) / 2, (p + 0.5) * stepDeg);
            return (
              <G key={`cv${r}-${p}`}>
                <Path d={wedge(radii[r][0] - 1, radii[r][1] + 1, p * stepDeg, (p + 1) * stepDeg)} fill="#0c0910" stroke="#3a2c52" strokeWidth={1.5} />
                <SvgText x={m[0]} y={m[1] + 6} fontSize={17} fill="#6b5a85" textAnchor="middle" fontWeight="bold">?</SvgText>
              </G>
            );
          })}
          {isNumMode(L.mode) && (() => {
            const ok = spokeOk(L, offs);
            return ok.map((good, p) => {
              const [x, y] = pt(BADGE_R, (p + 0.5) * stepDeg);
              const sum = spokeVals(L, offs, p).reduce((a, b) => a + b, 0);
              let label: string;
              let fill = good ? '#2e8b57' : '#a8323e';
              if (L.mode === 'sudoku' || L.mode === 'parity') label = good ? '✓' : '✗';
              else if (L.mode === 'safe') {
                // show the lock's number; colour says over (red) or under (grey)
                label = String(L.targets![p]);
                if (!good && sum < L.targets![p]) fill = '#4a3d63';
              } else label = String(sum);
              return (
                <G key={`bd${p}`}>
                  <Circle cx={x} cy={y} r={19} fill={fill} stroke="#140f19" strokeWidth={2} />
                  <SvgText x={x} y={y + 7} fontSize={label.length > 1 ? 18 : 20} fontWeight="bold" fill="#ffffff" textAnchor="middle">{label}</SvgText>
                </G>
              );
            });
          })()}
          {L.mode === 'path' && <Circle r={OUTER + 8} fill="none" stroke="#f3b94a" strokeWidth={2} strokeDasharray="2 8" opacity={0.8} />}
          {hub}
          {isNumMode(L.mode) && (
            <G>
              <Circle r={innerFor(L.k) - 4} fill="#2a2033" stroke="#f3b94a" strokeWidth={3} />
              <SvgText x={0} y={12} fontSize={34} fontWeight="bold" fill="#f3b94a" textAnchor="middle">
                {L.mode === 'sum' || L.mode === 'window' ? String(L.targets![0]) : L.mode === 'balance' ? '⚖' : L.mode === 'safe' ? '🔒' : L.mode === 'sudoku' ? '1-4' : '±'}
              </SvgText>
            </G>
          )}
          {L.mode === 'path' && !celebrate && (
            <G>
              <Circle r={innerFor(L.k) * 0.55} fill="#f4f4fa" stroke="#8a8aa8" strokeWidth={2} />
              <Circle cx={-innerFor(L.k) * 0.18} cy={-innerFor(L.k) * 0.18} r={innerFor(L.k) * 0.14} fill="#ffffff" />
            </G>
          )}
          <Path d={`M-10 ${-H + 1}L10 ${-H + 1}L0 ${-H + 16}Z`} fill="#f3b94a" transform={`rotate(${L.mode === 'sound' ? stepDeg / 2 : 0})`} />
        </Svg>
      </View>
      {/* "this ring is in place" outlines */}
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, opacity: celebrate ? pulse : 1 }}>
        <Svg width={size} height={size} viewBox={VB}>
          {L.seqs.map((_, i) => {
            const ok = L.sym[i].indexOf(((offs[i] % L.n) + L.n) % L.n) >= 0;
            return (celebrate || (assist && ok && !L.locked[i])) ? (
              <Circle key={`ok${i}`} r={radii[i][1] + 1.5} fill="none" stroke="#f3b94a" strokeWidth={3} />
            ) : null;
          })}
        </Svg>
      </Animated.View>
      {L.mode === 'path' && (() => {
        const sc = size / 400;
        const br = innerFor(L.k) * 0.55 * sc;
        const open = openPositions(L, offs)[0] ?? 0;
        const ang = ((open + 0.5) * stepDeg * Math.PI) / 180;
        const dist = (OUTER + 20) * sc;
        return (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute', left: size / 2 - br, top: size / 2 - br, width: 2 * br, height: 2 * br, borderRadius: br,
              backgroundColor: '#f4f4fa', borderWidth: 2, borderColor: '#8a8aa8', opacity: celebrate ? 1 : 0,
              transform: [
                { translateX: ball.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(ang) * dist] }) },
                { translateY: ball.interpolate({ inputRange: [0, 1], outputRange: [0, -Math.cos(ang) * dist] }) },
              ],
            }}
          />
        );
      })()}
      {/* hint ring */}
      {hintRing >= 0 && (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, opacity: pulse }}>
          <Svg width={size} height={size} viewBox={VB}>
            <Circle r={radii[hintRing][1] + 1.5} fill="none" stroke="#ffffff" strokeWidth={5} />
          </Svg>
        </Animated.View>
      )}
    </View>
  );
}
