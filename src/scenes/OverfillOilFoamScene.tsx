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

export const OverfillOilFoamScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fWhip = sceneStart(episode, 'crank_whip', 4.5, fps);
  const fFoam = sceneStart(episode, 'oil_foam', 10.2, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Oil overfill level 0.0 (normal between MIN/MAX) -> 1.0 (overfilled above MAX into crank path)
  const overfillAt = (f: number): number => {
    if (f < fWhip) return 0.0;
    if (f < fFoam) return lerp(0.0, 0.85, ss(f, fWhip, fWhip + 34, 0, 1));
    if (f < fDecision) return lerp(0.85, 1.0, ss(f, fFoam, fFoam + 26, 0, 1));
    return lerp(1.0, 0.0, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const foamAt = (f: number): number => {
    if (f < fWhip + 20) return 0.0;
    if (f < fFoam) return lerp(0.0, 0.45, ss(f, fWhip + 20, fFoam, 0, 1));
    if (f < fDecision) return lerp(0.45, 1.0, ss(f, fFoam, fFoam + 30, 0, 1));
    return lerp(1.0, 0.0, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const rawCrankDeg = (sampleFrame * 320) / fps;
  const crankDeg = loopTail.isInTail
    ? lerp(rawCrankDeg, nearestCongruentAngle(rawCrankDeg, 0, 90), loopTail.ease)
    : rawCrankDeg;

  const overfill = loopTail.isInTail ? lerp(overfillAt(sampleFrame), overfillAt(0), loopTail.ease) : overfillAt(sampleFrame);
  const foam = loopTail.isInTail ? lerp(foamAt(sampleFrame), foamAt(0), loopTail.ease) : foamAt(sampleFrame);

  const whipping = overfill >= 0.45;
  const foamed = foam >= 0.55;
  const oilSurfaceY = lerp(52, -32, overfill);
  const pressureBar = (lerp(3.8, 0.9, foam)).toFixed(1);

  const crankArms = [0, 90, 180, 270].map((off) => {
    const a = ((crankDeg + off) * Math.PI) / 180;
    return {x2: Math.cos(a) * 86, y2: Math.sin(a) * 86};
  });

  const bubbles = Array.from({length: 12}, (_, i) => {
    const angle = ((crankDeg * 1.4 + i * 30) * Math.PI) / 180;
    const rad = 36 + (i % 3) * 28;
    return {cx: Math.cos(angle) * rad, cy: oilSurfaceY + 26 + Math.sin(angle) * 24};
  });

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      <text x={540} y={448} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
        FAZLA YAĞ SEVİYESİ VE KRANK ÇIRPMASI (KÖPÜRME)
      </text>

      {/* Left: Cutaway Oil Sump & Spinning Crankshaft Whipping Overfilled Oil */}
      <g transform="translate(410, 745)">
        <rect x={-265} y={-225} width={530} height={445} rx={24} fill="#0F172A" stroke={foamed ? '#EF4444' : '#38BDF8'} strokeWidth={4} />

        {/* Sump Oil Volume Rising Above MAX Line */}
        <rect
          x={-245}
          y={oilSurfaceY}
          width={490}
          height={202 - oilSurfaceY}
          rx={14}
          fill={foamed ? '#B45309' : '#D97706'}
          fillOpacity={foamed ? 0.72 : 0.85}
        />

        {/* MAX / MIN Dipstick Reference Lines */}
        <line x1={-240} y1={16} x2={240} y2={16} stroke="#34D399" strokeWidth={3} strokeDasharray="10 6" />
        <text x={-165} y={8} textAnchor="middle" fill="#34D399" fontFamily={MONO} fontSize={18} fontWeight={900}>
          MAX SINIRI
        </text>
        <line x1={-240} y1={105} x2={240} y2={105} stroke="#64748B" strokeWidth={2.5} strokeDasharray="8 6" />
        <text x={-165} y={128} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={18} fontWeight={800}>
          MİN SINIRI
        </text>

        {/* Spinning Crankshaft Counterweights Positioned Right Above Normal Max */}
        <g transform="translate(30, -56)">
          <circle cx={0} cy={0} r={104} fill="#1E293B" fillOpacity={0.65} stroke={whipping ? '#EF4444' : '#64748B'} strokeWidth={3.5} />
          {crankArms.map((arm, idx) => (
            <line
              key={`arm-${idx}`}
              x1={0}
              y1={0}
              x2={arm.x2}
              y2={arm.y2}
              stroke={idx % 2 === 0 ? '#CBD5E1' : '#94A3B8'}
              strokeWidth={18}
              strokeLinecap="round"
            />
          ))}
          <circle cx={0} cy={0} r={24} fill={foamed ? '#EF4444' : '#38BDF8'} />
        </g>

        {/* Whipped Air-Oil Foam Bubbles When Overfilled */}
        {whipping &&
          bubbles.map((b, idx) => (
            <circle
              key={`bub-${idx}`}
              cx={b.cx + 20}
              cy={b.cy}
              r={8 + (idx % 3) * 3}
              fill="#FDE68A"
              fillOpacity={0.85}
              stroke="#EF4444"
              strokeWidth={2}
            />
          ))}

        <text x={0} y={-186} textAnchor="middle" fill={foamed ? '#F87171' : '#38BDF8'} fontFamily={MONO} fontSize={21} fontWeight={900}>
          {foamed ? 'KRANK YAĞI ÇIRPTI → KÖPÜRME!' : 'KRANK KARŞI AĞIRLIĞI (SERBEST)'}
        </text>
        <text x={0} y={184} textAnchor="middle" fill={foamed ? '#FCA5A5' : '#34D399'} fontFamily={MONO} fontSize={20} fontWeight={900}>
          {foamed ? 'HAVA DOLU KÖPÜK POMPALANIYOR!' : 'GÜVENLİ SEVİYE: HAVA KABARCIĞI YOK'}
        </text>
      </g>

      {/* Right: Dipstick Gauge & Oil Seal / Bearing Starvation Status */}
      <g transform="translate(840, 745)">
        <rect x={-125} y={-225} width={250} height={445} rx={22} fill="#111827" stroke={foamed ? '#EF4444' : '#334155'} strokeWidth={3.5} />
        <text x={0} y={-186} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={19} fontWeight={800}>
          YAĞ ÇUBUĞU
        </text>

        {/* Vertical Oil Dipstick Tube */}
        <rect x={-18} y={-145} width={36} height={295} rx={8} fill="#1E293B" stroke="#475569" strokeWidth={2.5} />
        {/* Oil coating up the stick */}
        <rect
          x={-14}
          y={lerp(35, -75, overfill)}
          width={28}
          height={146 - lerp(35, -75, overfill)}
          rx={6}
          fill={foamed ? '#EF4444' : '#F59E0B'}
        />
        <line x1={-34} y1={-5} x2={34} y2={-5} stroke="#34D399" strokeWidth={3} />
        <text x={68} y={2} textAnchor="middle" fill="#34D399" fontFamily={MONO} fontSize={18} fontWeight={900}>
          MAX
        </text>
        <line x1={-34} y1={90} x2={34} y2={90} stroke="#64748B" strokeWidth={3} />
        <text x={68} y={96} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={18} fontWeight={800}>
          MİN
        </text>

        <text x={0} y={184} textAnchor="middle" fill={foamed ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={19} fontWeight={900}>
          {foamed ? 'ÜST SINIR AŞILDI!' : 'NORMAL ARALIK'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={foamed ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          YAĞ BASINCI & FİLM
        </text>
        <text x={26} y={114} fill={foamed ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={48} fontWeight={900}>
          {pressureBar} BAR
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {foamed ? '● HAVA KABARCIĞI BASINCI DÜŞÜRÜR' : '● SIKIŞTIRILAMAZ TAM YAĞ FİLMİ'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          DOĞRU SEVİYE KURALI
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={40} fontWeight={900}>
          ORTADA BIRAK!
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          ● FAZLAYSA VAKUMLATIP ÇEKTİR
        </text>
      </g>
    </svg>
  );
};
