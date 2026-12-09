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

export const DciInjectorRailScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const fWear = sceneStart(episode, 'pump_shavings_wear', 4.5, fps);
  const fLeak = sceneStart(episode, 'injector_leak_fault', 11.5, fps);

  // State Lock: once pump sheds shavings and injector return valve scores, NEVER revert to healthy 2000 BAR
  const wear =
    frame < fWear
      ? 0.2
      : frame < fLeak
        ? lerp(0.2, 1.0, ss(frame, fWear, fWear + 48, 0, 1))
        : 1.0;

  const leak =
    frame < fLeak - 14
      ? 0.0
      : frame < fLeak + 24
        ? lerp(0.0, 1.0, ss(frame, fLeak - 14, fLeak + 24, 0, 1))
        : 1.0;

  // Monotonically decelerate high-pressure pump cam once rail pressure collapses (no start)
  const decelStart = fLeak + 32;
  const decelEnd = fLeak + 84;
  const pumpDeg =
    overrideFrame !== undefined || frame <= decelStart
      ? (frame * 300) / fps
      : (decelStart * 300) / fps +
        (1 - Math.pow(1 - ss(frame, decelStart, decelEnd, 0, 1), 2)) * 85;

  const isLeaking = leak >= 0.45;
  const isWorn = wear >= 0.55;
  const pulse = 0.5 + 0.5 * Math.cos(frame * 0.28);
  const railBar = Math.round(lerp(2000, 180, leak));

  // Metal shavings travelling from HP pump (235, 860) -> Rail (450, 445) -> Injector Return Valve (475, 920)
  const shavingCount = Math.round(lerp(4, 20, wear));
  const shavings = Array.from({length: shavingCount}, (_, i) => {
    const cycle = (frame * 0.022 + i * 0.17) % 1;
    let x = 235;
    let y = 840;
    if (cycle < 0.4) {
      const t = cycle / 0.4;
      x = lerp(235, 310, t);
      y = lerp(840, 446, t);
    } else if (cycle < 0.65) {
      const t = (cycle - 0.4) / 0.25;
      x = lerp(310, 475, t);
      y = 446 + Math.sin(i * 2.1) * 8;
    } else {
      const t = (cycle - 0.65) / 0.35;
      x = 475 + Math.cos(i * 1.7) * 9;
      y = lerp(455, 935, t);
    }
    return {x, y, r: 4.5 + (i % 3) * 2.2, rot: i * 50 + frame * 4};
  });

  // Back-leak drops escaping upward through the scored injector return pipe during fault & closing lock
  const returnDrops = Array.from({length: 10}, (_, i) => {
    const cycle = (frame * 0.032 + i * 0.2) % 1;
    return {
      x: 560 + Math.sin(cycle * 6 + i) * 7,
      y: lerp(915, 675, cycle),
      r: 5 + (i % 3) * 2,
      op: leak * (1 - cycle * 0.65),
    };
  });

  const pipeColor = isLeaking ? '#FF2A2A' : '#FFB800';

  return (
    <svg
      width={1080}
      height={1920}
      viewBox="0 0 1080 1920"
      style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}
    >
      {/* Full-Height 1.5 dCi Fuel Injection & Rail Housing (right<=885 preserves >=18% YouTube UI safe zone) */}
      <path
        d="M 105 340 Q 105 290 160 290 L 820 290 Q 885 290 885 340 L 885 1265 Q 885 1315 835 1335 L 810 1555 Q 800 1605 745 1605 L 245 1605 Q 190 1605 180 1555 L 155 1335 Q 105 1315 105 1265 Z"
        fill="#0B1018"
        fillOpacity={0.95}
        stroke={isLeaking ? '#FF2A2A' : '#334155'}
        strokeWidth={7}
      />

      {/* Upper 2000 BAR Common Rail Bay (y=325..565) */}
      <rect
        x={135}
        y={325}
        width={718}
        height={240}
        rx={22}
        fill="#0F1724"
        stroke={isLeaking ? '#FF2A2A' : '#1E293B'}
        strokeWidth={5}
      />

      {/* Lower Cutaway: Left HP Pump + Center Giant Injector + Right Status Gauge */}
      <path
        d="M 135 590 L 853 590 L 853 1235 Q 853 1272 810 1278 L 178 1278 Q 135 1272 135 1235 Z"
        fill="#0F1724"
        stroke={isLeaking ? '#7F1D1D' : '#1E293B'}
        strokeWidth={5}
      />

      {/* High-Pressure Fuel Line: HP Pump (235, 860) -> Rail Feed (285, 446) */}
      <path d="M 235 840 L 235 446 L 295 446" fill="none" stroke="#05070A" strokeWidth={28} strokeLinejoin="round" />
      <path
        d="M 235 840 L 235 446 L 295 446"
        fill="none"
        stroke={pipeColor}
        strokeWidth={14}
        strokeDasharray="16 12"
        strokeDashoffset={isLeaking ? 0 : -(frame * 3.8)}
        strokeOpacity={isLeaking ? 0.55 + 0.35 * pulse : 0.92}
        strokeLinejoin="round"
      />

      {/* === 2000 BAR COMMON RAIL TUBE === */}
      <rect
        x={290}
        y={408}
        width={515}
        height={76}
        rx={38}
        fill="#1E293B"
        stroke={isLeaking ? '#FF2A2A' : '#FFB800'}
        strokeWidth={6}
      />
      <rect
        x={306}
        y={424}
        width={lerp(483, 145, leak)}
        height={44}
        rx={22}
        fill={pipeColor}
        fillOpacity={isLeaking ? 0.45 + 0.35 * pulse : 0.88}
      />
      <text x={662} y={550} textAnchor="middle" fill="#CBD5E1" fontFamily={SANS} fontSize={25} fontWeight={900}>
        COMMON RAİL RAYI
      </text>

      {/* Stub Branch Lines For Other Cylinders (#1, #3, #4) */}
      {[365, 625, 735].map((bx, i) => (
        <line
          key={`br-${i}`}
          x1={bx}
          y1={484}
          x2={bx}
          y2={518}
          stroke="#475569"
          strokeWidth={12}
          strokeLinecap="round"
        />
      ))}

      {/* Main Feed Branch Down Into Giant Hero Injector #2 (cx=475) */}
      <line x1={475} y1={484} x2={475} y2={670} stroke="#05070A" strokeWidth={28} />
      <line x1={475} y1={484} x2={475} y2={670} stroke={pipeColor} strokeWidth={14} strokeOpacity={isLeaking ? 0.45 : 0.92} />

      {/* === LEFT: HIGH-PRESSURE FUEL PUMP CAM & METAL WEAR === */}
      <g>
        <circle cx={235} cy={890} r={82} fill="#182232" stroke={isWorn ? '#FF2A2A' : '#FFB800'} strokeWidth={7} />
        <g transform={`rotate(${pumpDeg} 235 890)`}>
          {[0, 90, 180, 270].map((a) => {
            const rad = (a * Math.PI) / 180;
            return (
              <line
                key={`pmp-${a}`}
                x1={235}
                y1={890}
                x2={235 + Math.cos(rad) * 58}
                y2={890 + Math.sin(rad) * 58}
                stroke={isWorn ? '#FF2A2A' : '#FFB800'}
                strokeWidth={14}
                strokeLinecap="round"
              />
            );
          })}
          <circle cx={235} cy={890} r={22} fill="#CBD5E1" stroke="#070A0F" strokeWidth={5} />
        </g>
        <text x={235} y={785} textAnchor="middle" fill="#CBD5E1" fontFamily={SANS} fontSize={23} fontWeight={900}>
          MAZOT POMPASI
        </text>
      </g>

      {/* === HERO: 1.5 dCi PIEZO/DELPHI INJECTOR CROSS-SECTION (cx=475, y=670..1130) === */}
      <g>
        {/* Outer Injector Body */}
        <path
          d="M 415 670 L 535 670 L 535 975 L 502 1045 L 502 1120 L 448 1120 L 448 1045 L 415 975 Z"
          fill="#172030"
          stroke={isLeaking ? '#FF2A2A' : '#E2E8F0'}
          strokeWidth={7}
          strokeLinejoin="round"
        />
        {/* Internal Control Chamber & Scored Return Valve Ball */}
        <rect x={438} y={695} width={74} height={265} rx={10} fill="#090D14" stroke="#334155" strokeWidth={4} />
        <rect
          x={462}
          y={705}
          width={26}
          height={215}
          rx={6}
          fill={isLeaking ? '#FF2A2A' : '#FFB800'}
          fillOpacity={isLeaking ? 0.55 : 0.85}
        />
        {/* Valve Ball & Scored Seat Inside Injector (y=935) */}
        <circle
          cx={475}
          cy={940}
          r={24}
          fill={isLeaking ? '#FF2A2A' : '#FFB800'}
          stroke="#070A0F"
          strokeWidth={5}
        />

        {/* Back-Leak Overflow Channel Out To Return Line ("GERİ DÖNÜŞ") */}
        <path
          d="M 505 920 L 560 920 L 560 660"
          fill="none"
          stroke="#05070A"
          strokeWidth={24}
          strokeLinejoin="round"
        />
        <path
          d="M 505 920 L 560 920 L 560 660"
          fill="none"
          stroke={isLeaking ? '#FF2A2A' : '#334155'}
          strokeWidth={12}
          strokeOpacity={isLeaking ? 0.7 + 0.3 * pulse : 0.5}
          strokeLinejoin="round"
        />
        {leak > 0.1 && (
          <>
            {returnDrops.map((d, idx) => (
              <circle key={`ret-${idx}`} cx={d.x} cy={d.y} r={d.r} fill="#FF2A2A" fillOpacity={d.op} />
            ))}
            <text x={665} y={710} textAnchor="middle" fill="#FF2A2A" fontFamily={SANS} fontSize={24} fontWeight={900}>
              GERİ DÖNÜŞ
            </text>
            <text x={665} y={742} textAnchor="middle" fill="#FFD600" fontFamily={SANS} fontSize={24} fontWeight={900}>
              KAÇAĞI!
            </text>
          </>
        )}

        {/* Nozzle Tip Atomized Spray vs Stalled Drip (y=1122..1235) */}
        {!isLeaking ? (
          <g opacity={0.6 + 0.35 * pulse}>
            <polygon points="462,1125 488,1125 538,1225 412,1225" fill="#FFB800" fillOpacity={0.38} />
            <line x1={475} y1={1125} x2={445} y2={1220} stroke="#FFB800" strokeWidth={5} strokeDasharray="10 8" />
            <line x1={475} y1={1125} x2={505} y2={1220} stroke="#FFB800" strokeWidth={5} strokeDasharray="10 8" />
          </g>
        ) : (
          <text x={475} y={1185} textAnchor="middle" fill="#FF2A2A" fontFamily={SANS} fontSize={26} fontWeight={900}>
            PÜSKÜRTME YOK!
          </text>
        )}
      </g>

      {/* Metallic Pump Shavings Travelling Through Fuel System */}
      {shavings.map((s, idx) => (
        <rect
          key={`shv-${idx}`}
          x={s.x - s.r}
          y={s.y - s.r * 0.5}
          width={s.r * 2}
          height={s.r}
          rx={2}
          transform={`rotate(${s.rot} ${s.x} ${s.y})`}
          fill={idx % 2 === 0 ? '#FF2A2A' : '#CBD5E1'}
          stroke="#070A0F"
          strokeWidth={1.5}
        />
      ))}

      {/* Pattern-Interrupt Target Reticle On Injector Valve */}
      <circle
        cx={475}
        cy={940}
        r={52 + pulse * 14}
        fill="none"
        stroke="#FF2A2A"
        strokeWidth={6}
        strokeOpacity={0.45 + 0.55 * pulse}
      />

      {/* Pointer Badge For Metal Shavings / Injector Valve */}
      <line x1={356} y1={1062} x2={434} y2={972} stroke="#FF2A2A" strokeWidth={6} strokeLinecap="round" />
      <g transform="translate(142, 1052)">
        <rect x={0} y={0} width={235} height={68} rx={14} fill="#3A060B" stroke="#FF2A2A" strokeWidth={5} />
        <text x={117.5} y={45} textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize={27} fontWeight={900}>
          {isWorn || isLeaking ? 'VALF ÇİZİLDİ!' : 'ENJEKTÖR VALFİ'}
        </text>
      </g>

      {/* Right High-Contrast Pressure Gauge (x=595..815 guarantees >=16.9% safe margin even at 1.28x zoom) */}
      <g transform="translate(595, 1045)">
        <rect
          x={0}
          y={0}
          width={220}
          height={138}
          rx={20}
          fill={isLeaking ? '#3B070C' : '#0B1320'}
          stroke={isLeaking ? '#FF2A2A' : '#FFB800'}
          strokeWidth={6}
        />
        <text
          x={110}
          y={66}
          textAnchor="middle"
          fill={isLeaking ? '#FFD600' : '#FFB800'}
          fontFamily={MONO}
          fontSize={isLeaking ? 40 : 38}
          fontWeight={900}
        >
          {isLeaking ? 'KAÇAK!' : `${railBar} BAR`}
        </text>
        <text
          x={110}
          y={112}
          textAnchor="middle"
          fill={isLeaking ? '#FFFFFF' : '#FFB800'}
          fontFamily={SANS}
          fontSize={22}
          fontWeight={900}
        >
          {isLeaking ? 'MARŞ ALMAZ!' : 'YAKIT RAYI'}
        </text>
      </g>
    </svg>
  );
};
