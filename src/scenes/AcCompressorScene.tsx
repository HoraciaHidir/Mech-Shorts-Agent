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

export const AcCompressorScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fClutch = sceneStart(episode, 'clutch_engage', 3.8, fps);
  const fDrain = sceneStart(episode, 'hp_drain', 10.0, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Clutch engaged during mechanism phases, disengaged at full throttle / decision
  const engagedAt = (f: number) => {
    if (f < fClutch) return ss(f, fClutch - 20, fClutch, 0, 1);
    if (f < fDecision) return 1.0;
    return ss(f, fDecision, fDecision + 26, 1.0, 0.0); // ECU disconnects clutch at WOT!
  };

  let rawPulleyDeg = 0;
  let rawCompDeg = 0;
  for (let k = 0; k < sampleFrame; k++) {
    rawPulleyDeg += 320 / fps;
    rawCompDeg += (320 * engagedAt(k)) / fps;
  }

  const pulleyDeg = loopTail.isInTail
    ? lerp(rawPulleyDeg, nearestCongruentAngle(rawPulleyDeg, 0, 60), loopTail.ease)
    : rawPulleyDeg;
  const compDeg = loopTail.isInTail
    ? lerp(rawCompDeg, nearestCongruentAngle(rawCompDeg, 0, 60), loopTail.ease)
    : rawCompDeg;

  const engaged = loopTail.isInTail ? lerp(engagedAt(sampleFrame), engagedAt(0), loopTail.ease) : engagedAt(sampleFrame);
  const clutchGapPx = Math.round((1 - engaged) * 28);
  const hpDrain = (5.0 * engaged).toFixed(1);
  const barVal = Math.round(3 + 15 * engaged);
  const isOverload = sampleFrame >= fDrain && sampleFrame < fDecision && !loopTail.isInTail;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* V-Belt connecting Engine Crank Pulley (Left) to AC Clutch Pulley (Right) */}
      <g>
        <line x1={270} y1={590} x2={640} y2={590} stroke="#64748B" strokeWidth={16} />
        <line x1={270} y1={840} x2={640} y2={840} stroke="#64748B" strokeWidth={16} />
        {/* Moving belt markers */}
        {Array.from({length: 5}, (_, i) => {
          const offset = ((pulleyDeg / 360) * 370 + i * 74) % 370;
          return <circle key={`bm-${i}`} cx={270 + offset} cy={590} r={5} fill="#38BDF8" />;
        })}
      </g>

      {/* Left: Engine Crankshaft Pulley */}
      <g transform="translate(270, 715)">
        <circle cx={0} cy={0} r={128} fill="#0F172A" stroke="#64748B" strokeWidth={10} />
        <g transform={`rotate(${pulleyDeg})`}>
          {Array.from({length: 6}, (_, i) => {
            const a = (i * 60 * Math.PI) / 180;
            return <line key={`cp-${i}`} x1={0} y1={0} x2={Math.cos(a) * 102} y2={Math.sin(a) * 102} stroke="#CBD5E1" strokeWidth={8} strokeLinecap="round" />;
          })}
        </g>
        <circle cx={0} cy={0} r={34} fill="#1E293B" stroke="#38BDF8" strokeWidth={4} />
        <text x={0} y={-158} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={23} fontWeight={800}>
          KRANK KASNAĞI
        </text>
      </g>

      {/* Right: AC Pulley + Electromagnetic Clutch Plate + Compressor Pistons */}
      <g transform="translate(640, 715)">
        <circle cx={0} cy={0} r={128} fill="#111827" stroke={engaged > 0.5 ? '#F59E0B' : '#475569'} strokeWidth={10} />
        {/* Inner electromagnetic clutch disc moving axially */}
        <g transform={`translate(${clutchGapPx}, 0)`}>
          <circle cx={0} cy={0} r={92} fill="#1E293B" stroke={engaged > 0.5 ? '#EF4444' : '#34D399'} strokeWidth={5} />
          <g transform={`rotate(${compDeg})`}>
            {Array.from({length: 3}, (_, i) => {
              const a = (i * 120 * Math.PI) / 180;
              return <circle key={`cl-${i}`} cx={Math.cos(a) * 58} cy={Math.sin(a) * 58} r={12} fill={engaged > 0.5 ? '#F59E0B' : '#64748B'} />;
            })}
          </g>
        </g>
        <circle cx={0} cy={0} r={28} fill="#0F172A" stroke="#E2E8F0" strokeWidth={3} />
        <text x={0} y={-158} textAnchor="middle" fill="#F59E0B" fontFamily={MONO} fontSize={23} fontWeight={800}>
          ELEKTRO-KAVRAMA
        </text>
      </g>

      {/* Far Right: Compressor Cylinder Block */}
      <g transform="translate(880, 715)">
        <rect x={-95} y={-120} width={180} height={240} rx={18} fill="#111827" stroke={isOverload ? '#EF4444' : '#38BDF8'} strokeWidth={3.5} />
        {/* Piston reciprocating inside compressor */}
        <rect
          x={-55}
          y={-35 + Math.sin((compDeg * Math.PI) / 180) * 32}
          width={110}
          height={46}
          rx={6}
          fill={isOverload ? '#F59E0B' : '#64748B'}
          stroke="#E2E8F0"
          strokeWidth={2}
        />
        <text x={-5} y={-144} textAnchor="middle" fill="#38BDF8" fontFamily={MONO} fontSize={22} fontWeight={800}>
          KOMPRESÖR
        </text>
        <text x={-5} y={92} textAnchor="middle" fill={engaged > 0.5 ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={22} fontWeight={900}>
          {barVal} BAR
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={engaged > 0.5 ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          MOTORDAN ÇEKİLEN GÜÇ
        </text>
        <text x={26} y={114} fill={engaged > 0.5 ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={54} fontWeight={900}>
          -{hpDrain} HP
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {engaged > 0.5 ? '● GAZ SIKIŞTIRMA YÜKÜ AKTİF' : '● TAM GAZDA KAVRAMA AYRILDI'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          SOĞUTMA GAZI BASINCI
        </text>
        <text x={26} y={114} fill={barVal >= 15 ? '#F59E0B' : '#38BDF8'} fontFamily={MONO} fontSize={54} fontWeight={900}>
          {barVal} BAR
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {engaged > 0.5 ? '● KAYIŞTAN DOĞRUDAN TAHRİK' : '● KOMPRESÖR BOŞTA DÖNER'}
        </text>
      </g>
    </svg>
  );
};
