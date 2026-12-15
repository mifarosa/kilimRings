import React from 'react';
import { G, Path, Text as SvgText } from 'react-native-svg';
import { lum, pt, SHAPES, wedge } from '../engine/geometry';
import type { Skin } from '../engine/levels';

interface Props {
  seq: number[];
  pal: string[];
  r1: number;
  r2: number;
  big?: boolean;
  skin?: Skin;
  /** number skin: one tint for the whole ring (otherwise every digit has its own colour) */
  tone?: string;
}

const ZEBRA_LIGHT = '#f4f1e6';

/** Zebra stripes per colour index: angular x radial cells, odd cells are dark. Each index looks different. */
const ZEBRA_CELLS: [number, number][] = [[2, 1], [4, 1], [1, 2], [1, 4], [2, 2], [3, 3]];

/** Dot layouts per colour index: [radial, lateral] offsets in units; the first one is a single big dot. */
const DOT_LAYOUTS: [number, number][][] = [
  [[0, 0]],
  [[-1, 0], [1, 0]],
  [[-1, -1], [-1, 1], [1, 0]],
  [[-1, -1], [-1, 1], [1, -1], [1, 1]],
  [[-1, -1], [-1, 1], [1, -1], [1, 1], [0, 0]],
  [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]],
];

function zebraWedge(j: number, idx: number, r1: number, r2: number, a0: number, a1: number, dark: string, edge: string) {
  const [na, nr] = ZEBRA_CELLS[idx % ZEBRA_CELLS.length];
  const out: React.ReactNode[] = [
    <Path key={`z${j}`} d={wedge(r1, r2, a0, a1)} fill={ZEBRA_LIGHT} />,
  ];
  for (let qa = 0; qa < na; qa++) {
    for (let qr = 0; qr < nr; qr++) {
      if ((qa + qr) % 2 === 0) continue;
      const b0 = a0 + ((a1 - a0) * qa) / na;
      const b1 = a0 + ((a1 - a0) * (qa + 1)) / na;
      const s0 = r1 + ((r2 - r1) * qr) / nr;
      const s1 = r1 + ((r2 - r1) * (qr + 1)) / nr;
      out.push(<Path key={`s${j}-${qa}-${qr}`} d={wedge(s0, s1, b0, b1)} fill={dark} />);
    }
  }
  out.push(<Path key={`e${j}`} d={wedge(r1, r2, a0, a1)} fill="none" stroke={edge} strokeWidth={2} />);
  return out;
}

function dotsWedge(j: number, idx: number, r1: number, r2: number, a0: number, a1: number, col: string, ink: string, edge: string) {
  const th = r2 - r1;
  const mid = (r1 + r2) / 2;
  const am = (a0 + a1) / 2;
  const u = Math.min(th, (mid * ((a1 - a0) * Math.PI)) / 180);
  const layout = DOT_LAYOUTS[idx % DOT_LAYOUTS.length];
  const rad = layout.length === 1 ? u * 0.3 : u * 0.14;
  const out: React.ReactNode[] = [
    <Path key={`w${j}`} d={wedge(r1, r2, a0, a1)} fill={col} stroke={edge} strokeWidth={2} />,
  ];
  layout.forEach(([dr, dl], q) => {
    const rr = mid + dr * u * 0.3;
    const ang = am + ((dl * u * 0.32) / rr) * (180 / Math.PI);
    const p = pt(rr, ang);
    out.push(<Path key={`d${j}-${q}`} d={`M${(p[0] - rad).toFixed(2)} ${p[1].toFixed(2)}a${rad.toFixed(2)} ${rad.toFixed(2)} 0 1 0 ${(2 * rad).toFixed(2)} 0a${rad.toFixed(2)} ${rad.toFixed(2)} 0 1 0 ${(-2 * rad).toFixed(2)} 0Z`} fill={ink} />);
  });
  return out;
}

/** Wedges + motifs of one ring, drawn unrotated in board coordinates. */
export const RingPaths = React.memo(function RingPaths({ seq, pal, r1, r2, big, skin, tone }: Props) {
  const n = seq.length;
  const step = 360 / n;
  const mid = (r1 + r2) / 2;
  const out: React.ReactNode[] = [];
  for (let j = 0; j < n; j++) {
    const a0 = j * step + 0.6;
    const a1 = (j + 1) * step - 0.6;
    const col = pal[seq[j]];
    if (skin === 'path') {
      // value 0 = gap (a hole to roll through), anything else is a wall
      out.push(
        seq[j] === 0
          ? <Path key={`g${j}`} d={wedge(r1, r2, a0, a1)} fill="#0b0716" stroke="#3a2c52" strokeWidth={1.5} strokeDasharray="3 3" />
          : <Path key={`w${j}`} d={wedge(r1, r2, a0, a1)} fill={col} stroke="#241a3d" strokeWidth={2} />,
      );
      continue;
    }
    if (skin === 'num') {
      // digit stands upright at the top and turns with its ring
      const am = (a0 + a1) / 2;
      const m = pt(mid, am);
      const fs = Math.min(26, (r2 - r1) * (big ? 0.8 : 0.68));
      out.push(
        <Path key={`w${j}`} d={wedge(r1, r2, a0, a1)} fill={tone ?? col} stroke="#241a3d" strokeWidth={2} />,
        <SvgText
          key={`t${j}`}
          x={0}
          y={fs * 0.36}
          fontSize={fs}
          fontWeight="bold"
          fill="#fff8ea"
          textAnchor="middle"
          transform={`translate(${m[0].toFixed(2)} ${m[1].toFixed(2)}) rotate(${am.toFixed(1)})`}
        >
          {String(seq[j])}
        </SvgText>,
      );
      continue;
    }
    if (skin === 'zebra') {
      out.push(...zebraWedge(j, seq[j], r1, r2, a0, a1, col, '#241a3d'));
      continue;
    }
    const ink = lum(col) > 0.55 ? '#2a1f3d' : '#fff6df';
    if (skin === 'dots') {
      out.push(...dotsWedge(j, seq[j], r1, r2, a0, a1, col, '#fff6df', '#241a3d'));
      continue;
    }
    const am = a0 + (a1 - a0) / 2;
    const m = pt(mid, am);
    const sz = (r2 - r1) * (big ? 0.34 : 0.26);
    out.push(
      <Path key={`w${j}`} d={wedge(r1, r2, a0, a1)} fill={col} stroke="#241a3d" strokeWidth={2} />,
      <G key={`m${j}`} transform={`translate(${m[0].toFixed(2)} ${m[1].toFixed(2)}) rotate(${am.toFixed(1)})`}>
        <Path d={SHAPES[seq[j] % SHAPES.length](sz)} fill={ink} />
      </G>,
    );
  }
  return <G>{out}</G>;
});
