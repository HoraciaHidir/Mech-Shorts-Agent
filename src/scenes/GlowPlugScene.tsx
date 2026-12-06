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

export const GlowPlugScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fComp = sceneStart(episode, 'compression_ignition', 3.8, fps);
  const fGlow = sceneStart(episode, 'glow_1000c', 9.2, fps);
  const fDecision = sceneStart(episode, 'decision', 15.8, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Glow plug tip heats rapidly from 5C -> 1000C during 3-second preheat
  const tipTempAt = (f: number) => {
    if (f < fComp) return 15;
    if (f < fGlow) return lerp(15, 220, ss(f, fComp, fGlow, 0, 1));
    if (f < fDecision) return lerp(220, 1000, ss(f, fGlow, fGlow + 36, 0, 1));
    return lerp(1000, 620, ss(f, fDecision, fDecision + 30, 0, 1));
  };

  // Piston reciprocating compression strokes (slower cold crank before glow, clean combustion after!)
  const pistonYAt = (f: number) => {
    const t = f / fps;
    const freq = f < fGlow ? 1.5 : 2.6;
    return Math.sin(t * Math.PI * 2 * freq) * 65;
  };

  const tipTemp = Math.round(loopTail.isInTail ? lerp(tipTempAt(sampleFrame), tipTempAt(0), loopTail.ease) : tipTempAt(sampleFrame));
  const rawPistonY = pistonYAt(sampleFrame);
  const pistonY = loopTail.isInTail ? lerp(rawPistonY, pistonYAt(0), loopTail.ease) : rawPistonY;

  const tipNorm = Math.min(1, Math.max(0, (tipTemp - 50) / 950));
  const tipColor = tipNorm > 0.7 ? '#F97316' : tipNorm > 0.3 ? '#F59E0B' : '#64748B';
  const isCleanStart = sampleFrame >= fDecision && !loopTail.isInTail;
  const coilLampOn = (sampleFrame < fDecision || Math.floor(sampleFrame / 18) % 2 === 0) && !loopTail.isInTail;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      <defs>
        <radialGradient id="glowTipAura" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FDE047" stopOpacity={0.9 * tipNorm} />
          <stop offset="50%" stopColor="#F97316" stopOpacity={0.45 * tipNorm} />
          <stop offset="100%" stopColor="#0D1117" stopOpacity={0} />
        </radialGradient>
      </defs>

      {/* Top Dashboard Indicator Lamp Badge (Sarı Yay Işığı) */}
      <g transform="translate(540, 455)">
        <rect x={-195} y={-40} width={390} height={80} rx={18} fill="#111827" stroke={isCleanStart ? '#34D399' : '#F59E0B'} strokeWidth={3} />
        {/* Coil Icon */}
        <path
          d="M -165 8 C -165 -14, -138 -14, -138 8 C -138 22, -120 22, -120 8 C -120 -14, -93 -14, -93 8"
          fill="none"
          stroke={isCleanStart ? '#34D399' : coilLampOn ? '#F59E0B' : '#475569'}
          strokeWidth={7}
          strokeLinecap="round"
        />
        <text x={45} y={8} textAnchor="middle" fill={isCleanStart ? '#34D399' : '#F59E0B'} fontFamily={MONO} fontSize={22} fontWeight={800}>
          {isCleanStart ? 'IŞIK SÖNDÜ • MARŞ' : 'ÖN ISITMA (3 SN)'}
        </text>
      </g>

      {/* Center Diesel Cylinder Cutaway + Glow Plug (y=745) */}
      <g transform="translate(540, 745)">
        {/* Outer Cylinder Liner */}
        <rect x={-160} y={-195} width={320} height={390} rx={20} fill="#0F172A" stroke="#64748B" strokeWidth={5} />

        {/* Glow Tip Heat Aura inside Combustion Chamber */}
        <circle cx={62} cy={-105} r={120} fill="url(#glowTipAura)" />

        {/* Diesel Injector (Top Left) */}
        <g transform="translate(-52, -205)">
          <rect x={-20} y={-35} width={40} height={95} rx={6} fill="#334155" stroke="#94A3B8" strokeWidth={3} />
          {/* Fuel spray cone when piston reaches TDC (pistonY < -35) */}
          {pistonY < -32 && (
            <path d="M 0 60 L -55 125 L 55 125 Z" fill={tipNorm > 0.6 ? '#38BDF8' : '#64748B'} opacity={0.55} />
          )}
          <text x={-124} y={14} textAnchor="end" fill="#94A3B8" fontFamily={MONO} fontSize={20} fontWeight={700}>
            ENJEKTÖR
          </text>
        </g>

        {/* Glow Plug Pencil Body (Top Right entering chamber!) */}
        <g transform="translate(62, -205)">
          <rect x={-16} y={-35} width={32} height={70} rx={5} fill="#475569" stroke="#CBD5E1" strokeWidth={2.5} />
          {/* Glowing Ceramic / Metal Heater Tip */}
          <rect x={-10} y={35} width={20} height={74} rx={10} fill={tipColor} stroke={tipNorm > 0.6 ? '#FEF08A' : '#94A3B8'} strokeWidth={2.5} />
          <text x={116} y={14} textAnchor="start" fill={tipColor} fontFamily={MONO} fontSize={21} fontWeight={800}>
            KIZDIRMA BUJİSİ
          </text>
        </g>

        {/* Moving Diesel Piston */}
        <g transform={`translate(0, ${85 + pistonY})`}>
          <rect x={-136} y={-55} width={272} height={110} rx={10} fill="#334155" stroke="#CBD5E1" strokeWidth={3.5} />
          <line x1={-136} y1={-32} x2={136} y2={-32} stroke="#94A3B8" strokeWidth={4} />
          <line x1={-136} y1={-14} x2={136} y2={-14} stroke="#94A3B8" strokeWidth={4} />
          <rect x={-22} y={55} width={44} height={70} rx={6} fill="#475569" />
        </g>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={tipNorm > 0.6 ? '#F97316' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          BUJİ UCU SICAKLIĞI
        </text>
        <text x={26} y={114} fill={tipNorm > 0.6 ? '#FB923C' : '#38BDF8'} fontFamily={MONO} fontSize={58} fontWeight={900}>
          {tipTemp}°C
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {tipNorm > 0.6 ? '● 3 SANİYEDE MAZOTU ATEŞLER' : '● SOĞUK SİLİNDİR ISIYI EMER'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          SOĞUK MARŞ KURALI
        </text>
        <text x={26} y={110} fill="#34D399" fontFamily={MONO} fontSize={34} fontWeight={900}>
          3 SN BEKLE → MARŞ
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● YANIP SÖNÜYORSA ARIZA SERVİS
        </text>
      </g>
    </svg>
  );
};
