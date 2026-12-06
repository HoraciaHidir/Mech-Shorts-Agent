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

export const BrakeFluidBoilScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fWater = sceneStart(episode, 'water_absorption', 3.8, fps);
  const fBoil = sceneStart(episode, 'vapor_lock', 9.8, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Fluid temperature rising past 140C in vapor_lock, cooling down with fresh DOT4 fluid in decision
  const tempAt = (f: number) => {
    if (f < fWater) return lerp(90, 125, ss(f, 0, fWater, 0, 1));
    if (f < fBoil) return lerp(125, 142, ss(f, fWater, fBoil, 0, 1));
    if (f < fDecision) return lerp(142, 168, ss(f, fBoil, fBoil + 40, 0, 1));
    return lerp(168, 85, ss(f, fDecision, fDecision + 35, 0, 1));
  };

  const boilRatioAt = (f: number) => {
    if (f < fBoil) return 0;
    if (f < fDecision) return ss(f, fBoil, fBoil + 24, 0, 1);
    return ss(f, fDecision, fDecision + 26, 1, 0);
  };

  const tempC = Math.round(loopTail.isInTail ? lerp(tempAt(sampleFrame), tempAt(0), loopTail.ease) : tempAt(sampleFrame));
  const boilRatio = loopTail.isInTail ? lerp(boilRatioAt(sampleFrame), boilRatioAt(0), loopTail.ease) : boilRatioAt(sampleFrame);
  const isFresh = sampleFrame >= fDecision && !loopTail.isInTail;
  const waterPct = isFresh ? '0.0' : '3.2';
  const boilPoint = isFresh ? 230 : 140;
  const clampingBar = Math.round(lerp(85, 18, boilRatio));

  // Pedal depression depth: sinks down spongy when vapor bubbles compress!
  const pedalSink = Math.round(lerp(24, 92, boilRatio));

  // Bubbles inside hydraulic brake line when boiling
  const bubbles = Array.from({length: 10}, (_, i) => {
    const phase = ((sampleFrame / fps) * 1.6 + i * 0.1) % 1;
    return {
      cx: 320 + phase * 410,
      cy: 635 + Math.sin(i * 2.3 + phase * 8) * 14,
      r: 7 + (i % 3) * 4,
      op: boilRatio * 0.9,
    };
  });

  const lineColor = boilRatio > 0.3 ? '#EF4444' : isFresh ? '#34D399' : '#F59E0B';

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Top label */}
      <text x={540} y={445} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={23} fontWeight={800}>
        ANA MERKEZ → HİDROLİK BORU → FREN KALİPERİ
      </text>

      {/* Hydraulic Master Cylinder + Sinking Pedal (Left) */}
      <g transform="translate(215, 650)">
        <rect x={-95} y={-95} width={190} height={190} rx={20} fill="#111827" stroke="#64748B" strokeWidth={4} />
        {/* Fluid Chamber */}
        <rect x={-70} y={-40} width={140} height={80} rx={8} fill="#0F172A" stroke={lineColor} strokeWidth={3} />
        {/* Moving Pedal Pushrod + Piston */}
        <rect x={-60 + pedalSink * 0.55} y={-32} width={28} height={64} rx={5} fill="#CBD5E1" />
        <line x1={-125} y1={0} x2={-60 + pedalSink * 0.55} y2={0} stroke="#94A3B8" strokeWidth={10} />
        <text x={0} y={-118} textAnchor="middle" fill="#38BDF8" fontFamily={MONO} fontSize={22} fontWeight={800}>
          PEDAL KURSU
        </text>
        <text x={0} y={76} textAnchor="middle" fill={boilRatio > 0.3 ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={20} fontWeight={800}>
          {boilRatio > 0.3 ? 'DİBE ÇÖKTÜ!' : 'SERT TEPKİ'}
        </text>
      </g>

      {/* Center Transparent Hydraulic Line Cutaway */}
      <g>
        <rect x={310} y={605} width={440} height={60} rx={12} fill="#0F172A" stroke={lineColor} strokeWidth={4} />
        <rect x={314} y={613} width={432} height={44} rx={8} fill={lineColor} opacity={0.28} />
        {bubbles.map((b, idx) => (
          <circle key={`hb-${idx}`} cx={b.cx} cy={b.cy} r={b.r} fill="#FEF08A" stroke="#EF4444" strokeWidth={2} opacity={b.op} />
        ))}
        <text x={530} y={584} textAnchor="middle" fill={lineColor} fontFamily={MONO} fontSize={21} fontWeight={800}>
          {boilRatio > 0.3 ? 'BUHAR KABARCIKLARI (SIKIŞIR!)' : 'SAF SIVI HİDROLİK (SIKIŞMAZ)'}
        </text>
      </g>

      {/* Right: Hot Caliper + Glowing Disc */}
      <g transform="translate(865, 650)">
        <circle cx={0} cy={0} r={108} fill="#1E293B" stroke={tempC >= 140 ? '#EF4444' : '#64748B'} strokeWidth={14} />
        <rect x={-115} y={-48} width={78} height={96} rx={12} fill="#334155" stroke={lineColor} strokeWidth={4} />
        <circle cx={0} cy={0} r={34} fill="#0F172A" stroke="#CBD5E1" strokeWidth={3} />
        <text x={0} y={-128} textAnchor="middle" fill={tempC >= 140 ? '#F87171' : '#E2E8F0'} fontFamily={MONO} fontSize={22} fontWeight={800}>
          SICAK DİSK & KALİPER
        </text>
        <text x={0} y={145} textAnchor="middle" fill="#38BDF8" fontFamily={MONO} fontSize={22} fontWeight={800}>
          SIKMA: {clampingBar} BAR
        </text>
      </g>

      {/* Middle Boiling Point Scale Bar (y=885..975) */}
      <g transform="translate(540, 915)">
        <rect x={-450} y={-50} width={900} height={100} rx={18} fill="#111827" stroke="#334155" strokeWidth={2.5} />
        <text x={-410} y={-10} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          HİDROLİK SU ORANI: %{waterPct}
        </text>
        <text x={-410} y={28} fill={isFresh ? '#34D399' : '#F87171'} fontFamily={MONO} fontSize={23} fontWeight={800}>
          KAYNAMA EŞİĞİ: {boilPoint}°C ({isFresh ? 'TAZE HİDROLİK' : 'ESKİ NEMLİ HİDROLİK!'})
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={boilRatio > 0.3 ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          KALİPER YAĞ ISISI
        </text>
        <text x={26} y={114} fill={tempC >= 140 ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={58} fontWeight={900}>
          {tempC}°C
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {boilRatio > 0.3 ? '● 140°C AŞILDI! GAZ KAYNADI' : '● KAYNAMA NOKTASININ ALTINDA'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          BAKIM PERİYODU
        </text>
        <text x={26} y={110} fill="#38BDF8" fontFamily={MONO} fontSize={44} fontWeight={900}>
          2 YILDA BİR
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● NEM ÇEKMİŞ YAĞI DEĞİŞTİR
        </text>
      </g>
    </svg>
  );
};
