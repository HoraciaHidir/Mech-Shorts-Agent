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

export const ValveSeatRecessionScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fDry = sceneStart(episode, 'dry_gas', 3.5, fps);
  const fHot = sceneStart(episode, 'temp_150c', 9.2, fps);
  const fDecision = sceneStart(episode, 'decision', 15.8, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Valve seat wear recession (sinks upward into cylinder head!) in dry gas phase
  const wearMmAt = (f: number) => {
    if (f < fDry) return 0.0;
    if (f < fHot) return lerp(0.0, 0.3, ss(f, fDry, fHot, 0, 1));
    if (f < fDecision) return lerp(0.3, 0.85, ss(f, fHot, fHot + 40, 0, 1));
    return lerp(0.85, 0.05, ss(f, fDecision, fDecision + 30, 0, 1)); // gasoline assist cools valve!
  };

  const valveTempAt = (f: number) => {
    if (f < fDry) return 610;
    if (f < fHot) return lerp(610, 680, ss(f, fDry, fHot, 0, 1));
    if (f < fDecision) return lerp(680, 760, ss(f, fHot, fHot + 35, 0, 1)); // +150°C hotter!
    return lerp(760, 620, ss(f, fDecision, fDecision + 30, 0, 1));
  };

  const rawWear = wearMmAt(sampleFrame);
  const wearMm = loopTail.isInTail ? lerp(rawWear, wearMmAt(0), loopTail.ease) : rawWear;
  const tempC = Math.round(loopTail.isInTail ? lerp(valveTempAt(sampleFrame), valveTempAt(0), loopTail.ease) : valveTempAt(sampleFrame));
  const extraTemp = Math.max(0, tempC - 610);
  const recessPx = wearMm * 28;
  const isOverheated = tempC >= 710;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Left Side: Liquid Gasoline vs Right Side: Dry LPG Valve Comparison */}
      {/* LEFT: BENZİN SIVI SOĞUTMA */}
      <g transform="translate(290, 680)">
        <rect x={-195} y={-225} width={390} height={470} rx={22} fill="#111827" stroke="#38BDF8" strokeWidth={3.5} />
        <text x={0} y={-180} textAnchor="middle" fill="#38BDF8" fontFamily={MONO} fontSize={23} fontWeight={800}>
          BENZİN (SIVI SOĞUTMA)
        </text>
        {/* Cylinder Head Seat */}
        <path d="M -140 -95 L -55 -95 L -32 -45 L -140 -45 Z" fill="#334155" stroke="#64748B" strokeWidth={2.5} />
        <path d="M 140 -95 L 55 -95 L 32 -45 L 140 -45 Z" fill="#334155" stroke="#64748B" strokeWidth={2.5} />
        {/* Valve Stem + Head */}
        <rect x={-14} y={-140} width={28} height={120} rx={4} fill="#94A3B8" />
        <path d="M -68 -18 L 68 -18 L 42 -48 L -42 -48 Z" fill="#CBD5E1" stroke="#38BDF8" strokeWidth={3} />
        {/* Liquid cooling droplets */}
        {[-70, -35, 35, 70].map((dx, i) => (
          <circle
            key={`ld-${i}`}
            cx={dx}
            cy={-110 + ((sampleFrame / fps) * 90 + i * 25) % 90}
            r={6}
            fill="#38BDF8"
            opacity={0.8}
          />
        ))}
        <text x={0} y={95} textAnchor="middle" fill="#34D399" fontFamily={MONO} fontSize={40} fontWeight={900}>
          610°C
        </text>
        <text x={0} y={145} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={20} fontWeight={700}>
          SIVI BUHARLAŞARAK SOĞUTUR
        </text>
      </g>

      {/* RIGHT: OTOGAZ KURU YANMA */}
      <g transform="translate(790, 680)">
        <rect x={-195} y={-225} width={390} height={470} rx={22} fill="#111827" stroke={isOverheated ? '#EF4444' : '#F59E0B'} strokeWidth={4} />
        <text x={0} y={-180} textAnchor="middle" fill={isOverheated ? '#F87171' : '#F59E0B'} fontFamily={MONO} fontSize={23} fontWeight={800}>
          OTOGAZ (KURU YANMA)
        </text>
        {/* Thermal glow around exhaust valve */}
        <circle cx={0} cy={-35} r={110} fill={isOverheated ? '#EF4444' : '#F59E0B'} opacity={0.18 + 0.08 * (extraTemp / 150)} />
        {/* Recessed Cylinder Head Seat */}
        <path d="M -140 -95 L -55 -95 L -32 -45 L -140 -45 Z" fill="#334155" stroke={isOverheated ? '#EF4444' : '#64748B'} strokeWidth={2.5} />
        <path d="M 140 -95 L 55 -95 L 32 -45 L 140 -45 Z" fill="#334155" stroke={isOverheated ? '#EF4444' : '#64748B'} strokeWidth={2.5} />
        {/* Recessed Valve sinking upward! */}
        <g transform={`translate(0, ${-recessPx})`}>
          <rect x={-14} y={-140} width={28} height={120} rx={4} fill="#CBD5E1" />
          <path d="M -68 -18 L 68 -18 L 42 -48 L -42 -48 Z" fill={isOverheated ? '#EF4444' : '#F59E0B'} stroke="#FEF08A" strokeWidth={2.5} />
        </g>
        <text x={0} y={95} textAnchor="middle" fill={isOverheated ? '#EF4444' : '#F59E0B'} fontFamily={MONO} fontSize={40} fontWeight={900}>
          {tempC}°C
        </text>
        <text x={0} y={145} textAnchor="middle" fill={isOverheated ? '#FCA5A5' : '#CBD5E1'} fontFamily={MONO} fontSize={20} fontWeight={700}>
          {isOverheated ? '● YUVA İÇERİ GÖMÜLÜYOR' : '● BENZİN TAKVİYESİ SERİNLETİR'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={extraTemp >= 100 ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          EKSTRA SUPAP ISISI
        </text>
        <text x={26} y={114} fill={extraTemp >= 100 ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={54} fontWeight={900}>
          +{extraTemp}°C FARK
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● SIVI SOĞUTMA OLMADIĞI İÇİN
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          MOTOR KORUMA AYARI
        </text>
        <text x={26} y={110} fill="#38BDF8" fontFamily={MONO} fontSize={34} fontWeight={900}>
          YÜKSEK DEVİR BENZİN
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● RÖLANTİ TİTRERSE KOMPRESYON
        </text>
      </g>
    </svg>
  );
};
