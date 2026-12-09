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

export const DsgDq200MechatronicScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const fHeat = sceneStart(episode, 'dry_clutch_heat', 5.0, fps);
  const fFault = sceneStart(episode, 'tube_crack_fault', 13.0, fps);

  // State Lock: once half-clutch overheats and accumulator tube fractures, NEVER revert to healthy 60 BAR
  const heat =
    frame < fHeat
      ? 0.2
      : frame < fFault
        ? lerp(0.2, 1.0, ss(frame, fHeat, fHeat + 48, 0, 1))
        : 1.0;

  const crack =
    frame < fFault - 18
      ? 0.0
      : frame < fFault + 24
        ? lerp(0.0, 1.0, ss(frame, fFault - 18, fFault + 24, 0, 1))
        : 1.0;

  // Monotonically decelerate dual-clutch flywheel & pump to seized dead-stop (State Lock, zero backward jitter)
  const decelStart = fFault + 45;
  const decelEnd = fFault + 110;
  const clutchDeg =
    overrideFrame !== undefined || frame <= decelStart
      ? (frame * 210) / fps
      : (decelStart * 210) / fps +
        (1 - Math.pow(1 - ss(frame, decelStart, decelEnd, 0, 1), 2)) * 95;

  const pumpDeg =
    overrideFrame !== undefined || frame <= fFault + 20
      ? (frame * 360) / fps
      : ((fFault + 20) * 360) / fps +
        (1 - Math.pow(1 - ss(frame, fFault + 20, fFault + 65, 0, 1), 2)) * 60;

  const isCracked = crack >= 0.45;
  const isHotClutch = heat >= 0.55;
  const isSeized = overrideFrame === undefined && frame >= decelEnd;
  const pulse = 0.5 + 0.5 * Math.cos(frame * 0.28);
  const pressureBar = Math.max(0, lerp(60, 0, crack));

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
      const x1 = cx + Math.cos(a) * (rOuter - 16);
      const y1 = cy + Math.sin(a) * (rOuter - 16);
      const x2 = cx + Math.cos(a) * (rOuter + 14);
      const y2 = cy + Math.sin(a) * (rOuter + 14);
      return (
        <line
          key={`${cx}-${i}`}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={color}
          strokeWidth={11}
          strokeLinecap="butt"
        />
      );
    });

  // Hydraulic ATF burst particles escaping cracked accumulator neck when tube fractures
  const sprayDrops = Array.from({length: 14}, (_, i) => {
    const cycle = (frame * 0.045 + i * 0.14) % 1;
    const angle = (-155 + i * 24) * (Math.PI / 180);
    const dist = lerp(10, 125, cycle) * crack;
    return {
      x: 455 + Math.cos(angle) * dist,
      y: 1112 + Math.sin(angle) * dist * 0.72 + cycle * cycle * 38 * crack,
      r: 5 + (i % 3) * 2.5,
      op: crack * (1 - cycle * 0.85),
    };
  });

  const clutchHeatColor = isCracked ? '#FF2A2A' : isHotClutch ? '#FF5E1A' : '#FFB800';
  const fluidColor = isCracked ? '#FF2A2A' : '#FFB800';

  return (
    <svg
      width={1080}
      height={1920}
      viewBox="0 0 1080 1920"
      style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}
    >
      {/* Full-Height DQ200 Transmission & Mechatronic Housing (right<=895px preserves >=17% YouTube UI safe margin) */}
      <path
        d="M 100 345 Q 100 295 155 295 L 835 295 Q 895 295 895 345 L 895 1265 Q 895 1315 845 1335 L 820 1555 Q 810 1605 755 1605 L 240 1605 Q 185 1605 175 1555 L 150 1335 Q 100 1315 100 1265 Z"
        fill="#0B1018"
        fillOpacity={0.95}
        stroke={isCracked ? '#FF2A2A' : '#334155'}
        strokeWidth={7}
      />

      {/* Upper Dry Dual-Clutch Cavity Backing */}
      <rect
        x={132}
        y={330}
        width={732}
        height={450}
        rx={28}
        fill="#0F1724"
        stroke="#1E293B"
        strokeWidth={4}
      />

      {/* Lower Mechatronic Valve Body & Hydraulic Accumulator Sump */}
      <path
        d="M 132 805 L 864 805 L 864 1245 Q 864 1282 820 1290 L 176 1290 Q 132 1282 132 1245 Z"
        fill="#0F1724"
        stroke={isCracked ? '#7F1D1D' : '#1E293B'}
        strokeWidth={5}
      />

      {/* === UPPER CUTAWAY: K1 / K2 DRY DUAL-CLUTCH PACK (cx=498, cy=555) === */}
      <g>
        {/* Thermal Friction Halo during stop-and-go half-clutch slip */}
        <circle
          cx={498}
          cy={555}
          r={196 + heat * 16}
          fill={clutchHeatColor}
          fillOpacity={0.08 + heat * 0.16 + (isHotClutch ? pulse * 0.08 : 0)}
        />
        {renderGearTeeth(498, 555, 198, 24, clutchDeg, '#CBD5E1')}
        <circle cx={498} cy={555} r={184} fill="#172030" stroke="#E2E8F0" strokeWidth={7} />

        {/* K1 Outer Dry Friction Ring */}
        <circle
          cx={498}
          cy={555}
          r={148}
          fill="none"
          stroke={clutchHeatColor}
          strokeWidth={24}
          strokeDasharray="38 14"
          transform={`rotate(${clutchDeg} 498 555)`}
        />

        {/* K2 Inner Friction Plate & Diaphragm Ribs */}
        <circle
          cx={498}
          cy={555}
          r={104}
          fill="#0B111B"
          stroke={isHotClutch ? '#FF2A2A' : '#64748B'}
          strokeWidth={8}
        />
        <g transform={`rotate(${clutchDeg * 1.15} 498 555)`}>
          {[0, 60, 120, 180, 240, 300].map((a) => {
            const rad = (a * Math.PI) / 180;
            return (
              <line
                key={`cl-${a}`}
                x1={498 + Math.cos(rad) * 34}
                y1={555 + Math.sin(rad) * 34}
                x2={498 + Math.cos(rad) * 92}
                y2={555 + Math.sin(rad) * 92}
                stroke={isHotClutch ? '#FFB800' : '#94A3B8'}
                strokeWidth={12}
                strokeLinecap="round"
              />
            );
          })}
          <circle
            cx={498}
            cy={555}
            r={34}
            fill={isCracked ? '#FF2A2A' : '#FFB800'}
            stroke="#070A0F"
            strokeWidth={6}
          />
        </g>

        {/* Seized Transmission Indicator Badge When Stopped */}
        {isSeized && (
          <g transform="translate(595, 360)">
            <rect x={0} y={0} width={240} height={58} rx={12} fill="#3A060B" stroke="#FF2A2A" strokeWidth={5} />
            <text x={120} y={39} textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize={27} fontWeight={900}>
              VİTES KİLİTLİ!
            </text>
          </g>
        )}
      </g>

      {/* Bold Left Label on Dry Clutch Pack */}
      <g transform="translate(152, 700)">
        <rect
          x={0}
          y={0}
          width={265}
          height={62}
          rx={14}
          fill={isHotClutch ? '#3B1106' : '#1E293B'}
          stroke={isHotClutch ? '#FFB800' : '#64748B'}
          strokeWidth={5}
        />
        <text x={132.5} y={41} textAnchor="middle" fill="#FFB800" fontFamily={SANS} fontSize={28} fontWeight={900}>
          KURU KAVRAMA
        </text>
      </g>

      {/* === LOWER CUTAWAY: MECHATRONIC PUMP + 60 BAR HYDRAULIC ACCUMULATOR TUBE === */}
      {/* Pressurized Hydraulic Channel Connecting Pump (250,960) -> Accumulator Neck (455,1120) -> Clutch Actuators */}
      <path
        d="M 250 960 L 250 1168 L 455 1168 L 455 1110"
        fill="none"
        stroke="#05070A"
        strokeWidth={34}
        strokeLinejoin="round"
      />
      <path
        d="M 250 960 L 250 1168 L 455 1168 L 455 1110"
        fill="none"
        stroke={fluidColor}
        strokeWidth={20}
        strokeDasharray="18 14"
        strokeDashoffset={isCracked ? 0 : -(frame * 3.5)}
        strokeOpacity={isCracked ? 0.55 + 0.35 * pulse : 0.92}
        strokeLinejoin="round"
      />

      {/* Actuator Feed Line Rising To K1/K2 Fork */}
      <path
        d="M 455 1168 L 575 1168 L 575 780"
        fill="none"
        stroke="#05070A"
        strokeWidth={28}
        strokeLinejoin="round"
      />
      <path
        d="M 455 1168 L 575 1168 L 575 780"
        fill="none"
        stroke={fluidColor}
        strokeWidth={14}
        strokeOpacity={isCracked ? 0.35 : 0.85}
        strokeLinejoin="round"
      />

      {/* Electric Mechatronic Hydraulic Pump Assembly (cx=250, cy=955) */}
      <g>
        <circle
          cx={250}
          cy={955}
          r={78}
          fill="#182232"
          stroke={isCracked ? '#FF2A2A' : '#FFB800'}
          strokeWidth={7}
        />
        <g transform={`rotate(${pumpDeg} 250 955)`}>
          {[0, 72, 144, 216, 288].map((a) => {
            const rad = (a * Math.PI) / 180;
            return (
              <line
                key={`imp-${a}`}
                x1={250}
                y1={955}
                x2={250 + Math.cos(rad) * 56}
                y2={955 + Math.sin(rad) * 56}
                stroke={isCracked ? '#EF4444' : '#FFB800'}
                strokeWidth={12}
                strokeLinecap="round"
              />
            );
          })}
          <circle cx={250} cy={955} r={20} fill="#E2E8F0" stroke="#070A0F" strokeWidth={5} />
        </g>
        <text x={250} y={858} textAnchor="middle" fill="#CBD5E1" fontFamily={SANS} fontSize={22} fontWeight={900}>
          POMPA
        </text>
      </g>

      {/* Cast Mechatronic Housing Flange Base Under Accumulator Neck */}
      <rect
        x={382}
        y={1126}
        width={146}
        height={64}
        rx={12}
        fill="#1E293B"
        stroke={isCracked ? '#FF2A2A' : '#94A3B8'}
        strokeWidth={6}
      />

      {/* Steel 60 BAR Hydraulic Accumulator Pressure Tube (cx=455, y=848..1128) */}
      <g>
        {/* Cylindrical Steel Dome & Tube Body */}
        <path
          d="M 405 918 A 50 50 0 0 1 505 918 L 505 1094 L 405 1094 Z"
          fill={isCracked ? '#2E1117' : '#293548'}
          stroke={isCracked ? '#FF2A2A' : '#FFB800'}
          strokeWidth={7}
        />
        {/* Nitrogen Blister + Pressurized ATF Chamber Level Indicator Inside Tube */}
        <path
          d="M 416 922 A 39 39 0 0 1 494 922 L 494 985 L 416 985 Z"
          fill="#0F172A"
          stroke="#475569"
          strokeWidth={3}
        />
        <rect
          x={416}
          y={990}
          width={78}
          height={96}
          fill={isCracked ? '#7F1D1D' : '#FFB800'}
          fillOpacity={isCracked ? 0.35 : 0.85}
        />
        {/* Threaded Steel Neck (Exact Chronic Failure Zone) */}
        <rect
          x={428}
          y={1094}
          width={54}
          height={34}
          rx={4}
          fill="#475569"
          stroke={isCracked ? '#FF2A2A' : '#E2E8F0'}
          strokeWidth={5}
        />
      </g>

      {/* Jagged Red Crack Line & Fluid Leak Burst Across Accumulator Neck */}
      {crack > 0.08 && (
        <g>
          <path
            d="M 398 1102 L 432 1114 L 452 1096 L 478 1118 L 512 1104"
            fill="none"
            stroke="#FF2A2A"
            strokeWidth={9}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M 410 1106 L 444 1116 L 468 1101 L 498 1114"
            fill="none"
            stroke="#FFD600"
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {sprayDrops.map((d, idx) => (
            <circle
              key={`drop-${idx}`}
              cx={d.x}
              cy={d.y}
              r={d.r}
              fill={idx % 2 === 0 ? '#FF2A2A' : '#FFB800'}
              fillOpacity={d.op}
            />
          ))}
        </g>
      )}

      {/* Pattern-Interrupt Target Ring Focused Straight On Accumulator Neck */}
      <circle
        cx={455}
        cy={1110}
        r={54 + pulse * 14}
        fill="none"
        stroke="#FF2A2A"
        strokeWidth={6}
        strokeOpacity={0.45 + 0.55 * pulse}
      />

      {/* Pointer Badge For 60 BAR Tube (Visible Immediately at Frame 0) */}
      <line x1={358} y1={1152} x2={418} y2={1116} stroke="#FF2A2A" strokeWidth={6} strokeLinecap="round" />
      <g transform="translate(142, 1185)">
        <rect x={0} y={0} width={235} height={68} rx={14} fill="#3A060B" stroke="#FF2A2A" strokeWidth={5} />
        <text x={117.5} y={45} textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize={30} fontWeight={900}>
          60 BAR TÜP
        </text>
      </g>

      {/* Single Giant High-Contrast Hydraulic Pressure Alarm Gauge (right=865 <= 895, >=19.9% UI safe area) */}
      <g transform="translate(615, 1045)">
        <rect
          x={0}
          y={0}
          width={245}
          height={138}
          rx={20}
          fill={isCracked ? '#3B070C' : '#0B1320'}
          stroke={isCracked ? '#FF2A2A' : '#FFB800'}
          strokeWidth={6}
        />
        <text
          x={122.5}
          y={66}
          textAnchor="middle"
          fill={isCracked ? '#FFD600' : '#FFB800'}
          fontFamily={MONO}
          fontSize={48}
          fontWeight={900}
        >
          {Math.round(pressureBar)} BAR
        </text>
        <text
          x={122.5}
          y={112}
          textAnchor="middle"
          fill={isCracked ? '#FFFFFF' : '#FFB800'}
          fontFamily={SANS}
          fontSize={24}
          fontWeight={900}
        >
          {isCracked ? 'TÜP ÇATLADI!' : 'MEKATRONİK'}
        </text>
      </g>
    </svg>
  );
};
