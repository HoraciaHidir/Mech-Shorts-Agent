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

export const ParkPawlScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fPinLoad = sceneStart(episode, 'pin_load', 4.0, fps);
  const fSnap = sceneStart(episode, 'snap_risk', 10.0, fps);
  const fDecision = sceneStart(episode, 'decision', 16.0, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Torque load on 12mm steel parking pawl [kg equivalent]
  const loadKgAt = (f: number) => {
    if (f < fPinLoad) return lerp(250, 900, ss(f, 0, fPinLoad, 0, 1));
    if (f < fDecision) return 1500; // Full 1.5 ton slope load resting on single pin!
    return lerp(1500, 0, ss(f, fDecision, fDecision + 30, 0, 1)); // Load transferred to handbrake
  };

  // Gear wheel angle: slight strain tilt when 1500kg load pushes against pawl
  const strainDegAt = (f: number) => {
    if (f < fPinLoad) return 2;
    if (f < fDecision) return 6 + (f >= fSnap ? 2.5 * Math.sin((f / fps) * 20) : 0);
    return lerp(6, 0, ss(f, fDecision, fDecision + 30, 0, 1));
  };

  const rawLoad = loadKgAt(sampleFrame);
  const loadKg = Math.round(loopTail.isInTail ? lerp(rawLoad, loadKgAt(0), loopTail.ease) : rawLoad);
  const rawStrain = strainDegAt(sampleFrame);
  const gearDeg = loopTail.isInTail ? lerp(rawStrain, strainDegAt(0), loopTail.ease) : rawStrain;

  const overloaded = loadKg >= 1000;
  const handbrakeOn = sampleFrame >= fDecision && !loopTail.isInTail;
  const pinColor = overloaded ? '#EF4444' : '#34D399';

  // 12-tooth notched parking gear on transmission output shaft
  const teeth = Array.from({length: 12}, (_, i) => {
    const a = ((i * 30 + gearDeg) * Math.PI) / 180;
    const x1 = Math.cos(a - 0.14) * 165;
    const y1 = Math.sin(a - 0.14) * 165;
    const x2 = Math.cos(a - 0.1) * 205;
    const y2 = Math.sin(a - 0.1) * 205;
    const x3 = Math.cos(a + 0.1) * 205;
    const y3 = Math.sin(a + 0.1) * 205;
    const x4 = Math.cos(a + 0.14) * 165;
    const y4 = Math.sin(a + 0.14) * 165;
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)} L ${x3.toFixed(1)} ${y3.toFixed(1)} L ${x4.toFixed(1)} ${y4.toFixed(1)} Z`;
  });

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Sloped road visual hint under title */}
      <g transform="translate(540, 448)">
        <line x1={-360} y1={-16} x2={360} y2={24} stroke="#334155" strokeWidth={4} strokeDasharray="10 8" />
        <text x={0} y={-24} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={800}>
          EĞİMLİ ZEMİN • ŞANZIMAN ÇIKIŞ DİŞLİSİ VE PARK PİMİ
        </text>
      </g>

      {/* Center Parking Gear + Pawl Lever (y=720) */}
      <g transform="translate(470, 725)">
        {/* Torque load curved arrow pushing clockwise downslope */}
        {overloaded && (
          <path
            d="M -185 -140 A 230 230 0 0 1 120 -195"
            fill="none"
            stroke="#EF4444"
            strokeWidth={7}
            strokeDasharray="14 8"
          />
        )}
        {/* Main Notched Steel Wheel */}
        <circle cx={0} cy={0} r={168} fill="#1E293B" stroke="#64748B" strokeWidth={4} />
        {teeth.map((d, i) => (
          <path key={`tg-${i}`} d={d} fill="#475569" stroke="#CBD5E1" strokeWidth={2.5} />
        ))}
        <circle cx={0} cy={0} r={62} fill="#0F172A" stroke="#38BDF8" strokeWidth={4} />
        <text x={0} y={8} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={24} fontWeight={900}>
          MİL
        </text>

        {/* Parking Pawl Steel Finger engaging top-right notch! */}
        <g transform={`translate(178, -68) rotate(${overloaded ? -4 : -2})`}>
          {/* Pivot hinge on right */}
          <rect x={0} y={-26} width={220} height={52} rx={12} fill="#0F172A" stroke={pinColor} strokeWidth={4} />
          {/* Tooth nose wedging inside gear slot */}
          <path d="M -52 -16 L 12 -22 L 12 22 L -52 10 Z" fill={pinColor} stroke="#F8FAFC" strokeWidth={2} />
          <circle cx={190} cy={0} r={14} fill="#94A3B8" />
        </g>

        {/* Impact contact circle between gear tooth & pawl nose */}
        {overloaded && (
          <circle cx={155} cy={-74} r={34 + 6 * Math.sin((sampleFrame / fps) * 18)} fill="none" stroke="#EF4444" strokeWidth={4} opacity={0.85} />
        )}

        <text x={320} y={-125} textAnchor="middle" fill={pinColor} fontFamily={MONO} fontSize={22} fontWeight={800}>
          12 MM ÇELİK PİM
        </text>
      </g>

      {/* Handbrake Status Pill */}
      <g transform="translate(540, 975)">
        <rect x={-320} y={-30} width={640} height={58} rx={14} fill="#111827" stroke={handbrakeOn ? '#10B981' : '#EF4444'} strokeWidth={2.5} />
        <text x={0} y={7} textAnchor="middle" fill={handbrakeOn ? '#34D399' : '#F87171'} fontFamily={MONO} fontSize={22} fontWeight={800}>
          {handbrakeOn ? '● EL FRENİ ÇEKİLDİ — YÜK FREN BALATALARINDA' : '● EL FRENİ YOK — TÜM YÜK TEK PİMDE!'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={overloaded ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          PARK PİMİ ÜZERİNDEKİ YÜK
        </text>
        <text x={26} y={114} fill={overloaded ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={54} fontWeight={900}>
          {loadKg} KG
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          {overloaded ? '● DİŞLİ PİME DAYANDI (VURUNTU)' : '● YÜKSÜZ GÜVENLİ KİLİTLEME'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          DOĞRU YOKUŞ SIRALAMASI
        </text>
        <text x={26} y={110} fill="#38BDF8" fontFamily={MONO} fontSize={40} fontWeight={900}>
          N → EL FRENİ → P
        </text>
        <text x={26} y={172} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          ● ÖNCE YÜKÜ FRENLERE AKTAR
        </text>
      </g>
    </svg>
  );
};
