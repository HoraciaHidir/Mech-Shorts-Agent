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

export const AtfOilWearScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fDust = sceneStart(episode, 'friction_dust', 4.6, fps);
  const fSolenoid = sceneStart(episode, 'solenoid_lag', 10.6, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  const wearAt = (f: number): number => {
    if (f < fDust) return 0.0;
    if (f < fSolenoid) return lerp(0.0, 0.62, ss(f, fDust, fSolenoid, 0, 1));
    if (f < fDecision) return lerp(0.62, 1.0, ss(f, fSolenoid, fSolenoid + 30, 0, 1));
    return lerp(1.0, 0.0, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const rawGearDeg = (sampleFrame * 140) / fps;
  const gearDeg = loopTail.isInTail
    ? lerp(rawGearDeg, nearestCongruentAngle(rawGearDeg, 0, 45), loopTail.ease)
    : rawGearDeg;

  const wear = loopTail.isInTail ? lerp(wearAt(sampleFrame), wearAt(0), loopTail.ease) : wearAt(sampleFrame);
  const dirty = wear >= 0.45;
  const sticky = wear >= 0.72;
  const kmDisplay = Math.round(lerp(10000, 110000, wear));
  const phaseSec = sampleFrame / fps;

  // Spool valve oscillates cleanly when fresh, jams/jitters when dirty
  const spoolTravel = sticky
    ? Math.sin(phaseSec * 18) * 3 * (1 - loopTail.ease) + 18
    : Math.sin((gearDeg * Math.PI) / 180) * 24;

  // Clutch friction discs teeth
  const gearTeeth = Array.from({length: 8}, (_, i) => {
    const a = ((gearDeg + i * 45) * Math.PI) / 180;
    return {x1: Math.cos(a) * 54, y1: Math.sin(a) * 54, x2: Math.cos(a) * 76, y2: Math.sin(a) * 76};
  });

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      <text x={540} y={448} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
        OTOMATİK ŞANZIMAN ATF YAĞI VE HİDROLİK SOLENOİD KESİTİ
      </text>

      {/* Left: Wet Clutch Pack Shedding Friction Dust into ATF Oil */}
      <g transform="translate(285, 745)">
        <rect x={-165} y={-165} width={330} height={330} rx={22} fill="#111827" stroke={dirty ? '#F59E0B' : '#38BDF8'} strokeWidth={3.5} />
        <text x={0} y={-190} textAnchor="middle" fill={dirty ? '#FBBF24' : '#38BDF8'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          KAVRAMA & ATF YAĞI
        </text>

        {/* Oil Sump Fill (cherry red fresh -> muddy burnt dark brown) */}
        <rect
          x={-145}
          y={-35}
          width={290}
          height={180}
          rx={14}
          fill={dirty ? '#291D14' : '#9F1239'}
          fillOpacity={0.85}
        />

        {/* Rotating Planetary Clutch Drum */}
        <circle cx={0} cy={-35} r={54} fill="#1E293B" stroke="#94A3B8" strokeWidth={4} />
        {gearTeeth.map((t, idx) => (
          <line key={`gt-${idx}`} x1={t.x1} y1={t.y1 - 35} x2={t.x2} y2={t.y2 - 35} stroke="#CBD5E1" strokeWidth={7} strokeLinecap="round" />
        ))}
        <circle cx={0} cy={-35} r={20} fill="#38BDF8" />

        {/* Metallic & Friction Dust Particles suspended cleanly above bottom label */}
        {dirty &&
          [-95, -55, -15, 25, 65, 102].map((dx, idx) => (
            <circle
              key={`dust-${idx}`}
              cx={dx}
              cy={42 + (idx % 2) * 30}
              r={6}
              fill="#78716C"
              stroke="#F59E0B"
              strokeWidth={1.5}
            />
          ))}

        <text x={0} y={128} textAnchor="middle" fill={dirty ? '#F87171' : '#FDA4AF'} fontFamily={MONO} fontSize={17.5} fontWeight={900}>
          {dirty ? 'BALATA TOZU YAĞI KİRLETTİ!' : 'KİRAZ KIRMIZISI TEMİZ ATF'}
        </text>
      </g>

      {/* Oil Feed Pipe */}
      <rect x={450} y={730} width={150} height={30} fill="#1E293B" stroke={sticky ? '#EF4444' : '#38BDF8'} strokeWidth={3} />
      <rect x={450} y={735} width={150} height={20} fill={dirty ? '#451A03' : '#BE123C'} />

      {/* Right: Hydraulic Valve Body + Micro Solenoid Spool */}
      <g transform="translate(785, 745)">
        <rect x={-175} y={-165} width={350} height={330} rx={22} fill="#111827" stroke={sticky ? '#EF4444' : '#334155'} strokeWidth={3.5} />
        <text x={0} y={-190} textAnchor="middle" fill={sticky ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          HİDROLİK BEYİN SOLENOİDİ
        </text>

        {/* Micro Valve Bore */}
        <rect x={-135} y={-52} width={270} height={74} rx={10} fill="#1E293B" stroke="#64748B" strokeWidth={3} />

        {/* Sludge buildup clogging solenoid lands */}
        {sticky && (
          <g>
            <rect x={-48} y={-48} width={96} height={14} fill="#1C1917" />
            <rect x={-48} y={4} width={96} height={14} fill="#1C1917" />
          </g>
        )}

        {/* Reciprocating Spool Piston */}
        <g transform={`translate(${spoolTravel}, -15)`}>
          <rect x={-72} y={-16} width={144} height={32} rx={6} fill={sticky ? '#EF4444' : '#38BDF8'} stroke="#F8FAFC" strokeWidth={2} />
          <rect x={-16} y={-24} width={24} height={48} rx={3} fill="#CBD5E1" />
          <rect x={36} y={-24} width={24} height={48} rx={3} fill="#CBD5E1" />
        </g>

        <text x={0} y={78} textAnchor="middle" fill={sticky ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={21} fontWeight={900}>
          {sticky ? 'VALF TAKILI KALDI!' : 'HASSAS BASINÇ KONTROLÜ'}
        </text>
        <text x={0} y={118} textAnchor="middle" fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {sticky ? 'SOĞUKKEN VİTES VURUNTUSU!' : 'PÜRÜZSÜZ VİTES GEÇİŞİ'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={sticky ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          KULLANIM KİLOMETRESİ
        </text>
        <text x={26} y={114} fill={sticky ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={44} fontWeight={900}>
          {kmDisplay.toLocaleString('tr-TR')} KM
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {sticky ? '● VİSKOZİTE BOZULDU (VURUNTU!)' : '● ONAYLI YAĞ KORUMASI'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          DEĞİŞİM ARALIĞI
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={44} fontWeight={900}>
          60-80 BİN KM
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          ● ÖMÜRLÜK YAĞ EFSANESİNE KANMA
        </text>
      </g>
    </svg>
  );
};
