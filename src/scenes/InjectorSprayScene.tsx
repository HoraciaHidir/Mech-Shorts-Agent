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

export const InjectorSprayScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fPress = sceneStart(episode, 'pressure_2000', 4.6, fps);
  const fDrip = sceneStart(episode, 'drip_melt', 10.6, fps);
  const fDecision = sceneStart(episode, 'decision', 16.6, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  const damageAt = (f: number): number => {
    if (f < fPress) return 0.0;
    if (f < fDrip) return lerp(0.0, 0.25, ss(f, fPress, fDrip, 0, 1));
    if (f < fDecision) return lerp(0.25, 1.0, ss(f, fDrip, fDrip + 30, 0, 1));
    return lerp(1.0, 0.0, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const damage = loopTail.isInTail ? lerp(damageAt(sampleFrame), damageAt(0), loopTail.ease) : damageAt(sampleFrame);
  const dripping = damage >= 0.55;
  const phaseSec = sampleFrame / fps;

  // Piston reciprocation & droplet descent
  const pistonBob = Math.sin(phaseSec * 5.2) * 14 * (1 - loopTail.ease);
  const mistPulse = 0.72 + Math.sin(phaseSec * 12) * 0.22;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      <text x={540} y={448} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
        2000 BAR COMMON-RAIL ENJEKTÖR İĞNESİ VE PÜSKÜRTME
      </text>

      {/* Main Centered Cylinder Cutaway */}
      <g transform="translate(540, 745)">
        {/* Cylinder Sleeve Walls */}
        <rect x={-230} y={-235} width={460} height={465} rx={24} fill="#0F172A" stroke={dripping ? '#EF4444' : '#38BDF8'} strokeWidth={4} />

        {/* Common Rail Feed Pipe Entering Injector Top Outside Cylinder */}
        <rect x={-355} y={-215} width={317} height={36} rx={8} fill="#1E293B" stroke="#F59E0B" strokeWidth={3.5} />
        <text x={-328} y={-246} textAnchor="middle" fill="#FBBF24" fontFamily={MONO} fontSize={19} fontWeight={800}>
          2000 BAR RAIL HATTI
        </text>

        {/* Injector Body Mounted Vertically */}
        <rect x={-38} y={-225} width={76} height={155} rx={10} fill="#334155" stroke="#94A3B8" strokeWidth={3} />
        <rect x={-16} y={-70} width={32} height={46} rx={4} fill="#64748B" stroke="#CBD5E1" strokeWidth={2} />
        {/* Internal Needle Tip */}
        <polygon points="-7,-24 7,-24 0,-8" fill={dripping ? '#EF4444' : '#38BDF8'} />

        {/* Healthy Spray Mist Cone vs Heavy Melting Drip Stream */}
        {!dripping ? (
          <g opacity={mistPulse}>
            <polygon points="-4,-8 -135,95 135,95 4,-8" fill="#38BDF8" fillOpacity={0.28} />
            <polygon points="-3,-8 -85,95 85,95 3,-8" fill="#67E8F9" fillOpacity={0.38} />
            <text x={0} y={36} textAnchor="middle" fill="#E0F2FE" fontFamily={MONO} fontSize={20} fontWeight={800}>
              120 MİKRON SİS PÜSKÜRTME
            </text>
          </g>
        ) : (
          <g>
            {/* Heavy liquid droplets burning piston head */}
            {[-14, 0, 16].map((dx, idx) => (
              <circle
                key={`drip-${idx}`}
                cx={dx}
                cy={12 + ((sampleFrame * 5 + idx * 18) % 80)}
                r={10}
                fill="#F97316"
                stroke="#EF4444"
                strokeWidth={2.5}
              />
            ))}
            <text x={118} y={14} textAnchor="middle" fill="#F87171" fontFamily={MONO} fontSize={18} fontWeight={900}>
              İĞNE ÇİZİLDİ!
            </text>
            <text x={118} y={40} textAnchor="middle" fill="#FCA5A5" fontFamily={MONO} fontSize={16.5} fontWeight={800}>
              SİS YERİNE DAMLATIR
            </text>
          </g>
        )}

        {/* Piston Crown (with localized molten pit when dripping) */}
        <g transform={`translate(0, ${118 + pistonBob})`}>
          <rect x={-165} y={0} width={330} height={86} rx={12} fill="#475569" stroke={dripping ? '#EF4444' : '#94A3B8'} strokeWidth={3.5} />
          {/* Localized hot spot crater on piston crown */}
          {dripping && (
            <g>
              <ellipse cx={0} cy={8} rx={48} ry={16} fill="#DC2626" stroke="#FEF08A" strokeWidth={3} />
              <text x={0} y={54} textAnchor="middle" fill="#FCA5A5" fontFamily={MONO} fontSize={17} fontWeight={900}>
                PİSTON TEPESİ ERİR & DELİNİR!
              </text>
            </g>
          )}
          {!dripping && (
            <text x={0} y={52} textAnchor="middle" fill="#34D399" fontFamily={MONO} fontSize={17.5} fontWeight={800}>
              EŞİT YANMA & SAĞLAM PİSTON
            </text>
          )}
        </g>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={dripping ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          PÜSKÜRTME FORMU
        </text>
        <text x={26} y={114} fill={dripping ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={44} fontWeight={900}>
          {dripping ? 'DAMLATMA!' : '2000 BAR SİS'}
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {dripping ? '● SU VE TORTU İĞNEYİ BOZDU' : '● SAÇ TELİNDEN İNCE ATOMİZASYON'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          KORUMA REÇETESİ
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={42} fontWeight={900}>
          TEMİZ YAKIT
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          ● YAKIT FİLTRESİNİ AKSATMA
        </text>
      </g>
    </svg>
  );
};
