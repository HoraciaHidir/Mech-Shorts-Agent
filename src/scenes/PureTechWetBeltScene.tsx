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
  return interpolate(frame, [start, end], [from, to], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
}

const SANS = 'Inter, system-ui, -apple-system, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';

interface BeltNode {
  x: number;
  y: number;
}

// Parametric closed belt loop wrapping Left Cam (310, 515), Right Cam (770, 515), Crank (540, 955)
const BELT_WAYPOINTS: BeltNode[] = (() => {
  const pts: BeltNode[] = [];
  // Left cam top arc (-185 deg -> -65 deg)
  for (let i = 0; i <= 14; i++) {
    const a = ((-185 + (i / 14) * 115) * Math.PI) / 180;
    pts.push({x: 310 + Math.cos(a) * 142, y: 515 + Math.sin(a) * 142});
  }
  // Top horizontal span across cams
  for (let i = 1; i <= 10; i++) {
    pts.push({x: lerp(346, 734, i / 10), y: 376});
  }
  // Right cam top-right arc (-70 deg -> +25 deg)
  for (let i = 0; i <= 12; i++) {
    const a = ((-70 + (i / 12) * 95) * Math.PI) / 180;
    pts.push({x: 770 + Math.cos(a) * 142, y: 515 + Math.sin(a) * 142});
  }
  // Right descending run down to crankshaft sprocket
  for (let i = 1; i <= 14; i++) {
    const t = i / 14;
    pts.push({x: lerp(898, 636, t), y: lerp(575, 955, t)});
  }
  // Submerged bottom crankshaft arc (0 deg -> 180 deg) inside hot amber oil sump
  for (let i = 0; i <= 16; i++) {
    const a = ((i / 16) * 180 * Math.PI) / 180;
    pts.push({x: 540 + Math.cos(a) * 98, y: 955 + Math.sin(a) * 98});
  }
  // Left ascending run back up to left cam
  for (let i = 1; i <= 14; i++) {
    const t = i / 14;
    pts.push({x: lerp(442, 182, t), y: lerp(955, 575, t)});
  }
  return pts;
})();

const BELT_CLOSED_PATH =
  BELT_WAYPOINTS.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ' Z';

