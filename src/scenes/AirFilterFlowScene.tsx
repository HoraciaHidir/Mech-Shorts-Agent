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

export const AirFilterFlowScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fRatio = sceneStart(episode, 'air_ratio_10k', 4.5, fps);
  const fChoke = sceneStart(episode, 'vacuum_choke', 10.2, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  const damageAt = (f: number): number => {
    if (f < fRatio) return 0.0;
    if (f < fChoke) return lerp(0.0, 0.35, ss(f, fRatio, fChoke, 0, 1));
    if (f < fDecision) return lerp(0.35, 1.0, ss(f, fChoke, fChoke + 30, 0, 1));
    return lerp(1.0, 0.0, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const rawSpin = (sampleFrame * 320) / fps;
  const turboDeg = loopTail.isInTail
    ? lerp(rawSpin, nearestCongruentAngle(rawSpin, 0, 60), loopTail.ease)
    : rawSpin;

  const damage = loopTail.isInTail ? lerp(damageAt(sampleFrame), damageAt(0), loopTail.ease) : damageAt(sampleFrame);
  const torn = damage >= 0.65;
  const airFlowPct = Math.round(lerp(100, 42, Math.min(1, damage * 1.1)));
  const phaseSec = sampleFrame / fps;

  const blades = Array.from({length: 6}, (_, i) => {
    const a = ((turboDeg + i * 60) * Math.PI) / 180;
    return {x2: Math.cos(a) * 66, y2: Math.sin(a) * 66};
  });

  // Airflow / dust particles traveling left -> filter -> turbo right
  const streamDots = Array.from({length: 12}, (_, i) => {
    const p = ((phaseSec * 0.9 + i / 12) % 1 + 1) % 1;
    const x = 110 + p * 740;
    const lane = ((i % 3) - 1) * 58;
    const pastFilter = x > 440;
    const isDustBypass = torn && pastFilter && i % 2 === 0;
    return {x, y: 740 + lane, pastFilter, isDustBypass};
  });

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      <text x={540} y={448} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
        HAVA FİLTRESİ BASINÇ DÜŞÜŞÜ VE TURBO EMİŞİ
      </text>

      {/* Intake Duct Box */}
      <rect x={90} y={625} width={890} height={230} rx={24} fill="#0F172A" stroke="#334155" strokeWidth={4} />

      {/* Left Air Intake Label */}
      <text x={175} y={596} textAnchor="middle" fill="#38BDF8" fontFamily={MONO} fontSize={20} fontWeight={800}>
        DIŞ HAVA EMİŞİ
      </text>

      {/* Air particles / Dust grit */}
      {streamDots.map((d, idx) => (
        <circle
          key={`air-${idx}`}
          cx={d.x}
          cy={d.y}
          r={d.isDustBypass ? 8 : 5.5}
          fill={d.isDustBypass ? '#F59E0B' : d.pastFilter ? '#34D399' : '#38BDF8'}
          stroke={d.isDustBypass ? '#EF4444' : 'none'}
          strokeWidth={2}
          opacity={d.pastFilter && !torn && idx % 3 === 1 ? 0.25 : 0.9}
        />
      ))}

      {/* Center: Pleated Paper Air Filter Cartridge */}
      <g transform="translate(425, 740)">
        <rect x={-64} y={-105} width={128} height={210} rx={12} fill="#1E293B" stroke={torn ? '#EF4444' : '#F59E0B'} strokeWidth={4} />
        {/* Accordion paper pleats */}
        {[-80, -56, -32, -8, 16, 40, 64, 88].map((py, idx) => (
          <line
            key={`pleat-${idx}`}
            x1={-52}
            y1={py}
            x2={52}
            y2={py}
            stroke={torn ? '#78350F' : '#FBBF24'}
            strokeWidth={7}
            strokeDasharray={torn && idx === 3 ? '18 22' : 'none'}
          />
        ))}
        {/* Tear Highlight when blown with compressed air */}
        {torn && (
          <g>
            <circle cx={0} cy={-8} r={28} fill="#7F1D1D" fillOpacity={0.85} stroke="#EF4444" strokeWidth={3} strokeDasharray="6 4" />
            <text x={0} y={-2} textAnchor="middle" fill="#FCA5A5" fontFamily={MONO} fontSize={18} fontWeight={900}>
              YIRTIK!
            </text>
          </g>
        )}
        <text x={0} y={-140} textAnchor="middle" fill={torn ? '#F87171' : '#FBBF24'} fontFamily={MONO} fontSize={20} fontWeight={800}>
          KAĞIT FİLTRE (5 MİKRON)
        </text>
        {torn && (
          <text x={0} y={142} textAnchor="middle" fill="#F87171" fontFamily={MONO} fontSize={19} fontWeight={800}>
            HAVA TUTULDU → GÖZENEK YIRTILDI!
          </text>
        )}
      </g>

      {/* Right: Turbo Compressor Wheel taking dust hits */}
      <g transform="translate(840, 740)">
        <circle cx={0} cy={0} r={98} fill="#111827" stroke={torn ? '#EF4444' : '#34D399'} strokeWidth={5} />
        <circle cx={0} cy={0} r={74} fill="#1E293B" stroke="#64748B" strokeWidth={2.5} />
        {blades.map((b, idx) => (
          <line key={`tb-${idx}`} x1={0} y1={0} x2={b.x2} y2={b.y2} stroke={torn ? '#FCA5A5' : '#E2E8F0'} strokeWidth={7} strokeLinecap="round" />
        ))}
        <circle cx={0} cy={0} r={20} fill={torn ? '#EF4444' : '#38BDF8'} />
        <text x={0} y={-140} textAnchor="middle" fill={torn ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          TURBO KOMPRESÖR
        </text>
        <text x={0} y={142} textAnchor="middle" fill={torn ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={20} fontWeight={800}>
          {torn ? 'TOZ KANADI ZIMPARALAR!' : 'TEMİZ BESLEME'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={torn ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          1 LİTRE YAKIT ORANI
        </text>
        <text x={26} y={114} fill={torn ? '#EF4444' : '#38BDF8'} fontFamily={MONO} fontSize={44} fontWeight={900}>
          10.000 L HAVA
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {torn ? `● VERİMLİ EMİŞ %${airFlowPct} DÜŞTÜ` : '● HAVA BOĞULURSA SİYAH DUMAN'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          BAKIM DOĞRUSU
        </text>
        <text x={26} y={114} fill="#34D399" fontFamily={MONO} fontSize={42} fontWeight={900}>
          HAVA TUTMA, AT!
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          ● HER BAKIMDA YENİSİNİ TAK
        </text>
      </g>
    </svg>
  );
};
