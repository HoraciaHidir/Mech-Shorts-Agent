import React from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {getLoopTailState, lerp, nearestCongruentAngle} from '../utils/loopTail';

interface Props {
  episode: EpisodeData;
  overrideFrame?: number;
}

function sceneStart(episode: EpisodeData, id: string, fallbackSec: number, fps: number): number {
  const sc = episode.timeline?.scenes?.find((s) => s.id === id);
  return sc ? sc.start_frame : Math.round(fallbackSec * fps);
}

function ss(frame: number, start: number, end: number, from = 0, to = 1): number {
  if (end <= start) return frame >= start ? to : from;
  return interpolate(frame, [start, end], [from, to], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
}

const MONO = 'ui-monospace, monospace';

export const OilSludgeScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fSludge = sceneStart(episode, 'sludge_build', 3.5, fps);
  const fClog = sceneStart(episode, 'channel_300', 9.2, fps);
  const fDecision = sceneStart(episode, 'decision', 15.8, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  const clogPctAt = (f: number) => {
    if (f < fSludge) return 15;
    if (f < fClog) return lerp(15, 65, ss(f, fSludge, fClog, 0, 1));
    if (f < fDecision) return lerp(65, 96, ss(f, fClog, fClog + 30, 0, 1));
    return lerp(96, 0, ss(f, fDecision, fDecision + 30, 0, 1));
  };

  let rawTurboDeg = 0;
  for (let k = 0; k < sampleFrame; k++) {
    const c = clogPctAt(k);
    const speed = c > 75 ? 90 : 520;
    rawTurboDeg += speed / fps;
  }
  const turboDeg = loopTail.isInTail
    ? lerp(rawTurboDeg, nearestCongruentAngle(rawTurboDeg, 0, 60), loopTail.ease)
    : rawTurboDeg;

  const clogPct = Math.round(loopTail.isInTail ? lerp(clogPctAt(sampleFrame), clogPctAt(0), loopTail.ease) : clogPctAt(sampleFrame));
  const oilStarved = clogPct >= 75;
  const flowWidth = Math.max(4, Math.round(32 * (1 - clogPct / 100)));

  const blades = Array.from({length: 6}, (_, i) => {
    const a = ((turboDeg + i * 60) * Math.PI) / 180;
    return {x2: Math.cos(a) * 62, y2: Math.sin(a) * 62};
  });

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Top Label */}
      <text x={540} y={455} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={23} fontWeight={800}>
        300 MİKRON YAĞ BESLEME KANALI → TURBO MİLİ
      </text>

      {/* Left: Oil Sump + Thick Black Sludge */}
      <g transform="translate(205, 725)">
        <rect x={-115} y={-140} width={230} height={280} rx={20} fill="#111827" stroke="#64748B" strokeWidth={4} />
        {/* Clean Amber Oil vs Black Tar Sludge */}
        <rect
          x={-100}
          y={-20}
          width={200}
          height={145}
          rx={12}
          fill={clogPct > 45 ? '#292524' : '#F59E0B'}
          opacity={clogPct > 45 ? 0.95 : 0.72}
        />
        {/* Sludge blobs when overdue */}
        {clogPct > 45 &&
          [-60, -15, 30, 68].map((bx, i) => (
            <circle key={`sb-${i}`} cx={bx} cy={45 + (i % 2) * 35} r={17} fill="#0C0A09" stroke="#78350F" strokeWidth={2} />
          ))}
        <text x={0} y={-162} textAnchor="middle" fill="#F59E0B" fontFamily={MONO} fontSize={22} fontWeight={800}>
          KARTER YAĞI
        </text>
        <text x={0} y={-68} textAnchor="middle" fill={clogPct > 45 ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={18} fontWeight={800}>
          {clogPct > 45 ? 'KATRAN / ÇAMUR' : 'TEMİZ AKIŞKAN YAĞ'}
        </text>
      </g>

      {/* Center: Narrow 300-micron Gallery Pipe */}
      <g transform="translate(532, 725)">
        <rect x={-165} y={-34} width={330} height={68} rx={12} fill="#0F172A" stroke={oilStarved ? '#EF4444' : '#38BDF8'} strokeWidth={4} />
        {/* Sludge buildup narrowing pipe walls */}
        <rect x={-155} y={-28} width={310} height={(68 - flowWidth) * 0.45} rx={4} fill="#1C1917" />
        <rect x={-155} y={28 - (68 - flowWidth) * 0.45} width={310} height={(68 - flowWidth) * 0.45} rx={4} fill="#1C1917" />
        {/* Narrow fluid core left */}
        <rect x={-155} y={-flowWidth / 2} width={310} height={flowWidth} rx={2} fill={oilStarved ? '#EF4444' : '#F59E0B'} />
        <text x={0} y={-56} textAnchor="middle" fill={oilStarved ? '#F87171' : '#38BDF8'} fontFamily={MONO} fontSize={18} fontWeight={800}>
          300 MİKRON KANAL (%{clogPct} TIKALI)
        </text>
      </g>

      {/* Right: Turbo Bearing Running Dry */}
      <g transform="translate(845, 725)">
        <circle cx={0} cy={0} r={110} fill="#111827" stroke={oilStarved ? '#EF4444' : '#34D399'} strokeWidth={6} />
        <circle cx={0} cy={0} r={74} fill="#1E293B" stroke="#64748B" strokeWidth={3} />
        {blades.map((b, idx) => (
          <line key={`tb-${idx}`} x1={0} y1={0} x2={b.x2} y2={b.y2} stroke="#E2E8F0" strokeWidth={7} strokeLinecap="round" />
        ))}
        <circle cx={0} cy={0} r={22} fill={oilStarved ? '#EF4444' : '#38BDF8'} />
        <text x={0} y={-135} textAnchor="middle" fill={oilStarved ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={22} fontWeight={800}>
          TURBO MİL YATAĞI
        </text>
        <text x={0} y={145} textAnchor="middle" fill={oilStarved ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          {oilStarved ? 'YAĞSIZ SÜRTÜNME!' : 'TAM YAĞLAMA'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={oilStarved ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          KANAL TIKANIKLIĞI
        </text>
        <text x={26} y={114} fill={oilStarved ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={54} fontWeight={900}>
          %{clogPct} TIKALI
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {oilStarved ? '● LAMBA YANMADAN YATAK SARAR!' : '● KANAL TAM AÇIK'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          YAĞ & FİLTRE DEĞİŞİMİ
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={44} fontWeight={900}>
          HER 10.000 KM
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● SÜREYİ ASLA GECİKTİRME
        </text>
      </g>
    </svg>
  );
};
