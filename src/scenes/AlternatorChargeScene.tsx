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

export const AlternatorChargeScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fDraw = sceneStart(episode, 'starter_250a', 3.5, fps);
  const fCharge = sceneStart(episode, 'charge_15min', 9.2, fps);
  const fDecision = sceneStart(episode, 'decision', 15.8, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Battery SOC [%]: starts 78%, drops rapidly under 250A crank draw to 54%, climbs slowly during short 5min drive (58%), recovers to 96% on 15-20min trip!
  const socAt = (f: number) => {
    if (f < fDraw) return 78;
    if (f < fCharge) return lerp(78, 52, ss(f, fDraw, fDraw + 30, 0, 1));
    if (f < fDecision) return lerp(52, 57, ss(f, fCharge, fDecision, 0, 1));
    return lerp(57, 96, ss(f, fDecision, fDecision + 45, 0, 1));
  };

  let rawAltDeg = 0;
  for (let k = 0; k < sampleFrame; k++) {
    rawAltDeg += (k < fCharge ? 120 : 480) / fps;
  }
  const altDeg = loopTail.isInTail
    ? lerp(rawAltDeg, nearestCongruentAngle(rawAltDeg, 0, 60), loopTail.ease)
    : rawAltDeg;

  const soc = Math.round(loopTail.isInTail ? lerp(socAt(sampleFrame), socAt(0), loopTail.ease) : socAt(sampleFrame));
  const isCranking = sampleFrame >= fDraw && sampleFrame < fCharge && !loopTail.isInTail;
  const currentText = isCranking ? '-250 A DEŞARJ' : soc >= 80 ? '+45 A ŞARJ TAM' : '+35 A YAVAŞ ŞARJ';
  const socColor = soc < 65 ? '#EF4444' : soc < 80 ? '#F59E0B' : '#34D399';
  const flowPhase = (sampleFrame / fps) * 2.2;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Top Wiring Current Bar between Starter/Alternator and Battery */}
      <g>
        <line x1={320} y1={700} x2={740} y2={700} stroke={isCranking ? '#EF4444' : '#34D399'} strokeWidth={12} />
        {Array.from({length: 5}, (_, i) => {
          const p = (flowPhase + i * 0.2) % 1;
          // Current flows right (Starter draws FROM Battery) during crank, or left-to-right (Alternator charges Battery) during drive!
          const cx = isCranking ? 720 - p * 380 : 340 + p * 380;
          return <circle key={`el-${i}`} cx={cx} cy={700} r={9} fill={isCranking ? '#FCA5A5' : '#A7F3D0'} />;
        })}
      </g>

      {/* Left: Alternator / Starter Motor Rotor */}
      <g transform="translate(245, 700)">
        <circle cx={0} cy={0} r={118} fill="#111827" stroke={isCranking ? '#EF4444' : '#38BDF8'} strokeWidth={6} />
        <g transform={`rotate(${altDeg})`}>
          {Array.from({length: 6}, (_, i) => {
            const a = (i * 60 * Math.PI) / 180;
            return <line key={`al-${i}`} x1={0} y1={0} x2={Math.cos(a) * 88} y2={Math.sin(a) * 88} stroke="#CBD5E1" strokeWidth={8} strokeLinecap="round" />;
          })}
        </g>
        <circle cx={0} cy={0} r={28} fill="#0F172A" stroke="#F59E0B" strokeWidth={4} />
        <text x={0} y={-144} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
          {isCranking ? 'MARŞ MOTORU' : 'ŞARJ DİNAMOSU'}
        </text>
        <text x={0} y={154} textAnchor="middle" fill={isCranking ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          {currentText}
        </text>
      </g>

      {/* Right: 12V Car Battery Charge Meter */}
      <g transform="translate(800, 700)">
        <rect x={-135} y={-115} width={270} height={230} rx={20} fill="#111827" stroke={socColor} strokeWidth={5} />
        {/* Terminals */}
        <rect x={-95} y={-135} width={44} height={20} rx={4} fill="#64748B" />
        <rect x={51} y={-135} width={44} height={20} rx={4} fill="#EF4444" />
        {/* Internal Charge Fill Bar */}
        <rect x={-105} y={-55} width={210} height={110} rx={12} fill="#1E293B" />
        <rect x={-100} y={-50} width={200 * (soc / 100)} height={100} rx={8} fill={socColor} opacity={0.85} />
        <text x={0} y={14} textAnchor="middle" fill="#F8FAFC" fontFamily={MONO} fontSize={42} fontWeight={900}>
          %{soc}
        </text>
        <text x={0} y={-156} textAnchor="middle" fill={socColor} fontFamily={MONO} fontSize={23} fontWeight={800}>
          12V AKÜ DOLULUĞU
        </text>
        <text x={0} y={152} textAnchor="middle" fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {soc < 65 ? '5 DK YETMEZ — EKSİDE!' : 'ŞARJ DENGELENDİ'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={isCranking ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          ANLIK MARŞ AKIMI
        </text>
        <text x={26} y={114} fill={isCranking ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={48} fontWeight={900}>
          {isCranking ? '250 AMPER' : 'DOLUM MODU'}
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● TEK SOĞUK MARŞ DEV ÇEKER
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          TAM GERİ DOLUM SÜRESİ
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={44} fontWeight={900}>
          EN AZ 15 DAKİKA
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● HAFTADA 20 DK UZUN YOL YAP
        </text>
      </g>
    </svg>
  );
};
