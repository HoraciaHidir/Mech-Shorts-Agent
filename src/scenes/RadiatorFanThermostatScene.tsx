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

export const RadiatorFanThermostatScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fOpen = sceneStart(episode, 'open_90c', 4.6, fps);
  const fStuck = sceneStart(episode, 'stuck_closed', 10.6, fps);
  const fDecision = sceneStart(episode, 'decision', 16.6, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Engine temperature progression: warm 70°C -> normal 90°C -> overheating 115°C -> reset 70°C
  const tempAt = (f: number): number => {
    if (f < fOpen) return 72;
    if (f < fStuck) return lerp(72, 92, ss(f, fOpen, fStuck, 0, 1));
    if (f < fDecision) return lerp(92, 116, ss(f, fStuck, fStuck + 34, 0, 1));
    return lerp(116, 72, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  // Thermostat opening factor (0 = closed, 1 = open). Opens at 90C segment, slams stuck closed at fStuck!
  const openAt = (f: number): number => {
    if (f < fOpen) return 0.0;
    if (f < fStuck) return ss(f, fOpen + 8, fOpen + 34, 0, 1);
    if (f < fDecision) return lerp(1.0, 0.0, ss(f, fStuck, fStuck + 16, 0, 1));
    return 0.0;
  };

  const rawFanDeg = (sampleFrame * 300) / fps;
  const fanDeg = loopTail.isInTail
    ? lerp(rawFanDeg, nearestCongruentAngle(rawFanDeg, 0, 90), loopTail.ease)
    : rawFanDeg;

  const engineTempC = Math.round(loopTail.isInTail ? lerp(tempAt(sampleFrame), tempAt(0), loopTail.ease) : tempAt(sampleFrame));
  const valveOpen = loopTail.isInTail ? lerp(openAt(sampleFrame), openAt(0), loopTail.ease) : openAt(sampleFrame);
  const stuckClosed = engineTempC >= 98 && valveOpen < 0.25;
  const lowerHoseTempC = stuckClosed ? 29 : Math.round(lerp(32, 74, valveOpen));

  const blades = Array.from({length: 4}, (_, i) => {
    const a = ((fanDeg + i * 90) * Math.PI) / 180;
    return {x2: Math.cos(a) * 58, y2: Math.sin(a) * 58};
  });

  const valveLiftPx = valveOpen * 32;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      <text x={540} y={448} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
        90°C TERMOSTAT VALFİ VE RADYATÖR ALT HORTUM DEVİRDAİMİ
      </text>

      {/* Top & Bottom Cooling Hoses */}
      {/* Upper Hose: Engine -> Radiator */}
      <path d="M 300 595 L 740 595" fill="none" stroke="#EF4444" strokeWidth={26} strokeLinecap="round" />
      <text x={530} y={566} textAnchor="middle" fill="#FCA5A5" fontFamily={MONO} fontSize={19} fontWeight={800}>
        ÜST HORTUM (MOTOR ÇIKIŞI: {engineTempC}°C)
      </text>

      {/* Lower Hose: Radiator -> Thermostat -> Engine */}
      <path d="M 740 895 L 300 895" fill="none" stroke={stuckClosed ? '#38BDF8' : '#F59E0B'} strokeWidth={26} strokeLinecap="round" />
      <text x={530} y={942} textAnchor="middle" fill={stuckClosed ? '#67E8F9' : '#FBBF24'} fontFamily={MONO} fontSize={19} fontWeight={800}>
        ALT HORTUM: {lowerHoseTempC}°C ({stuckClosed ? 'BUZ GİBİ SOĞUK!' : 'SICAK DEVİRDAİM'})
      </text>

      {/* Left: Engine Block Boiling vs Controlled */}
      <g transform="translate(215, 745)">
        <rect x={-115} y={-165} width={230} height={330} rx={22} fill="#1C1917" stroke={stuckClosed ? '#EF4444' : '#F59E0B'} strokeWidth={4} />
        <rect
          x={-98}
          y={-145}
          width={196}
          height={290}
          rx={14}
          fill={stuckClosed ? '#7F1D1D' : '#78350F'}
          fillOpacity={0.75}
        />
        <text x={0} y={-188} textAnchor="middle" fill={stuckClosed ? '#F87171' : '#FBBF24'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          MOTOR BLOĞU
        </text>
        <text x={0} y={-16} textAnchor="middle" fill="#F8FAFC" fontFamily={MONO} fontSize={44} fontWeight={900}>
          {engineTempC}°C
        </text>
        <text x={0} y={32} textAnchor="middle" fill={stuckClosed ? '#FCA5A5' : '#FDE68A'} fontFamily={MONO} fontSize={18} fontWeight={800}>
          {stuckClosed ? 'SU HAPSOLDU' : 'NORMAL'}
        </text>
        <text x={0} y={58} textAnchor="middle" fill={stuckClosed ? '#FCA5A5' : '#FDE68A'} fontFamily={MONO} fontSize={18} fontWeight={800}>
          {stuckClosed ? 'KAYNIYOR!' : 'ÇALIŞMA'}
        </text>
      </g>

      {/* Center: Cutaway Thermostat Valve Housing cleanly separated between hoses */}
      <g transform="translate(530, 755)">
        <rect x={-106} y={-80} width={212} height={160} rx={20} fill="#111827" stroke={stuckClosed ? '#EF4444' : '#34D399'} strokeWidth={4} />
        <text x={0} y={-96} textAnchor="middle" fill={stuckClosed ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={19} fontWeight={800}>
          TERMOSTAT VALFİ
        </text>
        {/* Valve Seat */}
        <rect x={-82} y={-12} width={48} height={16} fill="#475569" />
        <rect x={34} y={-12} width={48} height={16} fill="#475569" />
        {/* Wax Thermostat Moving Disc */}
        <rect x={-38} y={-18 - valveLiftPx} width={76} height={18} rx={4} fill={stuckClosed ? '#EF4444' : '#34D399'} stroke="#F8FAFC" strokeWidth={2} />
        {/* Wax capsule stem */}
        <rect x={-9} y={-18 - valveLiftPx} width={18} height={58} rx={4} fill="#F59E0B" />

        <text x={0} y={62} textAnchor="middle" fill={stuckClosed ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={17.5} fontWeight={900}>
          {stuckClosed ? 'KAPALI SIKIŞTI!' : valveOpen > 0.4 ? '90°C AÇILDI!' : 'ISINMA BEKLENİYOR'}
        </text>
      </g>

      {/* Right: Radiator Core & Cooling Fan */}
      <g transform="translate(845, 745)">
        <rect x={-115} y={-155} width={230} height={310} rx={22} fill="#0F172A" stroke={stuckClosed ? '#38BDF8' : '#34D399'} strokeWidth={4} />
        <text x={0} y={-178} textAnchor="middle" fill={stuckClosed ? '#38BDF8' : '#34D399'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          RADYATÖR & FAN
        </text>
        {/* Cooling fins background */}
        {[-105, -70, -35, 0, 35, 70, 105].map((ry, idx) => (
          <line key={`fin-${idx}`} x1={-95} y1={ry} x2={95} y2={ry} stroke="#334155" strokeWidth={5} />
        ))}
        {/* Rotating Fan */}
        <circle cx={0} cy={0} r={72} fill="#1E293B" fillOpacity={0.85} stroke="#64748B" strokeWidth={3} />
        {blades.map((b, idx) => (
          <line key={`fn-${idx}`} x1={0} y1={0} x2={b.x2} y2={b.y2} stroke="#CBD5E1" strokeWidth={8} strokeLinecap="round" />
        ))}
        <circle cx={0} cy={0} r={18} fill={stuckClosed ? '#38BDF8' : '#F59E0B'} />
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={stuckClosed ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          TERMOSTAT TEŞHİSİ
        </text>
        <text x={26} y={114} fill={stuckClosed ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={42} fontWeight={900}>
          {stuckClosed ? 'KAPALI SIKIŞMIŞ!' : '90°C AÇIK AKIŞ'}
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {stuckClosed ? '● ÜST SICAK + ALT BUZ GİBİ' : '● SU RADYATÖRDE SOĞUR'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          HARARET ANINDA KARAR
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={42} fontWeight={900}>
          SAĞA ÇEK, DUR!
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          ● SÜRMEYE DEVAM ETME, YENİLET
        </text>
      </g>
    </svg>
  );
};
