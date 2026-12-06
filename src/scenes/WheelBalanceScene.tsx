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

export const WheelBalanceScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fWeight = sceneStart(episode, 'weight_imbalance', 3.5, fps);
  const fCentri = sceneStart(episode, 'centrifugal_14hz', 9.2, fps);
  const fDecision = sceneStart(episode, 'decision', 15.8, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  const speedAt = (f: number) => {
    if (f < fWeight) return 100;
    if (f < fCentri) return lerp(100, 35, ss(f, fWeight, fWeight + 25, 0, 1));
    if (f < fDecision) return lerp(35, 105, ss(f, fCentri, fCentri + 25, 0, 1));
    return 100; // balanced smooth cruising
  };

  let rawWheelDeg = 0;
  for (let k = 0; k < sampleFrame; k++) {
    rawWheelDeg += (speedAt(k) * 5.2) / fps;
  }
  const wheelDeg = loopTail.isInTail
    ? lerp(rawWheelDeg, nearestCongruentAngle(rawWheelDeg, 0, 72), loopTail.ease)
    : rawWheelDeg;

  const speedKmh = Math.round(loopTail.isInTail ? lerp(speedAt(sampleFrame), speedAt(0), loopTail.ease) : speedAt(sampleFrame));
  const balanced = sampleFrame >= fDecision && !loopTail.isInTail;
  const vibrationHz = balanced ? 0 : Math.round((speedKmh / 100) * 14);
  const wobbleX = balanced ? 0 : Math.sin((sampleFrame / fps) * Math.PI * 2 * Math.max(2, vibrationHz)) * (speedKmh > 70 ? 12 : 2);
  const forceKg = balanced ? 0 : Math.round(((speedKmh / 100) * (speedKmh / 100)) * 4.8);

  const rad = (wheelDeg * Math.PI) / 180;
  const weightX = Math.cos(rad) * 155;
  const weightY = Math.sin(rad) * 155;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Top Speed & Steering Wobble Indicator */}
      <g transform={`translate(${540 + wobbleX}, 470)`}>
        <rect x={-360} y={-44} width={720} height={88} rx={18} fill="#111827" stroke={!balanced && speedKmh > 70 ? '#EF4444' : '#34D399'} strokeWidth={3.5} />
        <text x={0} y={10} textAnchor="middle" fill={!balanced && speedKmh > 70 ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={28} fontWeight={900}>
          {balanced ? 'BALANS KURŞUNU ÇAKILDI — 0 TİTREŞİM' : speedKmh > 70 ? 'DİREKSİYON ZANGIR ZANGIR TİTRİYOR!' : 'DÜŞÜK HIZDA HİSSEDİLMİYOR'}
        </text>
      </g>

      {/* Center Spinning Rim & 20g Imbalance Mass */}
      <g transform={`translate(${540 + wobbleX * 0.7}, 760)`}>
        <circle cx={0} cy={0} r={215} fill="#0F172A" stroke={!balanced && speedKmh > 70 ? '#EF4444' : '#475569'} strokeWidth={38} />
        <circle cx={0} cy={0} r={168} fill="#1E293B" stroke="#94A3B8" strokeWidth={8} />
        {/* 5 Rim Spokes */}
        {Array.from({length: 5}, (_, i) => {
          const a = ((wheelDeg + i * 72) * Math.PI) / 180;
          return <line key={`ws-${i}`} x1={0} y1={0} x2={Math.cos(a) * 152} y2={Math.sin(a) * 152} stroke="#CBD5E1" strokeWidth={12} strokeLinecap="round" />;
        })}
        {/* Imbalance Hotspot (20g missing) OR Counterweight Lead Block */}
        <circle
          cx={weightX}
          cy={weightY}
          r={18}
          fill={balanced ? '#34D399' : '#EF4444'}
          stroke="#F8FAFC"
          strokeWidth={3}
        />
        {/* Counter-weight on opposite side when balanced */}
        {balanced && (
          <circle cx={-weightX} cy={-weightY} r={18} fill="#34D399" stroke="#F8FAFC" strokeWidth={3} />
        )}
        <circle cx={0} cy={0} r={34} fill="#0F172A" stroke="#38BDF8" strokeWidth={4} />
        <text x={245} y={-85} fill={balanced ? '#34D399' : '#F87171'} fontFamily={MONO} fontSize={22} fontWeight={800}>
          {balanced ? '20G DENGELENDİ' : '20 GRAM FARK'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={vibrationHz >= 10 ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          ROT KOLU DARBESİ
        </text>
        <text x={26} y={114} fill={vibrationHz >= 10 ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={48} fontWeight={900}>
          {vibrationHz} DARBE/SN
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● HIZ: {speedKmh} KM/S • KUVVET: {forceKg} KG
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          BALANS KURALI
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={40} fontWeight={900}>
          20G KURŞUN AYARI
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● SÜRERSE JANT EĞRİLİĞİ BAK
        </text>
      </g>
    </svg>
  );
};
