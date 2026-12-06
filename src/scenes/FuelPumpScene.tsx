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

export const FuelPumpScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fSub = sceneStart(episode, 'submerged_cooling', 3.5, fps);
  const fDry = sceneStart(episode, 'dry_run_heat', 9.5, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Fuel level inside cutaway tank [0.10 .. 0.78]
  const fuelLevelAt = (f: number) => {
    if (f < fSub) return lerp(0.14, 0.72, ss(f, 0, fSub, 0, 1));
    if (f < fDry) return 0.72; // submerged cooling safe!
    if (f < fDecision) return lerp(0.72, 0.12, ss(f, fDry, fDry + 45, 0, 1)); // exposed to air!
    return lerp(0.12, 0.42, ss(f, fDecision, fDecision + 35, 0, 1)); // safe >= 1/4 tank
  };

  let rawImpellerDeg = 0;
  for (let k = 0; k < sampleFrame; k++) {
    rawImpellerDeg += 540 / fps;
  }
  const impellerDeg = loopTail.isInTail
    ? lerp(rawImpellerDeg, nearestCongruentAngle(rawImpellerDeg, 0, 60), loopTail.ease)
    : rawImpellerDeg;

  const fuelLevel = loopTail.isInTail ? lerp(fuelLevelAt(sampleFrame), fuelLevelAt(0), loopTail.ease) : fuelLevelAt(sampleFrame);
  const tankTop = 510;
  const tankBot = 950;
  const tankH = tankBot - tankTop;
  const liquidTop = tankBot - fuelLevel * tankH;
  const isOverheating = fuelLevel < 0.28;

  const coilTemp = Math.round(lerp(135, 42, Math.min(1, Math.max(0, (fuelLevel - 0.12) / 0.55))));
  const tankPct = Math.round(fuelLevel * 100);
  const coilColor = coilTemp >= 95 ? '#EF4444' : coilTemp >= 65 ? '#F59E0B' : '#38BDF8';

  const blades = Array.from({length: 6}, (_, i) => {
    const a = ((impellerDeg + i * 60) * Math.PI) / 180;
    return {x2: Math.cos(a) * 34, y2: Math.sin(a) * 34};
  });

  // Sediment specks at bottom of tank
  const specks = [
    {x: 360, y: 928},
    {x: 410, y: 936},
    {x: 470, y: 924},
    {x: 520, y: 934},
    {x: 615, y: 932},
    {x: 685, y: 926},
    {x: 730, y: 936},
  ];

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      <defs>
        <clipPath id="fuelTankClip">
          <rect x={230} y={tankTop} width={620} height={tankH} rx={28} />
        </clipPath>
        <linearGradient id="fuelLiquid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F59E0B" stopOpacity={0.75} />
          <stop offset="100%" stopColor="#B45309" stopOpacity={0.92} />
        </linearGradient>
      </defs>

      {/* Tank Outer Shell */}
      <rect x={225} y={tankTop - 5} width={630} height={tankH + 10} rx={32} fill="#0F172A" stroke="#64748B" strokeWidth={5} />

      {/* Fuel Liquid inside Tank */}
      <g clipPath="url(#fuelTankClip)">
        <rect x={230} y={liquidTop} width={620} height={tankBot - liquidTop} fill="url(#fuelLiquid)" />
        {/* Surface highlight line */}
        <line x1={230} y1={liquidTop} x2={850} y2={liquidTop} stroke="#FDE68A" strokeWidth={4} />
        {/* Quarter tank reference marker line */}
        <line x1={230} y1={tankBot - tankH * 0.25} x2={850} y2={tankBot - tankH * 0.25} stroke="#34D399" strokeWidth={2.5} strokeDasharray="10 8" />
        {/* Tank bottom sediment */}
        {specks.map((sp, i) => (
          <circle
            key={`sp-${i}`}
            cx={sp.x}
            cy={sp.y - (isOverheating ? Math.abs(Math.sin((sampleFrame / fps) * 4 + i)) * 26 : 0)}
            r={5}
            fill={isOverheating ? '#EF4444' : '#78350F'}
          />
        ))}
      </g>

      {/* Quarter Tank Label */}
      <text x={246} y={tankBot - tankH * 0.25 - 10} fill="#34D399" fontFamily={MONO} fontSize={18} fontWeight={800}>
        1/4 DEPO SINIRI
      </text>

      {/* Submersible Electric Fuel Pump Assembly in Center */}
      <g transform="translate(540, 745)">
        {/* Fuel pickup screen at base */}
        <rect x={-48} y={132} width={96} height={36} rx={6} fill="#334155" stroke="#94A3B8" strokeWidth={2.5} />
        {/* Pump cylindrical body */}
        <rect x={-64} y={-110} width={128} height={242} rx={18} fill="#1E293B" stroke={coilColor} strokeWidth={4} />
        {/* Copper armature / electric motor coils inside cutaway */}
        <rect x={-44} y={-85} width={88} height={110} rx={10} fill="#0F172A" stroke={coilColor} strokeWidth={2.5} />
        {Array.from({length: 5}, (_, i) => (
          <line key={`wc-${i}`} x1={-34} y1={-68 + i * 19} x2={34} y2={-68 + i * 19} stroke={coilColor} strokeWidth={5} strokeLinecap="round" />
        ))}
        {/* Rotating impeller turbine at bottom of pump */}
        <g transform="translate(0, 78)">
          <circle cx={0} cy={0} r={42} fill="#0F172A" stroke="#38BDF8" strokeWidth={3} />
          {blades.map((b, idx) => (
            <line key={`ib-${idx}`} x1={0} y1={0} x2={b.x2} y2={b.y2} stroke="#E2E8F0" strokeWidth={4.5} strokeLinecap="round" />
          ))}
        </g>
        {/* Heat glow if above fuel */}
        {isOverheating && (
          <circle cx={0} cy={-30} r={88} fill="#EF4444" opacity={0.18 + 0.08 * Math.sin((sampleFrame / fps) * 14)} />
        )}
      </g>

      {/* Label above Tank */}
      <text x={540} y={480} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={24} fontWeight={800}>
        DEPO İÇİ DALGIÇ YAKIT POMPASI
      </text>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={isOverheating ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          POMPA SARGI ISISI
        </text>
        <text x={26} y={114} fill={coilColor} fontFamily={MONO} fontSize={58} fontWeight={900}>
          {coilTemp}°C
        </text>
        <text x={26} y={172} fill={isOverheating ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={20} fontWeight={700}>
          {isOverheating ? '● YAKIT YOK! SÜRTÜNME ISISI' : '● SIVI YAKITLA SOĞUYOR'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          DEPO SEVİYESİ & DEVİR
        </text>
        <text x={26} y={114} fill={tankPct < 25 ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={54} fontWeight={900}>
          %{tankPct} • 8000
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {tankPct < 25 ? '● DİP TORTUSU ÇEKME RİSKİ' : '● ÇEYREK DEPO ÜSTÜ GÜVENLİ'}
        </text>
      </g>
    </svg>
  );
};
