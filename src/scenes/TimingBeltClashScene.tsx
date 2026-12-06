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

const MONO = 'ui-monospace, monospace';

export const TimingBeltClashScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fSync = sceneStart(episode, 'sync_2_1', 3.5, fps);
  const fClash = sceneStart(episode, 'valve_clash', 9.2, fps);
  const fDecision = sceneStart(episode, 'decision', 15.8, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Crank spins continuously; Camshaft spins at 0.5x crank speed when belt intact, freezes with valve open when belt snaps in valve_clash!
  let rawCrankDeg = 0;
  let rawCamDeg = 0;
  for (let k = 0; k < sampleFrame; k++) {
    rawCrankDeg += 420 / fps;
    const beltIntact = k < fClash || k >= fDecision;
    rawCamDeg += (beltIntact ? 210 : 0) / fps;
  }

  const crankDeg = loopTail.isInTail
    ? lerp(rawCrankDeg, nearestCongruentAngle(rawCrankDeg, 0, 90), loopTail.ease)
    : rawCrankDeg;
  const camDeg = loopTail.isInTail
    ? lerp(rawCamDeg, nearestCongruentAngle(rawCamDeg, 0, 90), loopTail.ease)
    : rawCamDeg;

  const isSnapped = sampleFrame >= fClash && sampleFrame < fDecision && !loopTail.isInTail;
  // Piston moves up/down with crank; when synced, valve closes BEFORE piston hits top. When snapped, valve stays stuck down!
  const pistonRise = (1 - Math.cos((crankDeg * Math.PI) / 180)) * 0.5; // [0..1], 1 = TDC!
  const valveDrop = isSnapped ? 1.0 : Math.max(0, -Math.sin((camDeg * Math.PI) / 180));
  const isClashing = isSnapped && pistonRise > 0.78;

  const crankY = 740 - pistonRise * 88;
  const valveY = 590 + valveDrop * 44;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Left: Timing Belt Pulleys (Cam Top 2:1, Crank Bottom) */}
      <g transform="translate(275, 690)">
        {/* Timing Belt Outline */}
        <rect
          x={-93}
          y={-185}
          width={186}
          height={370}
          rx={93}
          fill="none"
          stroke={isSnapped ? '#EF4444' : '#34D399'}
          strokeWidth={12}
          strokeDasharray={isSnapped ? '18 22' : 'none'}
        />

        {/* Top Camshaft Sprocket (Larger 2x radius) */}
        <g transform={`translate(0, -115) rotate(${camDeg})`}>
          <circle cx={0} cy={0} r={66} fill="#1E293B" stroke="#F59E0B" strokeWidth={5} />
          <line x1={-55} y1={0} x2={55} y2={0} stroke="#F59E0B" strokeWidth={5} />
          <line x1={0} y1={-55} x2={0} y2={55} stroke="#F59E0B" strokeWidth={5} />
        </g>
        <text x={0} y={-205} textAnchor="middle" fill="#F59E0B" fontFamily={MONO} fontSize={21} fontWeight={800}>
          EGZANTRİK (1 TUR)
        </text>

        {/* Bottom Crankshaft Sprocket */}
        <g transform={`translate(0, 125) rotate(${crankDeg})`}>
          <circle cx={0} cy={0} r={46} fill="#1E293B" stroke="#38BDF8" strokeWidth={5} />
          <line x1={-36} y1={0} x2={36} y2={0} stroke="#38BDF8" strokeWidth={5} />
          <line x1={0} y1={-36} x2={0} y2={36} stroke="#38BDF8" strokeWidth={5} />
        </g>
        <text x={0} y={208} textAnchor="middle" fill="#38BDF8" fontFamily={MONO} fontSize={21} fontWeight={800}>
          KRANK (2 TUR)
        </text>

        {/* Snap Warning Text between pulleys */}
        <text x={0} y={8} textAnchor="middle" fill={isSnapped ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={19} fontWeight={900}>
          {isSnapped ? 'KAYIŞ KOPTU!' : '2:1 SENKRON'}
        </text>
      </g>

      {/* Right: Interference Cylinder Cutaway Showing Valve vs Piston Clash */}
      <g>
        <rect x={540} y={480} width={350} height={415} rx={22} fill="#0F172A" stroke={isSnapped ? '#EF4444' : '#64748B'} strokeWidth={4} />
        {/* Valve Stem + Head */}
        <rect x={703} y={460} width={24} height={valveY - 460} rx={4} fill="#CBD5E1" />
        <path
          d={`M 655 ${valveY + 18} L 775 ${valveY + 18} L 750 ${valveY} L 680 ${valveY} Z`}
          fill={isSnapped ? '#EF4444' : '#F59E0B'}
          stroke="#FEF08A"
          strokeWidth={2.5}
        />

        {/* Piston Crown rising from below */}
        <rect x={575} y={crankY} width={280} height={115} rx={10} fill="#334155" stroke="#CBD5E1" strokeWidth={3.5} />

        {/* Impact Flash Starburst if Valve & Piston Clash! */}
        {isClashing && (
          <circle cx={715} cy={crankY} r={54} fill="#EF4444" opacity={0.55} />
        )}

        <text x={715} y={456} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
          PİSTON VE SUPAP HAREKETİ
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={isSnapped ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          SENKRON DURUMU
        </text>
        <text x={26} y={114} fill={isSnapped ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={44} fontWeight={900}>
          {isSnapped ? 'ÇARPIŞMA ANİ!' : '2:1 TAM UYUM'}
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {isSnapped ? '● SANİYEDE 60 DARBE RİSKİ' : '● PİSTON VE SUPAP KAÇIRIR'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          TRİGER DEĞİŞİM ÖMRÜ
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={42} fontWeight={900}>
          4 YIL / 100 BİN
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● HIŞIRTI VARSA HEMEN BAKTIR
        </text>
      </g>
    </svg>
  );
};
