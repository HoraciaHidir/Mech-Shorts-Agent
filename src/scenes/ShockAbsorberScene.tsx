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

export const ShockAbsorberScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fBounce = sceneStart(episode, 'wheel_bounce', 3.5, fps);
  const fExtra = sceneStart(episode, 'extra_4m', 9.5, fps);
  const fDecision = sceneStart(episode, 'decision', 15.8, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Bouncing amplitude: high wheel hop when shock oil is leaked in wheel_bounce/extra_4m, damped smoothly in decision!
  const hopAmpAt = (f: number) => {
    if (f < fBounce) return 10;
    if (f < fDecision) return lerp(10, 48, ss(f, fBounce, fBounce + 24, 0, 1));
    return lerp(48, 4, ss(f, fDecision, fDecision + 26, 0, 1));
  };

  const hopAmp = loopTail.isInTail ? lerp(hopAmpAt(sampleFrame), hopAmpAt(0), loopTail.ease) : hopAmpAt(sampleFrame);
  const bounceWave = Math.abs(Math.sin((sampleFrame / fps) * Math.PI * 2.2));
  const tireLiftPx = bounceWave * hopAmp;
  const isAirborne = tireLiftPx > 18;
  const brakeExtraM = (hopAmp / 48 * 4.0).toFixed(1);
  const oilLevelPct = sampleFrame >= fDecision && !loopTail.isInTail ? 100 : 22;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Top Chassis Mount Beam */}
      <rect x={160} y={450} width={760} height={36} rx={10} fill="#334155" stroke="#94A3B8" strokeWidth={3} />
      <text x={540} y={432} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
        ARAÇ ŞASESİ • AMORTİSÖR VE HELOZON YAY
      </text>

      {/* Left Side: Coil Spring + Hydraulic Damper Cutaway */}
      <g transform="translate(320, 680)">
        {/* Hydraulic Damper Cylinder */}
        <rect x={-42} y={-20} width={84} height={210} rx={10} fill="#0F172A" stroke={oilLevelPct < 50 ? '#EF4444' : '#34D399'} strokeWidth={4} />
        {/* Oil level inside damper */}
        <rect x={-36} y={190 - (oilLevelPct / 100) * 190} width={72} height={(oilLevelPct / 100) * 190} rx={6} fill={oilLevelPct < 50 ? '#F97316' : '#38BDF8'} opacity={0.45} />
        {/* Moving Piston Rod moving with wheel bounce */}
        <g transform={`translate(0, ${-tireLiftPx * 0.8})`}>
          <line x1={0} y1={-195} x2={0} y2={65} stroke="#CBD5E1" strokeWidth={16} />
          <rect x={-30} y={55} width={60} height={22} rx={4} fill="#E2E8F0" />
        </g>
        {/* Coil Spring zigzag around damper */}
        <path
          d={`M -68 -185 L 68 -155 L -68 -120 L 68 -85 L -68 -50 L 68 ${-15 - tireLiftPx * 0.35}`}
          fill="none"
          stroke="#F59E0B"
          strokeWidth={10}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <text x={0} y={248} textAnchor="middle" fill={oilLevelPct < 50 ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          {oilLevelPct < 50 ? 'YAĞ KAÇAĞI VAR!' : 'TAM YAĞ SÖNÜMLEME'}
        </text>
      </g>

      {/* Right Side: Wheel Bouncing Over Asphalt Bump */}
      <g transform="translate(755, 760)">
        {/* Asphalt Road & Air Gap Indicator */}
        <rect x={-215} y={165} width={430} height={22} rx={4} fill="#334155" />
        {/* Bouncing Tire */}
        <g transform={`translate(0, ${-tireLiftPx})`}>
          <circle cx={0} cy={35} r={126} fill="#0F172A" stroke={isAirborne ? '#EF4444' : '#64748B'} strokeWidth={34} />
          <circle cx={0} cy={35} r={62} fill="#1E293B" stroke="#CBD5E1" strokeWidth={5} />
        </g>

        {/* Air gap warning highlight under tire */}
        {isAirborne && (
          <g>
            <line x1={-60} y1={162} x2={60} y2={162} stroke="#EF4444" strokeWidth={5} strokeDasharray="8 6" />
            <text x={0} y={-148} textAnchor="middle" fill="#EF4444" fontFamily={MONO} fontSize={24} fontWeight={900}>
              LASTİK HAVADA!
            </text>
          </g>
        )}
        {!isAirborne && (
          <text x={0} y={-148} textAnchor="middle" fill="#34D399" fontFamily={MONO} fontSize={24} fontWeight={900}>
            ASFALTA BASTI
          </text>
        )}
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={Number(brakeExtraM) >= 2.0 ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          EKSTRA FREN MESAFESİ
        </text>
        <text x={26} y={114} fill={Number(brakeExtraM) >= 2.0 ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={50} fontWeight={900}>
          +{brakeExtraM} METRE
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● 80 KM/S HIZDA YERDEN KESİLDİ
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          TEKERLEK TEMASI
        </text>
        <text x={26} y={114} fill={isAirborne ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={44} fontWeight={900}>
          {isAirborne ? 'TEMAS KESİLDİ' : 'TAM TUTUNMA'}
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● 2 KEZ SEKİYORSA DEĞİŞTİR
        </text>
      </g>
    </svg>
  );
};
