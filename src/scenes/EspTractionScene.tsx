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

export const EspTractionScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fCut = sceneStart(episode, 'wheel_brake_cut', 3.8, fps);
  const fOff = sceneStart(episode, 'momentum_needed', 9.8, fps);
  const fDecision = sceneStart(episode, 'decision', 16.0, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // ESP ON during hook + wheel_brake_cut (cuts torque 80%, wheel stalls); ESP OFF in momentum_needed (full torque spins wheel through snow); back ON in decision!
  const espActiveAt = (f: number) => {
    if (f < fOff) return 1.0;
    if (f < fDecision) return ss(f, fOff, fOff + 18, 1.0, 0.0);
    return ss(f, fDecision, fDecision + 20, 0.0, 1.0);
  };

  const torquePctAt = (f: number) => {
    if (f < fCut) return lerp(100, 20, ss(f, 0, fCut, 0, 1));
    if (f < fOff) return 20;
    if (f < fDecision) return lerp(20, 100, ss(f, fOff, fOff + 18, 0, 1));
    return 100; // cruising safely back on clear road
  };

  let rawWheelDeg = 0;
  for (let k = 0; k < sampleFrame; k++) {
    const spinRate = k < fCut ? 90 : k < fOff ? 40 : 480;
    rawWheelDeg += spinRate / fps;
  }
  const wheelDeg = loopTail.isInTail
    ? lerp(rawWheelDeg, nearestCongruentAngle(rawWheelDeg, 0, 72), loopTail.ease)
    : rawWheelDeg;

  const espOn = (loopTail.isInTail ? lerp(espActiveAt(sampleFrame), espActiveAt(0), loopTail.ease) : espActiveAt(sampleFrame)) > 0.5;
  const torquePct = Math.round(loopTail.isInTail ? lerp(torquePctAt(sampleFrame), torquePctAt(0), loopTail.ease) : torquePctAt(sampleFrame));
  const inSnowDig = sampleFrame >= fOff && sampleFrame < fDecision && !loopTail.isInTail;
  const isTorqueCut = torquePct <= 25;

  const spokes = Array.from({length: 5}, (_, i) => {
    const a = ((wheelDeg + i * 72) * Math.PI) / 180;
    return {x2: Math.cos(a) * 108, y2: Math.sin(a) * 108};
  });

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Top Throttle Body & ECU Cut Bar */}
      <g transform="translate(540, 480)">
        <rect x={-420} y={-50} width={840} height={100} rx={18} fill="#111827" stroke={isTorqueCut ? '#EF4444' : '#34D399'} strokeWidth={3.5} />
        <text x={-385} y={-10} fill="#94A3B8" fontFamily={MONO} fontSize={20} fontWeight={700}>
          GAZ KELEBEĞİ & TORK İZNİ
        </text>
        <rect x={-385} y={10} width={520} height={18} rx={9} fill="#1E293B" />
        <rect x={-385} y={10} width={520 * (torquePct / 100)} height={18} rx={9} fill={isTorqueCut ? '#EF4444' : '#34D399'} />
        <text x={280} y={24} textAnchor="middle" fill={isTorqueCut ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={36} fontWeight={900}>
          %{torquePct} GÜÇ
        </text>
      </g>

      {/* Wheel + ESP Caliper Clamp in Deep Snow Bank */}
      <g transform="translate(540, 770)">
        {/* Snow drift layer */}
        <path d="M -420 140 Q -210 108 0 132 T 420 135 L 420 185 L -420 185 Z" fill="#E2E8F0" fillOpacity={0.22} stroke="#94A3B8" strokeWidth={3} />
        <rect x={-420} y={180} width={840} height={18} rx={4} fill="#334155" />

        {/* Tire & 5-spoke Wheel */}
        <circle cx={0} cy={0} r={168} fill="#0F172A" stroke="#475569" strokeWidth={42} />
        <circle cx={0} cy={0} r={120} fill="#1E293B" stroke="#94A3B8" strokeWidth={6} />
        {spokes.map((s, idx) => (
          <line key={`es-${idx}`} x1={0} y1={0} x2={s.x2} y2={s.y2} stroke="#CBD5E1" strokeWidth={12} strokeLinecap="round" />
        ))}
        <circle cx={0} cy={0} r={32} fill="#0F172A" stroke="#38BDF8" strokeWidth={4} />

        {/* ESP Brake Intervention Caliper clamping left side of rotor */}
        <rect
          x={-110}
          y={-42}
          width={56}
          height={84}
          rx={10}
          fill={isTorqueCut ? '#EF4444' : '#334155'}
          stroke={isTorqueCut ? '#FCA5A5' : '#64748B'}
          strokeWidth={3.5}
        />
        <text x={-180} y={-55} textAnchor="end" fill={isTorqueCut ? '#F87171' : '#94A3B8'} fontFamily={MONO} fontSize={20} fontWeight={800}>
          {isTorqueCut ? 'ESP FRENİ BASILI' : 'FREN SERBEST'}
        </text>

        {/* Snow spray particles flying backward when ESP OFF */}
        {inSnowDig &&
          Array.from({length: 6}, (_, i) => {
            const p = ((sampleFrame / fps) * 2.2 + i * 0.16) % 1;
            return <circle key={`sn-${i}`} cx={-120 - p * 220} cy={145 - Math.sin(p * Math.PI) * 95} r={8 * (1 - p) + 3} fill="#E0F2FE" opacity={0.85 * (1 - p)} />;
          })}

        {/* ESP Button State Badge on Right */}
        <g transform="translate(290, -40)">
          <rect x={-115} y={-52} width={230} height={104} rx={16} fill="#111827" stroke={espOn ? '#F59E0B' : '#34D399'} strokeWidth={3.5} />
          <text x={0} y={-6} textAnchor="middle" fill={espOn ? '#F59E0B' : '#34D399'} fontFamily={MONO} fontSize={28} fontWeight={900}>
            {espOn ? 'ESP AÇIK' : 'ESP OFF'}
          </text>
          <text x={0} y={28} textAnchor="middle" fill="#CBD5E1" fontFamily={MONO} fontSize={18} fontWeight={700}>
            {espOn ? 'PATİNAJ ENGELLİ' : 'TAM TORK SERBEST'}
          </text>
        </g>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={isTorqueCut ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          TEKERE İLETİLEN TORK
        </text>
        <text x={26} y={114} fill={isTorqueCut ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={54} fontWeight={900}>
          %{torquePct} TORK
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {isTorqueCut ? '● BEYİN GÜCÜ %80 KESTİ' : '● KARI KAZIYOR'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          SÜRÜŞ KURALI
        </text>
        <text x={26} y={110} fill="#38BDF8" fontFamily={MONO} fontSize={34} fontWeight={900}>
          KURTUL → GERİ AÇ
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● KURU ZEMİNDE ESP AÇIK GEZ
        </text>
      </g>
    </svg>
  );
};
