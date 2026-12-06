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

export const StopStartScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fNormal = sceneStart(episode, 'normal_vs_reinforced', 3.8, fps);
  const fCoated = sceneStart(episode, 'coated_bearing', 9.8, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Engine crank pulses showing stop/start crank cycles cleanly
  const isRestartPulse = sampleFrame >= fCoated && sampleFrame < fDecision;
  let rawCrankDeg = 0;
  for (let k = 0; k < sampleFrame; k++) {
    const t = k / fps;
    const active = k < fNormal || k >= fCoated;
    rawCrankDeg += (active ? 260 + 40 * Math.sin(t * 4) : 90) / fps;
  }
  const crankDeg = loopTail.isInTail
    ? lerp(rawCrankDeg, nearestCongruentAngle(rawCrankDeg, 0, 90), loopTail.ease)
    : rawCrankDeg;

  const isReinforced = sampleFrame >= fCoated && !loopTail.isInTail;
  const cycleCount = sampleFrame < fNormal
    ? 50000
    : sampleFrame < fCoated
      ? Math.round(lerp(50000, 300000, ss(sampleFrame, fNormal, fNormal + 40, 0, 1)))
      : 300000;
  const displayCycles = loopTail.isInTail
    ? Math.round(lerp(cycleCount, 50000, loopTail.ease))
    : cycleCount;

  const isCheapBatteryWarn = sampleFrame >= fDecision && !loopTail.isInTail;
  const batteryVoltage = isCheapBatteryWarn ? '11.4V' : '12.7V';
  const oilFilmMicron =
    loopTail.isInTail && loopTail.ease >= 0.5
      ? 'POLİMER + YAĞ FİLMİ'
      : isReinforced || sampleFrame < fNormal
        ? 'POLİMER + YAĞ FİLMİ'
        : 'STANDART METAL';

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Top Left vs Top Right Side-by-Side Bearing Comparison */}
      {/* LEFT: Standard Bearing */}
      <g transform="translate(290, 620)">
        <rect x={-195} y={-200} width={390} height={365} rx={22} fill="#111827" stroke="#475569" strokeWidth={3} />
        <text x={0} y={-152} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={23} fontWeight={800}>
          STANDART SİSTEM
        </text>
        {/* Steel outer shell */}
        <circle cx={0} cy={-25} r={88} fill="#1E293B" stroke="#64748B" strokeWidth={12} />
        {/* Rotating crank journal */}
        <g transform={`translate(0, -25) rotate(${crankDeg})`}>
          <circle cx={0} cy={0} r={62} fill="#475569" stroke="#CBD5E1" strokeWidth={3} />
          <line x1={-60} y1={0} x2={60} y2={0} stroke="#CBD5E1" strokeWidth={4} />
          <line x1={0} y1={-60} x2={0} y2={60} stroke="#CBD5E1" strokeWidth={4} />
        </g>
        <text x={0} y={108} textAnchor="middle" fill="#F59E0B" fontFamily={MONO} fontSize={32} fontWeight={900}>
          50.000 MARŞ
        </text>
        <text x={0} y={142} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={19} fontWeight={700}>
          YETERSİZ KAPLAMA
        </text>
      </g>

      {/* RIGHT: Start-Stop Polymer Coated System */}
      <g transform="translate(790, 620)">
        <rect
          x={-195}
          y={-200}
          width={390}
          height={365}
          rx={22}
          fill="#0F172A"
          stroke={isReinforced ? '#10B981' : '#38BDF8'}
          strokeWidth={4}
        />
        <text x={0} y={-152} textAnchor="middle" fill="#34D399" fontFamily={MONO} fontSize={23} fontWeight={800}>
          START-STOP ÖZEL
        </text>
        {/* Polymer Low-Friction Ring Layer (glowing emerald/cyan ring inside bearing) */}
        <circle cx={0} cy={-25} r={92} fill="#1E293B" stroke="#10B981" strokeWidth={10} />
        <circle cx={0} cy={-25} r={76} fill="none" stroke="#38BDF8" strokeWidth={10} opacity={0.9} />
        {/* Rotating crank journal */}
        <g transform={`translate(0, -25) rotate(${crankDeg})`}>
          <circle cx={0} cy={0} r={62} fill="#334155" stroke="#34D399" strokeWidth={3.5} />
          <line x1={-60} y1={0} x2={60} y2={0} stroke="#38BDF8" strokeWidth={4} />
          <line x1={0} y1={-60} x2={0} y2={60} stroke="#38BDF8" strokeWidth={4} />
        </g>
        <text x={0} y={108} textAnchor="middle" fill="#34D399" fontFamily={MONO} fontSize={32} fontWeight={900}>
          300.000 MARŞ
        </text>
        <text x={0} y={142} textAnchor="middle" fill="#38BDF8" fontFamily={MONO} fontSize={19} fontWeight={700}>
          POLİMER YATAK + KORUMA
        </text>
      </g>

      {/* Center Middle Bar: Battery & Starter Unit */}
      <g transform="translate(540, 910)">
        <rect
          x={-450}
          y={-75}
          width={900}
          height={145}
          rx={20}
          fill="#111827"
          stroke={isCheapBatteryWarn ? '#EF4444' : '#38BDF8'}
          strokeWidth={3}
        />
        {/* Battery graphic left */}
        <rect x={-410} y={-44} width={116} height={88} rx={10} fill="#1E293B" stroke={isCheapBatteryWarn ? '#EF4444' : '#34D399'} strokeWidth={3} />
        <rect x={-392} y={-56} width={22} height={12} rx={3} fill="#94A3B8" />
        <rect x={-334} y={-56} width={22} height={12} rx={3} fill="#EF4444" />
        <text x={-352} y={12} textAnchor="middle" fill={isCheapBatteryWarn ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={28} fontWeight={900}>
          {batteryVoltage}
        </text>

        <text x={-250} y={-14} fill="#E2E8F0" fontFamily={MONO} fontSize={26} fontWeight={800}>
          {isCheapBatteryWarn ? 'STANDART UCUZ AKÜ HATASI' : 'YÜKSEK DÖNGÜLÜ AKÜ'}
        </text>
        <text x={-250} y={28} fill={isCheapBatteryWarn ? '#F87171' : '#94A3B8'} fontFamily={MONO} fontSize={21} fontWeight={700}>
          {isCheapBatteryWarn
            ? '● KAPASİTE ÇÖKER — START-STOP ÇALIŞMAZ'
            : `● ${oilFilmMicron} DEVREDE`}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          TASARIM MARŞ ÖMRÜ
        </text>
        <text x={26} y={114} fill="#34D399" fontFamily={MONO} fontSize={52} fontWeight={900}>
          {displayCycles.toLocaleString('tr-TR')}
        </text>
        <text x={26} y={172} fill="#38BDF8" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {isRestartPulse ? '● GÜÇLENDİRİLMİŞ MARŞ AKTİF' : '● STANDARTIN 6 KATI DAYANIM'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect
          width={440}
          height={195}
          rx={18}
          fill="#111827"
          fillOpacity={0.92}
          stroke={isCheapBatteryWarn ? '#EF4444' : '#334155'}
          strokeWidth={2.5}
        />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          AKÜ KURALI
        </text>
        <text x={26} y={108} fill={isCheapBatteryWarn ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={40} fontWeight={900}>
          {isCheapBatteryWarn ? 'STANDART TAKMA!' : 'YÜKSEK DÖNGÜ'}
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● DEVREYE GİRMİYORSA AKÜ ÖLÇTÜR
        </text>
      </g>
    </svg>
  );
};
