import React from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {getLoopTailState, lerp} from '../utils/loopTail';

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

export const DpfRegenScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fClog = sceneStart(episode, 'soot_clog', 3.5, fps);
  const fRegen = sceneStart(episode, 'regen_600c', 9.5, fps);
  const fDecision = sceneStart(episode, 'decision', 15.8, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  const tempAt = (f: number) => {
    if (f < fClog) return 220;
    if (f < fRegen) return lerp(220, 260, ss(f, fClog, fRegen, 0, 1));
    if (f < fDecision) return lerp(260, 610, ss(f, fRegen, fRegen + 36, 0, 1));
    return lerp(610, 480, ss(f, fDecision, fDecision + 30, 0, 1));
  };

  const sootFillAt = (f: number) => {
    if (f < fClog) return lerp(0.45, 0.78, ss(f, 0, fClog, 0, 1));
    if (f < fRegen) return lerp(0.78, 0.92, ss(f, fClog, fRegen, 0, 1));
    if (f < fDecision) return lerp(0.92, 0.14, ss(f, fRegen, fDecision - 10, 0, 1));
    return 0.12;
  };

  const tempC = Math.round(loopTail.isInTail ? lerp(tempAt(sampleFrame), tempAt(0), loopTail.ease) : tempAt(sampleFrame));
  const sootFill = loopTail.isInTail ? lerp(sootFillAt(sampleFrame), sootFillAt(0), loopTail.ease) : sootFillAt(sampleFrame);
  const isRegen = tempC >= 550;
  const sootPct = Math.round(sootFill * 100);

  const particles = Array.from({length: 12}, (_, i) => {
    const p = ((sampleFrame / fps) * 1.3 + i * 0.083) % 1;
    const row = (i % 4) - 1.5;
    return {
      cx: 230 + p * 600,
      cy: 730 + row * 48,
      r: isRegen ? 5 : 8,
      fill: isRegen ? '#F97316' : '#64748B',
      op: (1 - Math.abs(p - 0.5) * 0.6) * 0.85,
    };
  });

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Top Label */}
      <text x={540} y={460} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={23} fontWeight={800}>
        DİZEL PARTİKÜL FİLTRESİ (SERAMİK PETEK KESİTİ)
      </text>

      {/* Exhaust Pipe + DPF Canister */}
      <g>
        <rect x={95} y={665} width={150} height={130} rx={8} fill="#1E293B" stroke="#64748B" strokeWidth={4} />
        <rect x={835} y={665} width={150} height={130} rx={8} fill="#1E293B" stroke="#64748B" strokeWidth={4} />
        <text x={150} y={644} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={20} fontWeight={700}>
          MOTORDAN
        </text>
        <text x={925} y={644} textAnchor="middle" fill="#34D399" fontFamily={MONO} fontSize={20} fontWeight={700}>
          EGZOZA
        </text>

        {/* Main DPF Stainless Body */}
        <rect
          x={245}
          y={545}
          width={590}
          height={370}
          rx={34}
          fill="#0F172A"
          stroke={isRegen ? '#F97316' : sootPct > 70 ? '#EF4444' : '#38BDF8'}
          strokeWidth={5}
        />

        {/* Ceramic Honeycomb Channels inside DPF */}
        {Array.from({length: 5}, (_, row) => (
          <g key={`hc-${row}`}>
            <rect x={285} y={585 + row * 62} width={510} height={40} rx={6} fill="#1E293B" stroke="#334155" strokeWidth={2} />
            {/* Accumulated black/gray soot blocking pores */}
            <rect
              x={380}
              y={591 + row * 62}
              width={Math.max(12, 320 * sootFill)}
              height={28}
              rx={5}
              fill={isRegen ? '#EA580C' : '#475569'}
              opacity={0.75}
            />
          </g>
        ))}

        {/* Flow dots */}
        {particles.map((pt, idx) => (
          <circle key={`df-${idx}`} cx={pt.cx} cy={pt.cy} r={pt.r} fill={pt.fill} opacity={pt.op} />
        ))}
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={isRegen ? '#F97316' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          EGZOZ FİLTRE ISISI
        </text>
        <text x={26} y={114} fill={isRegen ? '#FB923C' : '#38BDF8'} fontFamily={MONO} fontSize={58} fontWeight={900}>
          {tempC}°C
        </text>
        <text x={26} y={172} fill={isRegen ? '#FBBF24' : '#F87171'} fontFamily={MONO} fontSize={20} fontWeight={700}>
          {isRegen ? '● 600°C KURUM KÜL OLUP YANIYOR' : '● KISA MESAFEDE ISINAMIYOR'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={sootPct > 70 ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          KURUM DOLULUĞU
        </text>
        <text x={26} y={114} fill={sootPct > 70 ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={58} fontWeight={900}>
          %{sootPct} DOLU
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● AYDA 15 DK SABİT ÇEVRE YOLU
        </text>
      </g>
    </svg>
  );
};
