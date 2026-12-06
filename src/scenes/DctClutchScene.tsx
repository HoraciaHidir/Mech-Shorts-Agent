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

export const DctClutchScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fBrake = sceneStart(episode, 'brake_decouple', 3.8, fps);
  const fCycle = sceneStart(episode, 'cycle_wear', 9.8, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Dual clutch clamp force [0..1]
  // In brake_decouple: smoothly drops to 0 (no friction when brake pressed in D!)
  // In cycle_wear: oscillates rapidly (D-N-D shifting at every stop wears actuator valves!)
  // In decision: stays cleanly decoupled (0) at D + brake held
  const engageAt = (f: number) => {
    if (f < fBrake) return lerp(0.35, 0.0, ss(f, fBrake - 25, fBrake, 0, 1));
    if (f < fCycle) return 0.0;
    if (f < fDecision) {
      const p = ((f - fCycle) / fps) * 1.4;
      return 0.5 - 0.5 * Math.cos(p * Math.PI * 2);
    }
    return 0.0;
  };

  let rawEngineDeg = 0;
  for (let k = 0; k < sampleFrame; k++) {
    rawEngineDeg += 300 / fps;
  }
  const engineDeg = loopTail.isInTail
    ? lerp(rawEngineDeg, nearestCongruentAngle(rawEngineDeg, 0, 60), loopTail.ease)
    : rawEngineDeg;

  const engage = loopTail.isInTail ? lerp(engageAt(sampleFrame), engageAt(0), loopTail.ease) : engageAt(sampleFrame);
  const clutchGap = Math.round((1 - engage) * 32);
  const inWearOsc = sampleFrame >= fCycle && sampleFrame < fDecision && !loopTail.isInTail;
  const gearMode = inWearOsc ? (engage > 0.5 ? 'D' : 'N') : 'D + FREN';
  const valveCycles = sampleFrame < fCycle ? 1 : Math.round(1 + (sampleFrame - fCycle) / 14);
  const displayCycles = loopTail.isInTail ? 1 : Math.min(28, valveCycles);

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Top: Shifter Gate Pill (D vs N) */}
      <g transform="translate(540, 485)">
        <rect x={-190} y={-44} width={380} height={88} rx={20} fill="#111827" stroke={inWearOsc ? '#EF4444' : '#38BDF8'} strokeWidth={3.5} />
        <text x={-95} y={10} textAnchor="middle" fill={gearMode.startsWith('D') ? '#34D399' : '#475569'} fontFamily={MONO} fontSize={34} fontWeight={900}>
          D
        </text>
        <line x1={-30} y1={-24} x2={-30} y2={24} stroke="#334155" strokeWidth={3} />
        <text x={25} y={10} textAnchor="middle" fill={gearMode === 'N' ? '#F59E0B' : '#475569'} fontFamily={MONO} fontSize={34} fontWeight={900}>
          N
        </text>
        <line x1={80} y1={-24} x2={80} y2={24} stroke="#334155" strokeWidth={3} />
        <text x={135} y={10} textAnchor="middle" fill="#475569" fontFamily={MONO} fontSize={34} fontWeight={900}>
          P
        </text>
      </g>

      {/* Center Dual-Clutch Pack Cutaway (y=750) */}
      <g transform="translate(540, 745)">
        {/* Input Housing rotating from Engine */}
        <rect x={-370} y={-36} width={150} height={72} rx={8} fill="#334155" stroke="#94A3B8" strokeWidth={2.5} />
        <text x={-295} y={-54} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          MOTOR
        </text>

        {/* Outer Drum */}
        <rect x={-220} y={-165} width={440} height={330} rx={22} fill="#0F172A" stroke="#64748B" strokeWidth={4} />

        {/* Clutch K1 (Top) & K2 (Bottom) Plates */}
        {Array.from({length: 4}, (_, i) => {
          const offset = i * 24 - 36;
          return (
            <g key={`kp-${i}`} transform={`translate(${offset - clutchGap * 0.4}, 0)`}>
              <rect
                x={-8}
                y={-135}
                width={14}
                height={270}
                rx={3}
                fill={inWearOsc ? '#EF4444' : engage < 0.15 ? '#38BDF8' : '#F59E0B'}
              />
            </g>
          );
        })}

        {/* Rotating Input Spoke Wheel Left */}
        <g transform={`translate(-145, 0) rotate(${engineDeg})`}>
          <circle cx={0} cy={0} r={46} fill="#1E293B" stroke="#CBD5E1" strokeWidth={3} />
          <line x1={-40} y1={0} x2={40} y2={0} stroke="#CBD5E1" strokeWidth={5} />
          <line x1={0} y1={-40} x2={0} y2={40} stroke="#CBD5E1" strokeWidth={5} />
        </g>

        {/* Mechatronic Fork Actuator on Right */}
        <g transform={`translate(${115 + clutchGap}, 0)`}>
          <rect x={0} y={-110} width={38} height={220} rx={8} fill="#1E293B" stroke={inWearOsc ? '#EF4444' : '#34D399'} strokeWidth={4} />
          <rect x={38} y={-28} width={160} height={56} rx={8} fill="#334155" stroke="#94A3B8" strokeWidth={2.5} />
        </g>

        <text x={275} y={-50} textAnchor="middle" fill={inWearOsc ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={19} fontWeight={800}>
          MEKATRONİK VALF
        </text>
        <text x={0} y={208} textAnchor="middle" fill={inWearOsc ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={23} fontWeight={800}>
          {inWearOsc ? '● SÜREKLİ D-N-D AŞINMASI!' : '● FRENDE KAVRAMA AYRILMIŞ (0 BAR)'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={engage < 0.15 ? '#34D399' : '#F59E0B'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          KAVRAMA SÜRTÜNMESİ
        </text>
        <text x={26} y={114} fill={engage < 0.15 ? '#34D399' : '#FB923C'} fontFamily={MONO} fontSize={54} fontWeight={900}>
          {engage < 0.15 ? '0 N • BOŞ' : 'BASKI AKTİF'}
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {engage < 0.15 ? '● BEYİN KAVRAMAYI AYIRDI' : '● VALF BASINCI DEĞİŞİYOR'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={inWearOsc ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          MEKATRONİK ÇEVRİMİ
        </text>
        <text x={26} y={114} fill={inWearOsc ? '#EF4444' : '#38BDF8'} fontFamily={MONO} fontSize={54} fontWeight={900}>
          {displayCycles}x HAREKET
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● 2 DAKİKA ALTI D KONUMUNDA BEKLE
        </text>
      </g>
    </svg>
  );
};
