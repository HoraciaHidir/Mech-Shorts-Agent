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

export const DualMassFlywheelScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fSprings = sceneStart(episode, 'arc_springs', 4.5, fps);
  const fWear = sceneStart(episode, 'spring_wear', 11.2, fps);
  const fDecision = sceneStart(episode, 'decision', 17.8, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Wear & free-play progression: 0 = healthy damped arc springs, 1 = dry grease + loose metal clash
  const wearAt = (f: number): number => {
    if (f < fSprings) return 0.25;
    if (f < fWear) return lerp(0.25, 0.0, ss(f, fSprings, fSprings + 24, 0, 1));
    if (f < fDecision) return lerp(0.0, 1.0, ss(f, fWear, fWear + 28, 0, 1));
    return lerp(1.0, 0.25, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const wear = loopTail.isInTail ? lerp(wearAt(sampleFrame), wearAt(0), loopTail.ease) : wearAt(sampleFrame);
  const clashing = wear >= 0.55;
  const dampingHealthy = wear <= 0.15;

  // Primary ring rotates smoothly; secondary hub smoothly trails by damped spring lag or slams with backlash rattle
  const rawBaseDeg = (sampleFrame * 180) / fps;
  const baseDeg = loopTail.isInTail
    ? lerp(rawBaseDeg, nearestCongruentAngle(rawBaseDeg, 0, 180), loopTail.ease)
    : rawBaseDeg;

  const crankPulseDeg = Math.sin((sampleFrame / fps) * 14) * (clashing ? 11 : 6) * (1 - loopTail.ease);
  const primaryDeg = baseDeg + crankPulseDeg;

  const secondaryLag = clashing
    ? Math.sin((sampleFrame / fps) * 28) * 16 * (1 - loopTail.ease)
    : Math.sin((sampleFrame / fps) * 14 - 0.6) * 3.5 * (1 - loopTail.ease);
  const secondaryDeg = baseDeg + secondaryLag;

  const ringTeeth = Array.from({length: 24}, (_, i) => {
    const a = ((primaryDeg + i * 15) * Math.PI) / 180;
    return {
      x1: Math.cos(a) * 160,
      y1: Math.sin(a) * 160,
      x2: Math.cos(a) * 172,
      y2: Math.sin(a) * 172,
    };
  });

  // Two opposing curved arc springs inside the flywheel raceway (compression responds to angular delta)
  const springStretch = Math.max(0.58, 1 - wear * 0.34);
  const arcSpringPath = (startAngleDeg: number, spanDeg: number, radius: number): string => {
    const pts: string[] = [];
    const coils = 11;
    for (let i = 0; i <= coils; i++) {
      const frac = i / coils;
      const a = ((primaryDeg + startAngleDeg + frac * spanDeg * springStretch) * Math.PI) / 180;
      const rOff = i === 0 || i === coils ? 0 : i % 2 === 0 ? 11 : -11;
      const r = radius + rOff;
      pts.push(`${i === 0 ? 'M' : 'L'} ${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`);
    }
    return pts.join(' ');
  };

  // Contact lugs between primary and secondary masses
  const clashSparkActive = clashing && Math.abs(Math.sin((sampleFrame / fps) * 28)) > 0.72;
  const springPlayDeg = Math.round(lerp(8, 38, wear));
  const shaftRattlePx = clashing ? Math.sin((sampleFrame / fps) * 34) * 5.5 * (1 - loopTail.ease) : 0;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      <text x={540} y={448} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
        ÇİFT KÜTLELİ VOLANT YAYLI SÖNÜMLEME ANALİZİ
      </text>

      {/* Left: Cutaway Dual-Mass Flywheel Rotor + Arc Springs */}
      <g transform="translate(365, 745)">
        <rect
          x={-275}
          y={-225}
          width={550}
          height={445}
          rx={24}
          fill="#0F172A"
          stroke={clashing ? '#EF4444' : dampingHealthy ? '#34D399' : '#38BDF8'}
          strokeWidth={4}
        />

        {/* Flywheel assembly centered at (0, -2) */}
        <g transform="translate(0, -2)">
          {/* Outer starter ring gear + Primary mass */}
          <circle cx={0} cy={0} r={162} fill="#1E293B" stroke="#64748B" strokeWidth={5} />
          {ringTeeth.map((t, idx) => (
            <line
              key={`tooth-${idx}`}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke="#94A3B8"
              strokeWidth={6}
              strokeLinecap="butt"
            />
          ))}

          {/* Grease-filled Arc Spring Raceway */}
          <circle
            cx={0}
            cy={0}
            r={120}
            fill="#0B111A"
            stroke={clashing ? '#7F1D1D' : '#0EA5E9'}
            strokeWidth={34}
            strokeOpacity={clashing ? 0.45 : 0.35}
          />

          {/* Curved Arc Springs seated cleanly between drive lugs (top 16..164 deg, bottom 196..344 deg) */}
          <path
            d={arcSpringPath(16, 148, 120)}
            fill="none"
            stroke={clashing ? '#EF4444' : '#34D399'}
            strokeWidth={8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={arcSpringPath(196, 148, 120)}
            fill="none"
            stroke={clashing ? '#EF4444' : '#34D399'}
            strokeWidth={8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Primary Mass Drive Stop Lugs (moving at primaryDeg) */}
          <g transform={`rotate(${primaryDeg})`}>
            <rect x={105} y={-14} width={28} height={28} rx={4} fill="#38BDF8" stroke="#E0F2FE" strokeWidth={2} />
            <rect x={-133} y={-14} width={28} height={28} rx={4} fill="#38BDF8" stroke="#E0F2FE" strokeWidth={2} />
          </g>

          {/* Secondary Mass (Clutch face hub moving at secondaryDeg with phase lag / rattle) */}
          <g transform={`rotate(${secondaryDeg})`}>
            {/* Secondary Flange Arms reaching spring pocket */}
            <rect x={-106} y={-11} width={44} height={22} rx={5} fill="#F59E0B" stroke="#FEF3C7" strokeWidth={2} />
            <rect x={62} y={-11} width={44} height={22} rx={5} fill="#F59E0B" stroke="#FEF3C7" strokeWidth={2} />
            <circle cx={0} cy={0} r={74} fill="#334155" stroke="#CBD5E1" strokeWidth={4} />
            <circle cx={0} cy={0} r={54} fill="none" stroke="#94A3B8" strokeWidth={2.5} strokeDasharray="10 6" />
            <circle cx={0} cy={0} r={22} fill={clashing ? '#EF4444' : '#38BDF8'} stroke="#0F172A" strokeWidth={3} />
          </g>

          {/* Metallic Clash Flash on Impact */}
          {clashSparkActive && (
            <g>
              <circle cx={116} cy={0} r={20} fill="#FCA5A5" fillOpacity={0.75} />
              <circle cx={-116} cy={0} r={20} fill="#FCA5A5" fillOpacity={0.75} />
              <text x={0} y={-122} textAnchor="middle" fill="#FEF08A" fontFamily={MONO} fontSize={22} fontWeight={900}>
                ⚡ TAK-TAK DARBE! ⚡
              </text>
            </g>
          )}
        </g>

        <text
          x={0}
          y={-188}
          textAnchor="middle"
          fill={clashing ? '#F87171' : '#34D399'}
          fontFamily={MONO}
          fontSize={21}
          fontWeight={900}
        >
          {clashing ? 'YAY ZAYIFLADI → METAL ÇARPIŞIR!' : '40° KAVİSLİ YAY TİTREŞİMİ EMER'}
        </text>
        <text
          x={0}
          y={192}
          textAnchor="middle"
          fill={clashing ? '#FCA5A5' : '#38BDF8'}
          fontFamily={MONO}
          fontSize={20}
          fontWeight={900}
        >
          {clashing ? 'GRES ERİDİ · SERBEST BOŞLUK ARTTI!' : 'MAVİ: KRANK KÜTLESİ · SARI: ŞANZIMAN KÜTLESİ'}
        </text>
      </g>

      {/* Right: Axial Force Transfer Schematic (Crank -> P1 -> Springs -> P2 -> Input Shaft) */}
      <g transform="translate(835, 745)">
        <rect
          x={-160}
          y={-225}
          width={320}
          height={445}
          rx={22}
          fill="#111827"
          stroke={clashing ? '#EF4444' : '#334155'}
          strokeWidth={3.5}
        />
        <text x={0} y={-186} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={19} fontWeight={800}>
          YANAL KESİT AKTARIMI
        </text>

        {/* Crankshaft Side (Left) */}
        <rect x={-125} y={-40 + crankPulseDeg * 0.4} width={62} height={80} rx={8} fill="#38BDF8" stroke="#E0F2FE" strokeWidth={2} />
        <text x={-94} y={-56} textAnchor="middle" fill="#38BDF8" fontFamily={MONO} fontSize={16} fontWeight={800}>
          KRANK
        </text>

        {/* Primary Mass Plate P1 */}
        <rect x={-55} y={-110} width={30} height={220} rx={6} fill="#475569" stroke="#38BDF8" strokeWidth={3} />
        <text x={-40} y={-122} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={16} fontWeight={800}>
          1. KÜTLE
        </text>

        {/* Internal Damper Springs Between Plates */}
        {[-65, 65].map((yPos, idx) => (
          <g key={`sp-${idx}`} transform={`translate(-15, ${yPos})`}>
            <rect
              x={0}
              y={-18}
              width={40}
              height={36}
              rx={6}
              fill={clashing ? '#7F1D1D' : '#065F46'}
              stroke={clashing ? '#EF4444' : '#34D399'}
              strokeWidth={2.5}
            />
            <line x1={6} y1={0} x2={34} y2={0} stroke={clashing ? '#FCA5A5' : '#6EE7B7'} strokeWidth={5} strokeDasharray="5 5" />
          </g>
        ))}

        {/* Secondary Mass Plate P2 (Shakes when clashing) */}
        <rect
          x={34 + shaftRattlePx * 0.5}
          y={-95}
          width={30}
          height={190}
          rx={6}
          fill="#475569"
          stroke={clashing ? '#EF4444' : '#F59E0B'}
          strokeWidth={3}
        />
        <text x={50} y={-112} textAnchor="middle" fill="#FBBF24" fontFamily={MONO} fontSize={16} fontWeight={800}>
          2. KÜTLE
        </text>

        {/* Transmission Input Shaft */}
        <rect
          x={70 + shaftRattlePx}
          y={-22 + shaftRattlePx * 0.6}
          width={62}
          height={44}
          rx={8}
          fill={clashing ? '#EF4444' : '#F59E0B'}
          stroke="#FEF3C7"
          strokeWidth={2}
        />
        <text x={108} y={-40} textAnchor="middle" fill={clashing ? '#FCA5A5' : '#FBBF24'} fontFamily={MONO} fontSize={15} fontWeight={800}>
          ŞANZIMAN
        </text>

        {/* Health Status Pill */}
        <rect
          x={-136}
          y={132}
          width={272}
          height={64}
          rx={12}
          fill={clashing ? '#7F1D1D' : '#064E3B'}
          stroke={clashing ? '#EF4444' : '#34D399'}
          strokeWidth={2.5}
        />
        <text x={0} y={170} textAnchor="middle" fill="#F8FAFC" fontFamily={MONO} fontSize={19} fontWeight={900}>
          {clashing ? '◀ KEÇE & MİL VURUR ▶' : 'DÜZGÜN SÖNÜMLEME'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect
          width={440}
          height={195}
          rx={18}
          fill="#111827"
          fillOpacity={0.92}
          stroke={clashing ? '#EF4444' : '#334155'}
          strokeWidth={2.5}
        />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          BOŞLUK & ESNEME PAYI
        </text>
        <text x={26} y={114} fill={clashing ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={44} fontWeight={900}>
          {clashing ? `${springPlayDeg}° VURUNTU!` : `${springPlayDeg}° YAYLI`}
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {clashing ? '● YAY YORULDU · METAL VURUR' : '● KAVİSLİ YAY DARBEYİ EMER'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          PRATİK ARIZA TEŞHİSİ
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={36} fontWeight={900}>
          STOPTA SARSINTI
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          ● DEBRİYAJA BASINCA AZALIR
        </text>
      </g>
    </svg>
  );
};
