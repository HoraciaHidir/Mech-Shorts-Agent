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

export const EngineLuggingScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fLowOil = sceneStart(episode, 'low_oil_pressure', 3.5, fps);
  const fKnock = sceneStart(episode, 'piston_knock', 9.5, fps);
  const fDecision = sceneStart(episode, 'decision', 15.8, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // RPM drops to 1300 in 5th gear lugging, rises cleanly to 2200 after downshift in decision!
  const rpmAt = (f: number) => {
    if (f < fLowOil) return lerp(1800, 1300, ss(f, 0, fLowOil, 0, 1));
    if (f < fDecision) return 1300;
    return lerp(1300, 2200, ss(f, fDecision, fDecision + 30, 0, 1));
  };

  let rawCrankDeg = 0;
  for (let k = 0; k < sampleFrame; k++) {
    rawCrankDeg += (rpmAt(k) / 1500) * 320 / fps;
  }
  const crankDeg = loopTail.isInTail
    ? lerp(rawCrankDeg, nearestCongruentAngle(rawCrankDeg, 0, 90), loopTail.ease)
    : rawCrankDeg;

  const rpm = Math.round(loopTail.isInTail ? lerp(rpmAt(sampleFrame), rpmAt(0), loopTail.ease) : rpmAt(sampleFrame));
  const oilBar = (rpm < 1500 ? 1.4 : 3.6).toFixed(1);
  const isLugging = rpm <= 1450;
  const inHammer = sampleFrame >= fKnock && sampleFrame < fDecision && !loopTail.isInTail;
  const knockShake = inHammer ? Math.sin((sampleFrame / fps) * 42) * 5 : 0;

  // Connecting rod kinematics
  const rad = (crankDeg * Math.PI) / 180;
  const crankPinX = Math.cos(rad) * 58;
  const crankPinY = Math.sin(rad) * 58;
  const pistonY = -175 + crankPinY * 0.72;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Left: Cylinder & Connecting Rod Hammering Crank Journal */}
      <g transform={`translate(${400 + knockShake}, 740)`}>
        <rect x={-130} y={-290} width={260} height={310} rx={16} fill="#0F172A" stroke="#64748B" strokeWidth={4} />
        {/* Combustion Shockwave pushing down on piston */}
        {isLugging && <rect x={-110} y={-275} width={220} height={60} rx={8} fill="#EF4444" opacity={0.35 + 0.25 * Math.sin((sampleFrame / fps) * 20)} />}
        {/* Piston */}
        <rect x={-105} y={pistonY - 50} width={210} height={95} rx={8} fill="#334155" stroke="#CBD5E1" strokeWidth={3} />
        {/* Connecting Rod */}
        <line x1={0} y1={pistonY + 15} x2={crankPinX} y2={135 + crankPinY} stroke={inHammer ? '#EF4444' : '#94A3B8'} strokeWidth={24} strokeLinecap="round" />
        {/* Crankshaft & Oil Film Ring around Bearing */}
        <g transform="translate(0, 135)">
          <circle cx={0} cy={0} r={96} fill="#1E293B" stroke={isLugging ? '#EF4444' : '#34D399'} strokeWidth={isLugging ? 4 : 12} />
          <circle cx={crankPinX} cy={crankPinY} r={22} fill="#CBD5E1" stroke="#0F172A" strokeWidth={4} />
        </g>
        <text x={0} y={-315} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={23} fontWeight={800}>
          PİSTON & YATAK DARBESİ
        </text>
      </g>

      {/* Right: Oil Pressure & Gear Indicator Card */}
      <g transform="translate(800, 700)">
        <rect x={-180} y={-225} width={360} height={450} rx={22} fill="#111827" stroke={isLugging ? '#EF4444' : '#34D399'} strokeWidth={3.5} />
        <text x={0} y={-172} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={800}>
          YATAK YAĞ FİLMİ
        </text>
        {/* Oil Film Thickness Meter */}
        <rect x={-130} y={-130} width={260} height={42} rx={10} fill="#1E293B" />
        <rect x={-130} y={-130} width={isLugging ? 78 : 235} height={42} rx={10} fill={isLugging ? '#EF4444' : '#34D399'} />
        <text x={0} y={-42} textAnchor="middle" fill={isLugging ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={26} fontWeight={900}>
          {isLugging ? 'İNCE YAĞ FİLMİ!' : 'KALIN KORUMA FİLMİ'}
        </text>

        <line x1={-140} y1={0} x2={140} y2={0} stroke="#334155" strokeWidth={2.5} />
        <text x={0} y={55} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          VİTES KONUMU
        </text>
        <text x={0} y={135} textAnchor="middle" fill={isLugging ? '#F59E0B' : '#34D399'} fontFamily={MONO} fontSize={58} fontWeight={900}>
          {isLugging ? '5. VİTES' : '3. VİTES'}
        </text>
        <text x={0} y={185} textAnchor="middle" fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {isLugging ? 'MOTOR BOĞULUYOR' : 'RAHAT HIZLANMA'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={isLugging ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          MOTOR DEVRİ
        </text>
        <text x={26} y={114} fill={isLugging ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={54} fontWeight={900}>
          {rpm} RPM
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {isLugging ? '● VOLAN VE YATAK TİTREŞİMİ!' : '● GÜVENLİ DEVİR BANDI'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          YAĞ POMPASI BASINCI
        </text>
        <text x={26} y={114} fill={isLugging ? '#F59E0B' : '#38BDF8'} fontFamily={MONO} fontSize={54} fontWeight={900}>
          {oilBar} BAR
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● RAMPADA VİTES KÜÇÜLT
        </text>
      </g>
    </svg>
  );
};
