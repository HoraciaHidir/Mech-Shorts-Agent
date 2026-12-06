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

export const EngineOverheatScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fSoak = sceneStart(episode, 'heat_soak', 3.8, fps);
  const fWarp = sceneStart(episode, 'head_warp', 10.0, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Water pump speed: stops completely if key turned off in heat_soak/head_warp, restarts cooling in decision!
  const pumpActiveAt = (f: number) => {
    if (f < fSoak) return 0.55;
    if (f < fDecision) return 0.0; // key off -> water pump stops!
    return ss(f, fDecision, fDecision + 20, 0.0, 1.0); // engine idling + cabin heater max!
  };

  let rawPumpDeg = 0;
  for (let k = 0; k < sampleFrame; k++) {
    rawPumpDeg += (460 * pumpActiveAt(k)) / fps;
  }
  const pumpDeg = loopTail.isInTail
    ? lerp(rawPumpDeg, nearestCongruentAngle(rawPumpDeg, 0, 60), loopTail.ease)
    : rawPumpDeg;

  const blockTempAt = (f: number) => {
    if (f < fSoak) return lerp(112, 125, ss(f, 0, fSoak, 0, 1));
    if (f < fWarp) return lerp(125, 220, ss(f, fSoak, fWarp, 0, 1));
    if (f < fDecision) return lerp(220, 250, ss(f, fWarp, fWarp + 35, 0, 1));
    return lerp(250, 96, ss(f, fDecision, fDecision + 45, 0, 1));
  };

  const pumpActive = loopTail.isInTail ? lerp(pumpActiveAt(sampleFrame), pumpActiveAt(0), loopTail.ease) : pumpActiveAt(sampleFrame);
  const blockTemp = Math.round(loopTail.isInTail ? lerp(blockTempAt(sampleFrame), blockTempAt(0), loopTail.ease) : blockTempAt(sampleFrame));
  const heaterOn = sampleFrame >= fDecision && !loopTail.isInTail;
  const soakAlert = blockTemp >= 180;
  const warpWave = sampleFrame >= fWarp && sampleFrame < fDecision && !loopTail.isInTail ? 4 : 0;

  const blades = Array.from({length: 6}, (_, i) => {
    const a = ((pumpDeg + i * 60) * Math.PI) / 180;
    return {x2: Math.cos(a) * 44, y2: Math.sin(a) * 44};
  });

  const coolantFlowPhase = (sampleFrame / fps) * 2.0;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Upper Coolant Loop connecting Block -> Cabin Heater Core (Right) */}
      <path
        d="M 460 560 L 820 560 L 820 790 L 460 790"
        fill="none"
        stroke={pumpActive > 0.2 ? '#38BDF8' : '#334155'}
        strokeWidth={16}
        strokeDasharray={pumpActive > 0.2 ? 'none' : '12 10'}
        strokeLinejoin="round"
      />
      {/* Animated Coolant Circulation Dots when Pump Running */}
      {pumpActive > 0.2 &&
        Array.from({length: 5}, (_, i) => {
          const p = (coolantFlowPhase + i * 0.2) % 1;
          const x = p < 0.38 ? 460 + (p / 0.38) * 360 : p < 0.62 ? 820 : 820 - ((p - 0.62) / 0.38) * 360;
          const y = p < 0.38 ? 560 : p < 0.62 ? 560 + ((p - 0.38) / 0.24) * 230 : 790;
          return <circle key={`cf-${i}`} cx={x} cy={y} r={7} fill="#E0F2FE" />;
        })}

      {/* Engine Block & Cylinder Head Cutaway (Left) */}
      <g transform="translate(310, 680)">
        {/* Intense thermal glow behind cylinder block */}
        <circle cx={0} cy={0} r={215} fill={soakAlert ? '#EF4444' : '#38BDF8'} opacity={soakAlert ? 0.22 : 0.08} />
        {/* Main Block */}
        <rect x={-165} y={-110} width={330} height={240} rx={18} fill="#1E293B" stroke={soakAlert ? '#EF4444' : '#64748B'} strokeWidth={5} />
        {/* Aluminum Cylinder Head on Top (warps slightly in warpWave state) */}
        <path
          d={`M -165 -118 Q 0 ${-118 - warpWave * 2} 165 -118 L 165 -168 Q 0 ${-168 + warpWave} -165 -168 Z`}
          fill="#334155"
          stroke={soakAlert ? '#FCA5A5' : '#CBD5E1'}
          strokeWidth={3.5}
        />
        <text x={0} y={-188} textAnchor="middle" fill={soakAlert ? '#F87171' : '#E2E8F0'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          ALÜMİNYUM ÜST KAPAK
        </text>
        {/* Inner Cylinder Pistons Glow */}
        <rect x={-120} y={-68} width={96} height={150} rx={8} fill="#0F172A" stroke={soakAlert ? '#EF4444' : '#38BDF8'} strokeWidth={3} />
        <rect x={24} y={-68} width={96} height={150} rx={8} fill="#0F172A" stroke={soakAlert ? '#EF4444' : '#38BDF8'} strokeWidth={3} />

        {/* Water Pump Impeller attached to lower right of block */}
        <g transform="translate(150, 110)">
          <circle cx={0} cy={0} r={58} fill="#0F172A" stroke={pumpActive > 0.2 ? '#34D399' : '#EF4444'} strokeWidth={5} />
          {blades.map((b, idx) => (
            <line key={`wp-${idx}`} x1={0} y1={0} x2={b.x2} y2={b.y2} stroke="#E2E8F0" strokeWidth={5} strokeLinecap="round" />
          ))}
          <text x={0} y={86} textAnchor="middle" fill={pumpActive > 0.2 ? '#34D399' : '#F87171'} fontFamily={MONO} fontSize={20} fontWeight={800}>
            {pumpActive > 0.2 ? 'SU POMPASI DÖNÜYOR' : 'POMPA DURDU!'}
          </text>
        </g>
      </g>

      {/* Cabin Heater Core (Hidden Second Radiator on Right) */}
      <g transform="translate(820, 675)">
        <rect x={-110} y={-115} width={220} height={230} rx={20} fill="#111827" stroke={heaterOn ? '#10B981' : '#475569'} strokeWidth={4} />
        {/* Radiator Fins */}
        {Array.from({length: 6}, (_, i) => (
          <line key={`hr-${i}`} x1={-75} y1={-70 + i * 28} x2={75} y2={-70 + i * 28} stroke={heaterOn ? '#F97316' : '#475569'} strokeWidth={8} strokeLinecap="round" />
        ))}
        <text x={0} y={-136} textAnchor="middle" fill={heaterOn ? '#34D399' : '#94A3B8'} fontFamily={MONO} fontSize={22} fontWeight={800}>
          KALORİFER PETEĞİ
        </text>
        <text x={0} y={145} textAnchor="middle" fill={heaterOn ? '#34D399' : '#94A3B8'} fontFamily={MONO} fontSize={20} fontWeight={800}>
          {heaterOn ? '● MAX SICAK FAN AÇIK!' : '● KAPALI'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={soakAlert ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          SİLİNDİR DUVARI ISISI
        </text>
        <text x={26} y={114} fill={soakAlert ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={58} fontWeight={900}>
          {blockTemp}°C
        </text>
        <text x={26} y={172} fill={soakAlert ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={20} fontWeight={700}>
          {soakAlert ? '● ISI SIKIŞMASI — CONTA RİSKİ!' : '● DEVRİDAİMLE SOĞUYOR'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          ACİL HARARET KURALI
        </text>
        <text x={26} y={110} fill="#38BDF8" fontFamily={MONO} fontSize={36} fontWeight={900}>
          {heaterOn ? 'KALORİFER FULL' : 'SU VARSA STOP ETME'}
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● SU EKSİLDİYSE HEMEN ÇEKİCİ
        </text>
      </g>
    </svg>
  );
};
