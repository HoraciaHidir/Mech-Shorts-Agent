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

export const PowerSteeringScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fStop = sceneStart(episode, 'stop_wall', 4.0, fps);
  const fRelief = sceneStart(episode, 'relief_valve', 10.0, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Steering lock position [0..1]
  const lockPosAt = (f: number) => {
    if (f < fStop) return ss(f, 0, fStop, 0.72, 0.96);
    if (f < fDecision) return 1.0; // jammed against mechanical end-stop
    return ss(f, fDecision, fDecision + 28, 1.0, 0.78); // eased back slightly
  };

  const pressureBarAt = (f: number) => {
    if (f < fStop) return lerp(28, 52, ss(f, 0, fStop, 0, 1));
    if (f < fRelief) return lerp(52, 85, ss(f, fStop, fRelief, 0, 1));
    if (f < fDecision) return lerp(85, 112, ss(f, fRelief, fRelief + 25, 0, 1)) + 3 * Math.sin((f / fps) * 28);
    return lerp(112, 22, ss(f, fDecision, fDecision + 35, 0, 1));
  };

  let rawPumpDeg = 0;
  for (let k = 0; k < sampleFrame; k++) {
    rawPumpDeg += 420 / fps;
  }
  const pumpDeg = loopTail.isInTail
    ? lerp(rawPumpDeg, nearestCongruentAngle(rawPumpDeg, 0, 60), loopTail.ease)
    : rawPumpDeg;

  const lockPos = loopTail.isInTail ? lerp(lockPosAt(sampleFrame), lockPosAt(0), loopTail.ease) : lockPosAt(sampleFrame);
  const barVal = Math.round(
    loopTail.isInTail ? lerp(pressureBarAt(sampleFrame), pressureBarAt(0), loopTail.ease) : pressureBarAt(sampleFrame),
  );
  const reliefOpen = barVal >= 85;
  const rackShiftX = lockPos * 75;
  const fluidTemp = Math.round(70 + Math.max(0, barVal - 30) * 0.72);
  const pressureColor = barVal >= 95 ? '#EF4444' : barVal >= 60 ? '#F59E0B' : '#38BDF8';

  const vanes = Array.from({length: 6}, (_, i) => {
    const a = ((pumpDeg + i * 60) * Math.PI) / 180;
    return {x2: Math.cos(a) * 58, y2: Math.sin(a) * 58};
  });

  const flowPhase = (sampleFrame / fps) * 2.2;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      <defs>
        <linearGradient id="rackSteel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="50%" stopColor="#94A3B8" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
      </defs>

      {/* High-pressure pipe loop from Pump (top-left) -> Rack (bottom) -> Relief Valve (top-right) */}
      <path
        d="M 300 545 L 540 545 L 540 735"
        fill="none"
        stroke={pressureColor}
        strokeWidth={18}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.85}
      />
      {/* Animated fluid pulse dots in main line */}
      {Array.from({length: 4}, (_, i) => {
        const p = (flowPhase + i * 0.25) % 1;
        const px = p < 0.55 ? 300 + (p / 0.55) * 240 : 540;
        const py = p < 0.55 ? 545 : 545 + ((p - 0.55) / 0.45) * 190;
        return <circle key={`fp-${i}`} cx={px} cy={py} r={7} fill="#FFFFFF" opacity={0.75} />;
      })}

      {/* Bypass / Relief Valve Branch */}
      <path
        d="M 540 545 L 800 545 L 800 660 L 300 660 L 300 605"
        fill="none"
        stroke={reliefOpen ? '#EF4444' : '#334155'}
        strokeWidth={12}
        strokeDasharray={reliefOpen ? 'none' : '12 10'}
        strokeLinejoin="round"
      />

      {/* 1. Hydraulic Pump (Left Upper) */}
      <g transform="translate(230, 560)">
        <circle cx={0} cy={0} r={86} fill="#0F172A" stroke="#64748B" strokeWidth={5} />
        <circle cx={0} cy={0} r={66} fill="#1E293B" stroke="#38BDF8" strokeWidth={3} />
        {vanes.map((v, idx) => (
          <line key={`v-${idx}`} x1={0} y1={0} x2={v.x2} y2={v.y2} stroke="#E2E8F0" strokeWidth={6} strokeLinecap="round" />
        ))}
        <circle cx={0} cy={0} r={18} fill="#38BDF8" />
        <text x={0} y={-108} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={23} fontWeight={800}>
          HİDROLİK POMPA
        </text>
      </g>

      {/* 2. Pressure Relief Valve (Right Upper) */}
      <g transform="translate(800, 545)">
        <rect x={-94} y={-52} width={188} height={104} rx={14} fill="#111827" stroke={reliefOpen ? '#EF4444' : '#64748B'} strokeWidth={4} />
        {/* Spring + Plunger shifting up when relief opens */}
        <path
          d={`M -28 ${reliefOpen ? -24 : -8} L 28 ${reliefOpen ? -24 : -8} L 18 ${reliefOpen ? -4 : 12} L -18 ${reliefOpen ? -4 : 12} Z`}
          fill={reliefOpen ? '#EF4444' : '#94A3B8'}
        />
        <text x={0} y={-72} textAnchor="middle" fill={reliefOpen ? '#F87171' : '#94A3B8'} fontFamily={MONO} fontSize={22} fontWeight={800}>
          TAHLİYE VALFİ
        </text>
        <text x={0} y={36} textAnchor="middle" fill={reliefOpen ? '#FCA5A5' : '#94A3B8'} fontFamily={MONO} fontSize={18} fontWeight={700}>
          {reliefOpen ? 'AÇIK (BYPASS)' : 'KAPALI'}
        </text>
      </g>

      {/* 3. Steering Rack & Mechanical End-Stop (Center Lower, y=790) */}
      <g transform="translate(540, 810)">
        {/* Outer Housing Cylinder */}
        <rect x={-370} y={-56} width={740} height={112} rx={16} fill="#0F172A" stroke="#475569" strokeWidth={4} />
        {/* Left & Right Mechanical End-Stop Walls */}
        <rect x={-355} y={-46} width={22} height={92} rx={4} fill="#64748B" />
        <rect x={333} y={-46} width={22} height={92} rx={4} fill={lockPos > 0.96 ? '#EF4444' : '#64748B'} />

        {/* Sliding Rack Bar */}
        <g transform={`translate(${rackShiftX}, 0)`}>
          <rect x={-240} y={-24} width={495} height={48} rx={6} fill="url(#rackSteel)" stroke="#E2E8F0" strokeWidth={2} />
          {/* Gear teeth on rack */}
          {Array.from({length: 14}, (_, i) => (
            <rect key={`rt-${i}`} x={-180 + i * 24} y={-32} width={12} height={12} rx={2} fill="#CBD5E1" />
          ))}
          {/* Right End Piston hitting wall */}
          <rect x={238} y={-38} width={20} height={76} rx={4} fill={lockPos > 0.96 ? '#F59E0B' : '#38BDF8'} />
        </g>

        {/* Impact ring when jammed at wall */}
        {lockPos > 0.96 && (
          <circle cx={335} cy={0} r={34 + 6 * Math.sin((sampleFrame / fps) * 20)} fill="none" stroke="#EF4444" strokeWidth={4} opacity={0.75} />
        )}

        <text x={-130} y={88} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={21} fontWeight={800}>
          KREMAYER DİŞLİ & DAYAMA
        </text>
        <text x={255} y={88} textAnchor="middle" fill={lockPos > 0.96 ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          {lockPos > 0.96 ? '● SONA DAYANDI' : '● SERBEST PAY VAR'}
        </text>
      </g>

      {/* Bottom Instrument Cards (y=1045..1240) */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={barVal >= 95 ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          HAT BASINCI
        </text>
        <text x={26} y={114} fill={pressureColor} fontFamily={MONO} fontSize={58} fontWeight={900}>
          {barVal} BAR
        </text>
        <text x={26} y={172} fill={barVal >= 95 ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={20} fontWeight={700}>
          {barVal >= 95 ? '● TAHLİYE ZORLANIYOR' : '● NORMAL ÇALIŞMA'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          HİDROLİK YAĞ ISISI
        </text>
        <text x={26} y={114} fill={fluidTemp >= 120 ? '#FB923C' : '#38BDF8'} fontFamily={MONO} fontSize={58} fontWeight={900}>
          {fluidTemp}°C
        </text>
        <rect x={26} y={136} width={388} height={16} rx={8} fill="#1E293B" />
        <rect
          x={26}
          y={136}
          width={Math.max(20, Math.min(388, (fluidTemp / 150) * 388))}
          height={16}
          rx={8}
          fill={fluidTemp >= 120 ? '#EF4444' : '#38BDF8'}
        />
        <text x={26} y={180} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          HEDEF: 2 SN İÇİNDE GERİ BIRAK
        </text>
      </g>
    </svg>
  );
};