export const PureTechWetBeltScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const fSwell = sceneStart(episode, 'wet_belt_swell', 4.5, fps);
  const fClog = sceneStart(episode, 'pickup_clog', 12.2, fps);
  const fCta = sceneStart(episode, 'comment_cta', 21.8, fps);

  // State Lock: once strainer clogs & belt degrades, NEVER snap back to healthy 3.8 BAR during closing question
  const swellAt = (f: number): number => {
    if (f < fSwell) return 0.25;
    if (f < fClog) return lerp(0.25, 1.0, ss(f, fSwell, fSwell + 42, 0, 1));
    return 1.0;
  };

  const clogAt = (f: number): number => {
    if (f < fClog - 24) return 0.0;
    if (f < fClog + 32) return lerp(0.0, 1.0, ss(f, fClog - 24, fClog + 32, 0, 1));
    return 1.0;
  };

  const swell = swellAt(frame);
  const clog = clogAt(frame);

  // Monotonically decelerate sprockets to a seized dead-stop after oil starvation (State Lock)
  const decelStart = fCta + 10;
  const decelEnd = fCta + 70;
  const crankDeg =
    overrideFrame !== undefined || frame <= decelStart
      ? (frame * 240) / fps
      : (decelStart * 240) / fps +
        (1 - Math.pow(1 - ss(frame, decelStart, decelEnd, 0, 1), 2)) * 120;
  const camDeg = crankDeg * 0.5;

  const isStarved = clog >= 0.55;
  const isCriticalBelt = swell >= 0.55;
  const pulse = 0.5 + 0.5 * Math.cos(frame * 0.28);
  const pressureBar = Math.max(0, lerp(3.8, 0.0, clog));

  const renderGearTeeth = (cx: number, cy: number, rOuter: number, teeth: number, rotDeg: number, color: string) =>
    Array.from({length: teeth}, (_, i) => {
      const a = ((rotDeg + i * (360 / teeth)) * Math.PI) / 180;
      const x1 = cx + Math.cos(a) * (rOuter - 18);
      const y1 = cy + Math.sin(a) * (rOuter - 18);
      const x2 = cx + Math.cos(a) * (rOuter + 12);
      const y2 = cy + Math.sin(a) * (rOuter + 12);
      return <line key={`${cx}-${i}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={11} strokeLinecap="butt" />;
    });

  // Shed rubber debris particles drifting from submerged wet belt (y=1010..1065) straight into pickup screen (y=1195)
  const debrisCount = Math.round(lerp(4, 22, swell));
  const debrisPieces = Array.from({length: debrisCount}, (_, i) => {
    const cycle = ((frame * 0.025 + i * 0.19) % 1);
    const startX = 455 + ((i * 37) % 170);
    const x = lerp(startX, 540 + ((i % 5) - 2) * 28, Math.min(1, cycle * 1.15));
    const y = lerp(1025, 1192 - (i % 3) * 10, cycle);
    return {x, y, r: 6 + (i % 4) * 2.5, rot: i * 42 + frame * 3};
  });

  // Belt thickness visually swells inside hot oil
  const beltStrokeW = lerp(34, 48, swell);
  const beltPulseRed = isCriticalBelt ? '#FF2A2A' : '#FFB800';
  const oilWaveOffset = Math.sin(frame * 0.14) * 7;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Fullscreen Cutaway Engine Timing Cover & Oil Pan Housing (y=285..1620 = ~70% screen height) */}
      <path
        d="M 105 335 Q 105 285 160 285 L 920 285 Q 975 285 975 335 L 975 1235 Q 975 1295 920 1315 L 895 1560 Q 885 1620 820 1620 L 260 1620 Q 195 1620 185 1560 L 160 1315 Q 105 1295 105 1235 Z"
        fill="#0B1018"
        fillOpacity={0.94}
        stroke={isStarved ? '#FF2A2A' : '#334155'}
        strokeWidth={7}
      />

      {/* Engine Block Inner Cutout Contrast Backing */}
      <path
        d="M 135 355 L 945 355 L 945 1225 Q 945 1272 890 1285 L 190 1285 Q 135 1272 135 1225 Z"
        fill="#0F1724"
        stroke="#1E293B"
        strokeWidth={4}
      />

      {/* 110°C Hot Amber Engine Oil Pool in Crankcase (Submerging Bottom Timing Belt & Strainer) */}
      <path
        d={`M 139 ${888 + oilWaveOffset} Q 340 ${874 - oilWaveOffset} 540 ${888 + oilWaveOffset} T 941 ${888 + oilWaveOffset} L 941 1225 Q 941 1270 888 1281 L 192 1281 Q 139 1270 139 1225 Z`}
        fill="#FFB800"
        fillOpacity={0.28}
        stroke="#FFB800"
        strokeWidth={6}
      />

      {/* Oil Feed Gallery Vertical Tube Rising to Engine Head (turns #FF2A2A dry alarm when 0 BAR) */}
      <rect
        x={516}
        y={1045}
        width={48}
        height={138}
        rx={8}
        fill={isStarved ? '#450A0A' : '#78350F'}
        stroke={isStarved ? '#FF2A2A' : '#FFB800'}
        strokeWidth={6}
      />
      <rect
        x={524}
        y={isStarved ? 1130 : 1052}
        width={32}
        height={isStarved ? 48 : 126}
        rx={4}
        fill={isStarved ? '#FF2A2A' : '#FFB800'}
        fillOpacity={isStarved ? 0.55 + 0.35 * pulse : 0.92}
      />

      {/* Giant Rubber Wet Timing Belt Path (Thicker & Glowing Red When Swelling/Degrading) */}
      <path
        d={BELT_CLOSED_PATH}
        fill="none"
        stroke="#05070A"
        strokeWidth={beltStrokeW + 12}
        strokeLinejoin="round"
      />
      <path
        d={BELT_CLOSED_PATH}
        fill="none"
        stroke={isCriticalBelt ? '#3F1418' : '#1F2937'}
        strokeWidth={beltStrokeW}
        strokeLinejoin="round"
      />
      {/* Animated Belt Ribs Travelling Kinematicaly Along Belt */}
      <path
        d={BELT_CLOSED_PATH}
        fill="none"
        stroke={beltPulseRed}
        strokeWidth={8}
        strokeDasharray="16 26"
        strokeDashoffset={-(crankDeg * 2.1)}
        strokeOpacity={isCriticalBelt ? 0.85 : 0.45}
        strokeLinejoin="round"
      />

      {/* Top Left Camshaft Sprocket (cx=310, cy=515, 2:1 speed) */}
      <g>
        {renderGearTeeth(310, 515, 130, 18, camDeg, '#CBD5E1')}
        <circle cx={310} cy={515} r={116} fill="#1E293B" stroke="#E2E8F0" strokeWidth={7} />
        <g transform={`rotate(${camDeg} 310 515)`}>
          {[0, 90, 180, 270].map((a) => {
            const rad = (a * Math.PI) / 180;
            return (
              <line
                key={`cl-${a}`}
                x1={310}
                y1={515}
                x2={310 + Math.cos(rad) * 86}
                y2={515 + Math.sin(rad) * 86}
                stroke="#64748B"
                strokeWidth={18}
                strokeLinecap="round"
              />
            );
          })}
          <circle cx={310} cy={515} r={34} fill="#FFB800" stroke="#070A0F" strokeWidth={5} />
        </g>
      </g>

      {/* Top Right Camshaft Sprocket (cx=770, cy=515, 2:1 speed) */}
      <g>
        {renderGearTeeth(770, 515, 130, 18, camDeg, '#CBD5E1')}
        <circle cx={770} cy={515} r={116} fill="#1E293B" stroke="#E2E8F0" strokeWidth={7} />
        <g transform={`rotate(${camDeg} 770 515)`}>
          {[0, 90, 180, 270].map((a) => {
            const rad = (a * Math.PI) / 180;
            return (
              <line
                key={`cr-${a}`}
                x1={770}
                y1={515}
                x2={770 + Math.cos(rad) * 86}
                y2={515 + Math.sin(rad) * 86}
                stroke="#64748B"
                strokeWidth={18}
                strokeLinecap="round"
              />
            );
          })}
          <circle cx={770} cy={515} r={34} fill="#FFB800" stroke="#070A0F" strokeWidth={5} />
        </g>
      </g>

      {/* Bottom Crankshaft Sprocket Partially Submerged in Hot 110°C Oil (cx=540, cy=955) */}
      <g>
        {renderGearTeeth(540, 955, 86, 12, crankDeg, '#FFB800')}
        <circle cx={540} cy={955} r={76} fill="#1E293B" stroke="#F8FAFC" strokeWidth={7} />
        <g transform={`rotate(${crankDeg} 540 955)`}>
          <line x1={540} y1={902} x2={540} y2={1008} stroke="#94A3B8" strokeWidth={16} strokeLinecap="round" />
          <line x1={487} y1={955} x2={593} y2={955} stroke="#94A3B8" strokeWidth={16} strokeLinecap="round" />
          <circle cx={540} cy={955} r={26} fill={isStarved ? '#FF2A2A' : '#FFB800'} stroke="#070A0F" strokeWidth={5} />
        </g>
      </g>

      {/* Submerged Wet-Belt Swell & Crack Highlight Arc + First-2s Pulsing Hook Reticle */}
      <path
        d="M 432 955 A 108 108 0 0 0 648 955"
        fill="none"
        stroke="#FF2A2A"
        strokeWidth={12}
        strokeDasharray="20 12"
        strokeOpacity={0.55 + 0.45 * pulse}
      />

      {/* Pattern-Interrupt Target Ring Right On Submerged Belt */}
      <circle
        cx={540}
        cy={1048}
        r={58 + pulse * 14}
        fill="none"
        stroke="#FF2A2A"
        strokeWidth={6}
        strokeOpacity={0.45 + 0.55 * pulse}
      />

      {/* Shed Rubber Fibers Falling From Submerged Belt Into Strainer */}
      {debrisPieces.map((d, i) => (
        <rect
          key={`deb-${i}`}
          x={d.x - d.r}
          y={d.y - d.r * 0.5}
          width={d.r * 2.2}
          height={d.r * 1.1}
          rx={3}
          transform={`rotate(${d.rot} ${d.x} ${d.y})`}
          fill={i % 3 === 0 ? '#FF2A2A' : '#111827'}
          stroke="#FF2A2A"
          strokeWidth={2.5}
        />
      ))}

      {/* Large Bottom Oil Pump Pickup Strainer Bell (cx=540, y=1175..1262) */}
      <g>
        <path
          d="M 430 1248 L 485 1178 L 595 1178 L 650 1248 Z"
          fill="#1E293B"
          stroke={isStarved ? '#FF2A2A' : '#E2E8F0'}
          strokeWidth={7}
          strokeLinejoin="round"
        />
        {/* Coarse Metal Mesh Grid */}
        {[-70, -35, 0, 35, 70].map((dx) => (
          <line key={`mesh-${dx}`} x1={540 + dx} y1={1195} x2={540 + dx * 1.25} y2={1245} stroke="#94A3B8" strokeWidth={5} />
        ))}
        {/* Clogged Black/Red Rubber Sludge Sealing the Pickup Screen */}
        {clog > 0.15 && (
          <ellipse
            cx={540}
            cy={1242}
            rx={lerp(24, 108, clog)}
            ry={lerp(8, 26, clog)}
            fill="#070A0F"
            stroke="#FF2A2A"
            strokeWidth={6}
          />
        )}
      </g>

      {/* Bold, Minimal High-Contrast In-Scene Badges (No tiny boxes or clutter) */}
      <g transform="translate(170, 910)">
        <rect x={0} y={0} width={220} height={64} rx={14} fill="#FFB800" stroke="#070A0F" strokeWidth={5} />
        <text x={110} y={44} textAnchor="middle" fill="#070A0F" fontFamily={MONO} fontSize={32} fontWeight={900}>
          110°C YAĞ
        </text>
      </g>

      {/* Bold Submerged Belt Warning Pointer (Visible immediately at Frame 0 hook!) */}
      <line x1={438} y1={1115} x2={495} y2={1068} stroke="#FF2A2A" strokeWidth={6} strokeLinecap="round" />
      <g transform="translate(155, 1090)">
        <rect x={0} y={0} width={280} height={70} rx={14} fill="#3A060B" stroke="#FF2A2A" strokeWidth={5} />
        <text x={140} y={46} textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize={32} fontWeight={900}>
          ISLAK KAYIŞ
        </text>
      </g>

      {/* Single Giant High-Contrast Oil Pressure Alarm Gauge (Safe >= 18% from right edge) */}
      <g transform="translate(642, 1055)">
        <rect
          x={0}
          y={0}
          width={240}
          height={136}
          rx={20}
          fill={isStarved ? '#3B070C' : '#0B1320'}
          stroke={isStarved ? '#FF2A2A' : '#FFB800'}
          strokeWidth={6}
        />
        <text
          x={120}
          y={64}
          textAnchor="middle"
          fill={isStarved ? '#FFD600' : '#FFB800'}
          fontFamily={MONO}
          fontSize={46}
          fontWeight={900}
        >
          {pressureBar.toFixed(isStarved ? 0 : 1)} BAR
        </text>
        <text
          x={120}
          y={108}
          textAnchor="middle"
          fill={isStarved ? '#FFFFFF' : '#FFB800'}
          fontFamily={SANS}
          fontSize={23}
          fontWeight={900}
        >
          {isStarved ? 'SÜZGEÇ TIKALI!' : 'YAĞ BASINCI'}
        </text>
      </g>
    </svg>
  );
};
