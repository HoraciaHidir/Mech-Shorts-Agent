import React from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {lerp} from '../utils/loopTail';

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
  return interpolate(frame, [start, end], [from, to], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
}

const SANS = 'Inter, system-ui, -apple-system, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';

const CHAIN_LOOP_PATH =
  'M 412 615 A 54 54 0 0 1 520 615 L 542 865 L 496 1125 A 48 48 0 0 1 402 1125 L 412 870 Z';

export const BmwN47RearChainScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const fWear = sceneStart(episode, 'rear_chain_heat', 5.0, fps);
  const fSnap = sceneStart(episode, 'chain_snap_fault', 12.2, fps);

  // State Lock: once chain stretches and guide/chain snaps, NEVER revert to healthy state at closing
  const wear =
    frame < fWear
      ? 0.2
      : frame < fSnap
        ? lerp(0.2, 1.0, ss(frame, fWear, fWear + 48, 0, 1))
        : 1.0;

  const snap =
    frame < fSnap - 14
      ? 0.0
      : frame < fSnap + 22
        ? lerp(0.0, 1.0, ss(frame, fSnap - 14, fSnap + 22, 0, 1))
        : 1.0;

  // Monotonically decelerate engine crank & camshaft to dead-stop collision after chain snap
  const decelStart = fSnap + 28;
  const decelEnd = fSnap + 78;
  const crankDeg =
    overrideFrame !== undefined || frame <= decelStart
      ? (frame * 240) / fps
      : (decelStart * 240) / fps +
        (1 - Math.pow(1 - ss(frame, decelStart, decelEnd, 0, 1), 2)) * 95;
  const camDeg = crankDeg * 0.5;

  const isSnapped = snap >= 0.45;
  const isWorn = wear >= 0.55;
  const isSeized = overrideFrame === undefined && frame >= decelEnd;
  const pulse = 0.5 + 0.5 * Math.cos(frame * 0.28);

  // Valve vs piston collision geometry above camshaft (y=360..540)
  const phaseRad = (crankDeg * Math.PI) / 180;
  const pistonOffset = isSnapped ? -26 : Math.sin(phaseRad) * 26;
  const pistonTopY = 445 + pistonOffset;
  const valveDrop = isSnapped ? 36 : Math.max(0, -Math.sin(phaseRad * 0.5)) * 28;

  // Vibrating slack chain wobble during wear phase before snapping
  const chainRattleX = isWorn && !isSnapped ? Math.sin(frame * 1.4) * 6.5 : 0;

  // Guide debris fragments flying when plastic rail & tensioner shatter
  const debrisPieces = Array.from({length: 14}, (_, i) => {
    const cycle = (frame * 0.04 + i * 0.16) % 1;
    const ang = (-165 + i * 26) * (Math.PI / 180);
    const dist = lerp(8, 120, cycle) * snap;
    return {
      x: 528 + Math.cos(ang) * dist,
      y: 945 + Math.sin(ang) * dist * 0.78 + cycle * cycle * 45 * snap,
      r: 5 + (i % 3) * 2.5,
      rot: i * 48 + frame * 4,
      op: snap * (1 - cycle * 0.8),
    };
  });

  const renderGearTeeth = (
    cx: number,
    cy: number,
    rOuter: number,
    teeth: number,
    rotDeg: number,
    color: string,
  ) =>
    Array.from({length: teeth}, (_, i) => {
      const a = ((rotDeg + i * (360 / teeth)) * Math.PI) / 180;
      const x1 = cx + Math.cos(a) * (rOuter - 12);
      const y1 = cy + Math.sin(a) * (rOuter - 12);
      const x2 = cx + Math.cos(a) * (rOuter + 10);
      const y2 = cy + Math.sin(a) * (rOuter + 10);
      return (
        <line
          key={`${cx}-${i}`}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={color}
          strokeWidth={9}
          strokeLinecap="butt"
        />
      );
    });

  return (
    <svg
      width={1080}
      height={1920}
      viewBox="0 0 1080 1920"
      style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}
    >
      {/* Full-Height BMW N47 Engine & Rear Bellhousing Cutaway (right<=885 preserves >=18% Shorts UI safe area) */}
      <path
        d="M 105 340 Q 105 290 160 290 L 820 290 Q 885 290 885 340 L 885 1265 Q 885 1315 835 1335 L 810 1555 Q 800 1605 745 1605 L 245 1605 Q 190 1605 180 1555 L 155 1335 Q 105 1315 105 1265 Z"
        fill="#0B1018"
        fillOpacity={0.95}
        stroke={isSnapped ? '#FF2A2A' : '#334155'}
        strokeWidth={7}
      />

      {/* Upper Cylinder Head & Piston Clash Chamber (y=325..555) */}
      <rect
        x={335}
        y={325}
        width={518}
        height={230}
        rx={22}
        fill="#0F1724"
        stroke={isSnapped ? '#FF2A2A' : '#1E293B'}
        strokeWidth={5}
      />

      {/* Left Rear Transmission Bellhousing Wall ("ŞANZIMAN" attached directly against rear chain!) */}
      <path
        d="M 135 585 L 330 585 L 330 1275 L 180 1275 Q 135 1265 135 1220 Z"
        fill="#131B29"
        stroke="#334155"
        strokeWidth={5}
      />
      <text x={232} y={760} textAnchor="middle" fill="#94A3B8" fontFamily={SANS} fontSize={25} fontWeight={900}>
        ŞANZIMAN
      </text>
      <text x={232} y={794} textAnchor="middle" fill="#64748B" fontFamily={MONO} fontSize={20} fontWeight={800}>
        ARKA DUVAR
      </text>

      {/* Rear Timing Chain Enclosure Right of Bellhousing */}
      <path
        d="M 342 585 L 852 585 L 852 1235 Q 852 1270 812 1275 L 342 1275 Z"
        fill="#0F1724"
        stroke={isSnapped ? '#7F1D1D' : '#1E293B'}
        strokeWidth={5}
      />

      {/* === PISTON + SUPAP ÇAKIŞMA ODASI (y=340..540) === */}
      <g>
        {/* Cylinder Bore */}
        <rect x={402} y={345} width={145} height={195} rx={10} fill="#070A0F" stroke="#334155" strokeWidth={4} />
        {/* Intake & Exhaust Valves Dropping Into Chamber */}
        {[438, 508].map((vx, idx) => (
          <g key={`v-${idx}`} transform={`translate(0, ${valveDrop})`}>
            <line x1={vx} y1={328} x2={vx} y2={382} stroke={isSnapped ? '#FF2A2A' : '#E2E8F0'} strokeWidth={9} />
            <line
              x1={vx - 20}
              y1={382}
              x2={vx + 20}
              y2={382}
              stroke={isSnapped ? '#FF2A2A' : '#E2E8F0'}
              strokeWidth={10}
              strokeLinecap="round"
            />
          </g>
        ))}
        {/* Piston Crown (collides violently upward against valve when snapped!) */}
        <rect
          x={412}
          y={pistonTopY}
          width={125}
          height={64}
          rx={8}
          fill={isSnapped ? '#7F1D1D' : '#334155'}
          stroke={isSnapped ? '#FF2A2A' : '#CBD5E1'}
          strokeWidth={5}
        />
        {/* Valve Collision Flash Spark */}
        {isSnapped && (
          <circle cx={474} cy={422} r={24 + pulse * 10} fill="#FF2A2A" fillOpacity={0.35 + pulse * 0.45} />
        )}
        <text x={700} y={452} textAnchor="middle" fill={isSnapped ? '#FFD600' : '#CBD5E1'} fontFamily={SANS} fontSize={26} fontWeight={900}>
          {isSnapped ? 'PİSTON SUPABA' : 'ÜST KAPAK'}
        </text>
        <text x={700} y={488} textAnchor="middle" fill={isSnapped ? '#FF2A2A' : '#64748B'} fontFamily={SANS} fontSize={26} fontWeight={900}>
          {isSnapped ? 'ÇAKILDI!' : '2.0 DİZEL'}
        </text>
      </g>

      {/* === FLYWHEEL / BELLHOUSING INTERFACE AT REAR === */}
      <circle
        cx={342}
        cy={1125}
        r={96}
        fill="none"
        stroke="#475569"
        strokeWidth={16}
        strokeDasharray="18 14"
        transform={`rotate(${crankDeg} 342 1125)`}
      />

      {/* === REAR TIMING CHAIN LOOP & SPROCKETS === */}
      {/* Plastic Chain Guide Rail & Hydraulic Tensioner (Right Side of Chain) */}
      <g>
        {!isSnapped ? (
          <path
            d="M 548 670 Q 576 880 536 1055"
            fill="none"
            stroke={isWorn ? '#FF2A2A' : '#FFB800'}
            strokeWidth={18}
            strokeLinecap="round"
          />
        ) : (
          <g>
            {/* Shattered Plastic Guide Rail Top & Bottom Halves */}
            <path d="M 548 670 L 568 825" fill="none" stroke="#FF2A2A" strokeWidth={18} strokeLinecap="round" />
            <path d="M 554 965 L 536 1065" fill="none" stroke="#FF2A2A" strokeWidth={18} strokeLinecap="round" />
          </g>
        )}
        {/* Tensioner Plunger Body */}
        <rect
          x={570}
          y={850}
          width={58}
          height={34}
          rx={6}
          fill="#1E293B"
          stroke={isWorn || isSnapped ? '#FF2A2A' : '#FFB800'}
          strokeWidth={5}
        />
      </g>

      {/* Thin 8mm Rear Timing Chain Track */}
      <path
        d={CHAIN_LOOP_PATH}
        fill="none"
        stroke="#05070A"
        strokeWidth={22}
        strokeLinejoin="round"
        transform={`translate(${chainRattleX}, 0)`}
      />
      {!isSnapped ? (
        <path
          d={CHAIN_LOOP_PATH}
          fill="none"
          stroke={isWorn ? '#FF2A2A' : '#FFB800'}
          strokeWidth={11}
          strokeDasharray="14 10"
          strokeDashoffset={-(crankDeg * 2.4)}
          strokeLinejoin="round"
          transform={`translate(${chainRattleX}, 0)`}
        />
      ) : (
        <g>
          {/* Snapped Broken Ends Hanging Loose Inside Rear Housing */}
          <path
            d="M 412 615 A 54 54 0 0 1 520 615 L 536 815"
            fill="none"
            stroke="#FF2A2A"
            strokeWidth={11}
            strokeDasharray="14 10"
            strokeLinejoin="round"
          />
          <path
            d="M 538 995 L 496 1125 A 48 48 0 0 1 402 1125 L 412 870"
            fill="none"
            stroke="#FF2A2A"
            strokeWidth={11}
            strokeDasharray="14 10"
            strokeLinejoin="round"
          />
          <path
            d="M 498 860 L 542 880 L 520 912 L 566 932"
            fill="none"
            stroke="#FFD600"
            strokeWidth={6}
            strokeLinecap="round"
          />
        </g>
      )}

      {/* Top Camshaft Sprocket (cx=466, cy=615) */}
      <g>
        {renderGearTeeth(466, 615, 56, 16, camDeg, '#CBD5E1')}
        <circle cx={466} cy={615} r={46} fill="#1E293B" stroke="#E2E8F0" strokeWidth={6} />
        <circle cx={466} cy={615} r={18} fill={isSnapped ? '#FF2A2A' : '#FFB800'} />
      </g>

      {/* Middle High-Pressure Pump Sprocket (cx=506, cy=865) */}
      <g>
        {renderGearTeeth(506, 865, 44, 14, camDeg * 1.4, '#CBD5E1')}
        <circle cx={506} cy={865} r={36} fill="#1E293B" stroke="#94A3B8" strokeWidth={5} />
        <circle cx={506} cy={865} r={14} fill={isWorn || isSnapped ? '#FF2A2A' : '#FFB800'} />
      </g>

      {/* Bottom Crankshaft Rear Drive Sprocket (cx=448, cy=1125) */}
      <g>
        {renderGearTeeth(448, 1125, 52, 14, crankDeg, '#FFB800')}
        <circle cx={448} cy={1125} r={42} fill="#1E293B" stroke="#F8FAFC" strokeWidth={6} />
        <circle cx={448} cy={1125} r={18} fill={isSnapped ? '#FF2A2A' : '#FFB800'} />
      </g>

      {/* Debris Burst Particles On Chain Snap */}
      {snap > 0.08 &&
        debrisPieces.map((d, idx) => (
          <rect
            key={`deb-${idx}`}
            x={d.x - d.r}
            y={d.y - d.r * 0.5}
            width={d.r * 2}
            height={d.r}
            rx={2}
            transform={`rotate(${d.rot} ${d.x} ${d.y})`}
            fill={idx % 2 === 0 ? '#FF2A2A' : '#FFB800'}
            fillOpacity={d.op}
          />
        ))}

      {/* Pattern-Interrupt Target Reticle Locked Straight On Rear Timing Chain Tensioner */}
      <circle
        cx={528}
        cy={905}
        r={58 + pulse * 14}
        fill="none"
        stroke="#FF2A2A"
        strokeWidth={6}
        strokeOpacity={0.45 + 0.55 * pulse}
      />

      {/* Pointer Badge Highlighting Rear Chain Position (Left Safe Position) */}
      <line x1={372} y1={1175} x2={472} y2={955} stroke="#FF2A2A" strokeWidth={6} strokeLinecap="round" />
      <g transform="translate(148, 1165)">
        <rect x={0} y={0} width={242} height={68} rx={14} fill="#3A060B" stroke="#FF2A2A" strokeWidth={5} />
        <text x={121} y={45} textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize={30} fontWeight={900}>
          ARKA ZİNCİR
        </text>
      </g>

      {/* High-Contrast Chain Status Alarm Gauge (x=595..815 guarantees >=16.9% right safe margin even at 1.3x zoom!) */}
      <g transform="translate(595, 1045)">
        <rect
          x={0}
          y={0}
          width={220}
          height={138}
          rx={20}
          fill={isSnapped ? '#3B070C' : '#0B1320'}
          stroke={isSnapped ? '#FF2A2A' : '#FFB800'}
          strokeWidth={6}
        />
        <text
          x={110}
          y={66}
          textAnchor="middle"
          fill={isSnapped ? '#FFD600' : '#FFB800'}
          fontFamily={MONO}
          fontSize={isSnapped ? 44 : 38}
          fontWeight={900}
        >
          {isSnapped ? 'KOPUK!' : isWorn ? 'ŞAKIRTI!' : '8 MM'}
        </text>
        <text
          x={110}
          y={112}
          textAnchor="middle"
          fill={isSnapped ? '#FFFFFF' : '#FFB800'}
          fontFamily={SANS}
          fontSize={22}
          fontWeight={900}
        >
          {isSnapped || isSeized ? 'MOTOR KİLİTLİ!' : 'ARKA ZİNCİR'}
        </text>
      </g>
    </svg>
  );
};
