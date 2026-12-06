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

export const HandbrakeFreezeScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fMoisture = sceneStart(episode, 'cable_moisture', 3.5, fps);
  const fFreeze = sceneStart(episode, 'freeze_lock', 8.5, fps);
  const fDecision = sceneStart(episode, 'decision', 14.8, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  const tempAt = (f: number) => {
    if (f < fMoisture) return 4;
    if (f < fFreeze) return lerp(4, -5, ss(f, fMoisture, fFreeze, 0, 1));
    if (f < fDecision) return -6;
    return lerp(-6, 5, ss(f, fDecision, fDecision + 30, 0, 1));
  };

  const tempC = Math.round(loopTail.isInTail ? lerp(tempAt(sampleFrame), tempAt(0), loopTail.ease) : tempAt(sampleFrame));
  const isFrozen = tempC <= 0;
  const isWet = sampleFrame >= fMoisture && !loopTail.isInTail;
  const padGap = isFrozen ? 0 : 18;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Top: Handbrake Cable Sleeve + Torn Rubber Boot Cutaway */}
      <g transform="translate(540, 520)">
        <rect x={-390} y={-44} width={780} height={88} rx={18} fill="#0F172A" stroke={isFrozen ? '#38BDF8' : '#64748B'} strokeWidth={4} />
        {/* Torn Boot Leak Indicator */}
        <rect x={-360} y={-52} width={96} height={104} rx={10} fill="#1E293B" stroke="#F59E0B" strokeWidth={3.5} />
        <text x={-312} y={-68} textAnchor="middle" fill="#F59E0B" fontFamily={MONO} fontSize={19} fontWeight={800}>
          YIRTIK KÖRÜK
        </text>
        {/* Inner Steel Cable */}
        <line x1={-390} y1={0} x2={390} y2={0} stroke="#CBD5E1" strokeWidth={10} />
        {/* Water / Ice Filling inside Cable Sleeve */}
        {isWet && (
          <rect x={-260} y={-24} width={630} height={48} rx={8} fill={isFrozen ? '#BAE6FD' : '#38BDF8'} opacity={isFrozen ? 0.55 : 0.35} />
        )}
        <text x={70} y={-68} textAnchor="middle" fill={isFrozen ? '#38BDF8' : '#94A3B8'} fontFamily={MONO} fontSize={21} fontWeight={900}>
          {isFrozen ? 'HALAT İÇİ BUZ TUTTU (KİLİTLİ!)' : isWet ? 'YAĞMUR SUYU HALATA SIZIYOR' : 'EL FRENİ HALAT KILIFI'}
        </text>
      </g>

      {/* Center: Rear Brake Drum / Disc + Frozen Pad Stuck */}
      <g transform="translate(540, 795)">
        <circle cx={0} cy={0} r={168} fill="#1E293B" stroke={isFrozen ? '#38BDF8' : '#64748B'} strokeWidth={16} />
        <circle cx={0} cy={0} r={60} fill="#0F172A" stroke="#94A3B8" strokeWidth={4} />
        {/* Brake Shoes clamping left and right */}
        <path
          d={`M ${-132 + padGap} -75 A 132 132 0 0 0 ${-132 + padGap} 75`}
          fill="none"
          stroke={isFrozen ? '#EF4444' : '#34D399'}
          strokeWidth={22}
          strokeLinecap="round"
        />
        <path
          d={`M ${132 - padGap} -75 A 132 132 0 0 1 ${132 - padGap} 75`}
          fill="none"
          stroke={isFrozen ? '#EF4444' : '#34D399'}
          strokeWidth={22}
          strokeLinecap="round"
        />
        <text x={0} y={8} textAnchor="middle" fill={isFrozen ? '#38BDF8' : '#34D399'} fontFamily={MONO} fontSize={26} fontWeight={900}>
          {isFrozen ? 'BUZ KİLİDİ' : 'SERBEST'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={isFrozen ? '#38BDF8' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          HALAT & BALATA ISISI
        </text>
        <text x={26} y={114} fill={isFrozen ? '#38BDF8' : '#34D399'} fontFamily={MONO} fontSize={58} fontWeight={900}>
          {tempC}°C
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {isFrozen ? '● ARKA TEKER DÖNMÜYOR!' : '● TEKER SERBEST DÖNÜYOR'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          DON GECESİ PARK KURALI
        </text>
        <text x={26} y={114} fill="#34D399" fontFamily={MONO} fontSize={32} fontWeight={900}>
          DÜZDE 1. VİTES / P
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● YIRTIK KÖRÜĞÜ YENİLE
        </text>
      </g>
    </svg>
  );
};
