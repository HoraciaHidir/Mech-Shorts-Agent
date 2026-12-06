import React from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {getLoopTailState, lerp} from '../utils/loopTail';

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

export const TireWearProfileScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fOver = sceneStart(episode, 'over_under', 3.5, fps);
  const fUnder = sceneStart(episode, 'shoulder_wear', 9.2, fps);
  const fDecision = sceneStart(episode, 'decision', 15.8, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Profile state [-1 = underinflated edges wear, 0 = flat ideal contact, +1 = overinflated center crown wear]
  const crownAt = (f: number) => {
    if (f < fOver) return 0.1;
    if (f < fUnder) return lerp(0.1, 1.0, ss(f, fOver, fOver + 24, 0, 1));
    if (f < fDecision) return lerp(1.0, -1.0, ss(f, fUnder, fUnder + 26, 0, 1));
    return lerp(-1.0, 0.0, ss(f, fDecision, fDecision + 26, 0, 1));
  };

  const crown = loopTail.isInTail ? lerp(crownAt(sampleFrame), crownAt(0), loopTail.ease) : crownAt(sampleFrame);
  const barVal = (2.3 + crown * 0.8).toFixed(1);
  const bulgeY = crown * 34; // positive = center pushes down into road, negative = center caves up, edges bite!
  const contactPct = Math.round(100 - Math.abs(crown) * 20);
  const isOver = crown > 0.35;
  const isUnder = crown < -0.35;
  const modeLabel = isOver ? 'FAZLA HAVA → ORTA ERİR' : isUnder ? 'AZ HAVA → KENAR ERİR' : 'İDEAL BASINÇ → DÜZ TEMAS';
  const modeColor = isOver ? '#F59E0B' : isUnder ? '#EF4444' : '#34D399';

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Top Mode Banner */}
      <text x={540} y={455} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={23} fontWeight={800}>
        LASTİK TABAN KESİTİ VE ASFALT TEMAS ALANI
      </text>

      {/* Center Tire Tread Cross-Section Profile (y=680..880) */}
      <g transform="translate(540, 745)">
        {/* Sidewalls & Steel Rim Top */}
        <path
          d={`M -250 -140 L 250 -140 L ${265 - crown * 18} 60 Q 0 ${110 + bulgeY} ${-265 + crown * 18} 60 Z`}
          fill="#1E293B"
          stroke="#64748B"
          strokeWidth={12}
          strokeLinejoin="round"
        />

        {/* Tread Blocks (5 across width: Left Outer, Left Inner, Center, Right Inner, Right Outer) */}
        {[-180, -90, 0, 90, 180].map((tx, i) => {
          const isEdge = i === 0 || i === 4;
          const isCenter = i === 2;
          const yOff = isCenter ? bulgeY : isEdge ? -bulgeY * 0.45 : bulgeY * 0.45;
          const hot = (isOver && isCenter) || (isUnder && isEdge);
          return (
            <rect
              key={`tb-${i}`}
              x={tx - 34}
              y={52 + yOff}
              width={68}
              height={40}
              rx={7}
              fill={hot ? '#EF4444' : '#34D399'}
              stroke="#0F172A"
              strokeWidth={3}
            />
          );
        })}

        {/* Flat Asphalt Surface */}
        <rect x={-380} y={96} width={760} height={24} rx={6} fill="#334155" />

        {/* Footprint Width Bar below Road */}
        <rect x={-230 * (contactPct / 100)} y={136} width={460 * (contactPct / 100)} height={12} rx={6} fill={modeColor} />
        <text x={0} y={182} textAnchor="middle" fill={modeColor} fontFamily={MONO} fontSize={24} fontWeight={900}>
          {modeLabel}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={isOver || isUnder ? modeColor : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          HAVA BASINCI & TEMAS
        </text>
        <text x={26} y={114} fill={modeColor} fontFamily={MONO} fontSize={46} fontWeight={900}>
          {barVal} BAR • %{contactPct}
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {isOver ? '● YANLIŞ: SADECE ORTASI ERİR' : isUnder ? '● YANLIŞ: İKİ KENARI ERİR' : '● DENGELİ %100 YOLA BASAR'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          DOĞRU BASINÇ REFERANSI
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={40} fontWeight={900}>
          KAPI İÇİ ETİKETİ
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● TEK YAN ERİYORSA ROT AYARI
        </text>
      </g>
    </svg>
  );
};
