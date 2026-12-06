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

export const BrakeDiscWarpScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fShock = sceneStart(episode, 'thermal_shock', 5.0, fps);
  const fRunout = sceneStart(episode, 'runout_015', 10.6, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  const tempAt = (f: number): number => {
    if (f < fShock) return 360;
    if (f < fRunout) return lerp(360, 410, ss(f, fShock, fShock + 24, 0, 1));
    if (f < fDecision) return lerp(410, 120, ss(f, fRunout, fDecision, 0, 1));
    return lerp(120, 360, ss(f, fDecision + 15, fDecision + 40, 0, 1));
  };

  const warpAt = (f: number): number => {
    if (f < fShock) return 0.0;
    if (f < fRunout) return lerp(0.0, 0.07, ss(f, fShock + 16, fRunout, 0, 1));
    if (f < fDecision) return lerp(0.07, 0.15, ss(f, fRunout, fRunout + 30, 0, 1));
    return lerp(0.15, 0.0, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const waterAt = (f: number): number => {
    if (f >= fShock + 6 && f < fRunout + 24) return 1;
    return 0;
  };

  const rawAngle = (sampleFrame * 210) / fps;
  const rotorAngle = loopTail.isInTail
    ? lerp(rawAngle, nearestCongruentAngle(rawAngle, 0, 45), loopTail.ease)
    : rawAngle;

  const tempC = Math.round(loopTail.isInTail ? lerp(tempAt(sampleFrame), tempAt(0), loopTail.ease) : tempAt(sampleFrame));
  const runoutMm = loopTail.isInTail ? lerp(warpAt(sampleFrame), warpAt(0), loopTail.ease) : warpAt(sampleFrame);
  const spraying = loopTail.isInTail ? waterAt(sampleFrame) * (1 - loopTail.ease) : waterAt(sampleFrame);

  const warped = runoutMm >= 0.08;
  const rad = (rotorAngle * Math.PI) / 180;
  // When runoutMm === 0, wobble === 0 -> flat straight vertical disc profile; at 0.15 mm shows dramatic S-bend
  const warpAmp = (runoutMm / 0.15) * 28;
  const axialShift = Math.sin(rad * 2) * warpAmp;
  const wheelShake = warped ? Math.sin(rad * 2) * 8 * (1 - loopTail.ease) : 0;

  // Radial disc slots on left view
  const slots = Array.from({length: 8}, (_, i) => {
    const a = ((rotorAngle + i * 45) * Math.PI) / 180;
    return {
      x1: Math.cos(a) * 58,
      y1: Math.sin(a) * 58,
      x2: Math.cos(a) * 124,
      y2: Math.sin(a) * 124,
    };
  });

  // Edge profile: flat straight line (-16..16) at 0.00 mm runout, undulating curved profile when warped
  const bow = warpAmp * 0.65 * Math.cos(rad);
  const edgeWavePath = `M ${-16 + axialShift * 0.5} -135 Q ${-16 - bow - axialShift} 0 ${-16 + axialShift * 0.5} 135 L ${16 + axialShift * 0.5} 135 Q ${16 - bow - axialShift} 0 ${16 + axialShift * 0.5} -135 Z`;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      <text x={540} y={448} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
        DÖKME DEMİR FREN DİSKİ TERMAL ŞOK ANALİZİ
      </text>

      {/* Left: Glowing Rotor + Cold Water Spray Jet */}
      <g transform="translate(275, 760)">
        {/* Rotor Glow */}
        <circle
          cx={0}
          cy={0}
          r={140}
          fill={tempC > 260 ? '#7C2D12' : '#1E293B'}
          stroke={tempC > 260 ? '#F97316' : '#64748B'}
          strokeWidth={10}
        />
        <circle
          cx={0}
          cy={0}
          r={118}
          fill="#0F172A"
          stroke={tempC > 300 ? '#FB923C' : '#475569'}
          strokeWidth={24}
          strokeOpacity={0.65}
        />
        {slots.map((s, idx) => (
          <line key={`slot-${idx}`} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke="#F8FAFC" strokeWidth={3.5} strokeOpacity={0.55} />
        ))}
        <circle cx={0} cy={0} r={52} fill="#1E293B" stroke="#94A3B8" strokeWidth={4} />
        <circle cx={0} cy={0} r={20} fill="#0F172A" stroke="#CBD5E1" strokeWidth={3} />

        {/* Caliper bracket */}
        <rect x={85} y={-55} width={66} height={110} rx={12} fill="#DC2626" stroke="#FCA5A5" strokeWidth={3} />

        {/* Cold Water Spray Nozzle + Jets */}
        {spraying > 0.1 && (
          <g opacity={spraying}>
            <rect x={-195} y={-155} width={76} height={24} rx={6} fill="#38BDF8" transform="rotate(32 -157 -143)" />
            {[-25, 0, 25].map((off, idx) => (
              <line
                key={`jet-${idx}`}
                x1={-125}
                y1={-110 + off * 0.4}
                x2={-42 + off * 0.5}
                y2={-35 + off * 0.8}
                stroke="#38BDF8"
                strokeWidth={5}
                strokeDasharray="12 8"
              />
            ))}
            <text x={-105} y={-178} textAnchor="middle" fill="#38BDF8" fontFamily={MONO} fontSize={19} fontWeight={800}>
              SOĞUK SU ŞOKU!
            </text>
          </g>
        )}

        <text x={0} y={-166} textAnchor="middle" fill={tempC > 260 ? '#FB923C' : '#94A3B8'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          DİSK SICAKLIĞI: {tempC}°C
        </text>
        <text x={0} y={180} textAnchor="middle" fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={800}>
          YÜZEY ANİ BÜZÜŞÜR
        </text>
      </g>

      {/* Right: Edge-on Cutaway Showing Axial Runout & Brake Pad Kickback */}
      <g transform="translate(790, 760)">
        <rect x={-185} y={-185} width={370} height={370} rx={22} fill="#111827" stroke={warped ? '#EF4444' : '#334155'} strokeWidth={3.5} />
        <text x={0} y={-148} textAnchor="middle" fill={warped ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          {warped ? 'EKSENEL DALGALANMA (KESİT)' : 'DÜZ DÖNÜŞ EKSENİ'}
        </text>

        {/* Reference center axis line */}
        <line x1={0} y1={-138} x2={0} y2={138} stroke="#475569" strokeWidth={2.5} strokeDasharray="8 6" />

        {/* Warped / Straight Disc Edge Profile */}
        <path d={edgeWavePath} fill={warped ? '#EF4444' : '#64748B'} fillOpacity={0.85} stroke="#F8FAFC" strokeWidth={3} />

        {/* Left & Right Brake Pads reacting to wobble */}
        <g transform={`translate(${-56 + axialShift * 0.4}, 0)`}>
          <rect x={-26} y={-52} width={34} height={104} rx={6} fill="#F59E0B" stroke="#FEF3C7" strokeWidth={2.5} />
        </g>
        <g transform={`translate(${56 + axialShift * 0.4}, 0)`}>
          <rect x={-8} y={-52} width={34} height={104} rx={6} fill="#F59E0B" stroke="#FEF3C7" strokeWidth={2.5} />
        </g>

        {/* Steering wheel shake feedback badge */}
        <g transform={`translate(${wheelShake}, 130)`}>
          <rect x={-150} y={-24} width={300} height={48} rx={10} fill={warped ? '#7F1D1D' : '#064E3B'} stroke={warped ? '#EF4444' : '#34D399'} strokeWidth={2.5} />
          <text x={0} y={7} textAnchor="middle" fill="#F8FAFC" fontFamily={MONO} fontSize={19} fontWeight={800}>
            {warped ? '◀ DİREKSİYON TİTRER ▶' : 'PÜRÜZSÜZ FRENAJ'}
          </text>
        </g>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={warped ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          DİSK SALGI DEĞERİ
        </text>
        <text x={26} y={114} fill={warped ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={50} fontWeight={900}>
          {runoutMm.toFixed(2)} MM
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {warped ? '● BALATA PEDALI GERİ İTER' : '● FABRİKA TOLERANSI (<0.05)'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          YIKAMA ÖNCESİ KURAL
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={44} fontWeight={900}>
          10 DK SOĞUT
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          ● SICAK JANTA SU SIKTIRMA
        </text>
      </g>
    </svg>
  );
};
