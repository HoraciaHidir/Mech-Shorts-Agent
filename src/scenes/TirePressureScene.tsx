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

export const TirePressureScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fContract = sceneStart(episode, 'gas_contraction', 3.8, fps);
  const fHot = sceneStart(episode, 'hot_vs_cold_error', 10.0, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Ambient temperature [°C] transitions: 20°C evening -> 0°C cold morning -> +40°C hot road -> 10°C cold refilled
  const tempAt = (f: number) => {
    if (f < fContract) return lerp(20, 5, ss(f, 0, fContract, 0, 1));
    if (f < fHot) return lerp(5, 0, ss(f, fContract, fContract + 30, 0, 1));
    if (f < fDecision) return lerp(0, 40, ss(f, fHot, fHot + 40, 0, 1));
    return lerp(40, 5, ss(f, fDecision, fDecision + 35, 0, 1));
  };

  // Pressure in Bar [2.25 normal @20C -> 2.11 cold @0C -> 2.39 hot -> 2.25 refilled cold]
  const barAt = (f: number) => {
    if (f < fContract) return lerp(2.25, 2.14, ss(f, 0, fContract, 0, 1));
    if (f < fHot) return lerp(2.14, 2.08, ss(f, fContract, fContract + 30, 0, 1));
    if (f < fDecision) return lerp(2.08, 2.38, ss(f, fHot, fHot + 40, 0, 1));
    return lerp(2.08, 2.25, ss(f, fDecision, fDecision + 35, 0, 1));
  };

  const tempC = Math.round(loopTail.isInTail ? lerp(tempAt(sampleFrame), tempAt(0), loopTail.ease) : tempAt(sampleFrame));
  const barVal = (loopTail.isInTail ? lerp(barAt(sampleFrame), barAt(0), loopTail.ease) : barAt(sampleFrame)).toFixed(2);
  const pressureFloat = Number(barVal);
  const tpmsWarn = pressureFloat < 2.15;
  const isHotTrap = sampleFrame >= fHot && sampleFrame < fDecision && !loopTail.isInTail;

  // Air molecules bouncing inside tire cross-section (amplitude scales with temperature!)
  const speedMul = 0.6 + ((tempC + 5) / 45) * 2.2;
  const molecules = Array.from({length: 14}, (_, i) => {
    const a = (i / 14) * Math.PI * 2 + (sampleFrame / fps) * 0.45 * speedMul;
    const rad = 165 + Math.sin((sampleFrame / fps) * 3.5 * speedMul + i * 1.7) * 28;
    return {
      cx: 540 + Math.cos(a) * rad,
      cy: 710 + Math.sin(a) * rad,
    };
  });

  const moleculeColor = tempC >= 28 ? '#F97316' : tempC <= 8 ? '#38BDF8' : '#34D399';

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Tire Cross-Section Ring */}
      <g>
        {/* Outer Rubber Tire */}
        <circle
          cx={540}
          cy={710}
          r={245}
          fill="#0F172A"
          stroke={tpmsWarn ? '#F59E0B' : isHotTrap ? '#EF4444' : '#334155'}
          strokeWidth={46}
        />
        {/* Inner Rim */}
        <circle cx={540} cy={710} r={116} fill="#1E293B" stroke="#94A3B8" strokeWidth={8} />
        <circle cx={540} cy={710} r={34} fill="#0F172A" stroke="#38BDF8" strokeWidth={4} />

        {/* Bouncing Air Molecules in Chamber */}
        {molecules.map((m, idx) => (
          <circle key={`mol-${idx}`} cx={m.cx} cy={m.cy} r={8} fill={moleculeColor} opacity={0.9} />
        ))}

        {/* TPMS Sensor on Rim + Warning Symbol inside hub */}
        <rect x={526} y={584} width={28} height={20} rx={4} fill="#F59E0B" />
        <text x={540} y={722} textAnchor="middle" fill={tpmsWarn ? '#F59E0B' : '#34D399'} fontFamily={MONO} fontSize={44} fontWeight={900}>
          {tpmsWarn ? '(!)' : 'OK'}
        </text>
      </g>

      <text x={540} y={422} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={24} fontWeight={800}>
        LASTİK İÇİ GAZ MOLEKÜLLERİ VE BASINÇ
      </text>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={tpmsWarn ? '#F59E0B' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          LASTİK BASINCI
        </text>
        <text x={26} y={114} fill={tpmsWarn ? '#F59E0B' : isHotTrap ? '#FB923C' : '#34D399'} fontFamily={MONO} fontSize={54} fontWeight={900}>
          {barVal} BAR
        </text>
        <text x={26} y={172} fill={tpmsWarn ? '#FBBF24' : '#CBD5E1'} fontFamily={MONO} fontSize={20} fontWeight={700}>
          {tpmsWarn ? '● SOĞUKTAN DÜŞTÜ (TPMS UYARISI)' : isHotTrap ? '● SICAK YANILGISI!' : '● İDEAL SOĞUK BASINÇ'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          HAVA SICAKLIĞI
        </text>
        <text x={26} y={114} fill={moleculeColor} fontFamily={MONO} fontSize={54} fontWeight={900}>
          {tempC}°C
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          HER -10°C = -0.07 BAR DÜŞÜŞ
        </text>
      </g>
    </svg>
  );
};
