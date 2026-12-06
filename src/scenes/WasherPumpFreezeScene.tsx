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

export const WasherPumpFreezeScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fExpand = sceneStart(episode, 'ice_expand_9', 4.6, fps);
  const fCrack = sceneStart(episode, 'pump_crack', 10.6, fps);
  const fDecision = sceneStart(episode, 'decision', 16.6, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  const freezeAt = (f: number): number => {
    if (f < fExpand) return 0.0;
    if (f < fCrack) return lerp(0.0, 0.72, ss(f, fExpand, fCrack, 0, 1));
    if (f < fDecision) return lerp(0.72, 1.0, ss(f, fCrack, fCrack + 30, 0, 1));
    return lerp(1.0, 0.0, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const freeze = loopTail.isInTail ? lerp(freezeAt(sampleFrame), freezeAt(0), loopTail.ease) : freezeAt(sampleFrame);
  const frozen = freeze >= 0.45;
  const cracked = freeze >= 0.78;
  const tempC = Math.round(lerp(8, -10, freeze));
  const expandPct = (freeze * 9.0).toFixed(1);
  const bulgePx = freeze * 16;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      <text x={540} y={448} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
        SUYUN DONMA GENLEŞMESİ (+%9) VE POMPA ÇATLAMA RİSKİ
      </text>

      {/* Left: Washer Fluid Reservoir Tank */}
      <g transform="translate(290, 745)">
        {/* Tank Outer Shell flexing outward when frozen */}
        <rect
          x={-130 - bulgePx * 0.4}
          y={-155 - bulgePx * 0.3}
          width={260 + bulgePx * 0.8}
          height={310 + bulgePx * 0.6}
          rx={28}
          fill="#0F172A"
          stroke={cracked ? '#EF4444' : frozen ? '#67E8F9' : '#38BDF8'}
          strokeWidth={4.5}
        />

        {/* Liquid / Expanding Solid Ice Block inside */}
        <rect
          x={-114 - bulgePx * 0.35}
          y={-40 - freeze * 75}
          width={228 + bulgePx * 0.7}
          height={180 + freeze * 85}
          rx={18}
          fill={frozen ? '#A5F3FC' : '#0284C7'}
          fillOpacity={frozen ? 0.85 : 0.7}
          stroke={frozen ? '#E0F2FE' : '#38BDF8'}
          strokeWidth={3}
        />

        {/* Expansion Force Arrows */}
        {frozen && (
          <g>
            <line x1={-40} y1={-40} x2={-115} y2={-40} stroke="#EF4444" strokeWidth={5} />
            <line x1={40} y1={-40} x2={115} y2={-40} stroke="#EF4444" strokeWidth={5} />
            <line x1={0} y1={-55} x2={0} y2={-118} stroke="#EF4444" strokeWidth={5} />
            <text x={0} y={10} textAnchor="middle" fill="#0F172A" fontFamily={MONO} fontSize={24} fontWeight={900}>
              BUZ (+%{expandPct})
            </text>
            <text x={0} y={46} textAnchor="middle" fill="#7F1D1D" fontFamily={MONO} fontSize={19} fontWeight={900}>
              2000 BAR BASINÇ!
            </text>
          </g>
        )}
        {!frozen && (
          <text x={0} y={45} textAnchor="middle" fill="#E0F2FE" fontFamily={MONO} fontSize={18} fontWeight={800}>
            SIVI CAM SUYU ({tempC}°C)
          </text>
        )}

        <text x={0} y={-182} textAnchor="middle" fill={frozen ? '#67E8F9' : '#38BDF8'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          CAM SUYU DEPOSU ({tempC}°C)
        </text>
      </g>

      {/* Connecting Hose Tank -> Pump */}
      <rect x={432} y={770} width={175} height={36} rx={8} fill="#1E293B" stroke={cracked ? '#EF4444' : '#38BDF8'} strokeWidth={3.5} />
      <rect x={436} y={776} width={167} height={24} rx={5} fill={frozen ? '#A5F3FC' : '#0284C7'} opacity={0.85} />

      {/* Right: Electric Washer Pump Housing + Crack */}
      <g transform="translate(785, 745)">
        <rect
          x={-165}
          y={-155}
          width={330}
          height={310}
          rx={24}
          fill="#111827"
          stroke={cracked ? '#EF4444' : '#334155'}
          strokeWidth={4}
        />
        <text x={0} y={-182} textAnchor="middle" fill={cracked ? '#F87171' : '#94A3B8'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          PLASTİK POMPA GÖVDESİ
        </text>

        {/* Pump DC Motor Top + Impeller Chamber Bottom */}
        <rect x={-62} y={-110} width={124} height={95} rx={12} fill="#1E293B" stroke={cracked ? '#EF4444' : '#64748B'} strokeWidth={3.5} />
        <text x={0} y={-56} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={19} fontWeight={800}>
          12V MOTOR
        </text>

        {/* Lower Impeller Housing */}
        <circle cx={0} cy={30} r={54} fill={frozen ? '#67E8F9' : '#0369A1'} fillOpacity={0.35} stroke={cracked ? '#EF4444' : '#38BDF8'} strokeWidth={4} />
        <circle cx={0} cy={30} r={20} fill={cracked ? '#EF4444' : '#CBD5E1'} />

        {/* Plastic Housing Jagged Crack + Drip */}
        {cracked && (
          <g>
            <path d="M 28 -22 L 10 8 L 36 32 L 16 64 L 34 86" fill="none" stroke="#EF4444" strokeWidth={5} strokeLinecap="round" />
            <circle cx={42} cy={98} r={7} fill="#38BDF8" />
            <text x={0} y={136} textAnchor="middle" fill="#F87171" fontFamily={MONO} fontSize={17.5} fontWeight={900}>
              GÖVDE ÇATLADI • SİGORTA ATAR!
            </text>
          </g>
        )}
        {!cracked && (
          <text x={0} y={136} textAnchor="middle" fill="#34D399" fontFamily={MONO} fontSize={19} fontWeight={800}>
            SERBEST PERVANE DÖNÜŞÜ
          </text>
        )}
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={cracked ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          DONMA HACİM ARTIŞI
        </text>
        <text x={26} y={114} fill={frozen ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={44} fontWeight={900}>
          {frozen ? `+%${expandPct} BUZ` : '%0 SIVI HAL'}
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {cracked ? '● T BORU VE FİSKİYE DE YARILIR!' : '● ANTİFRİZLİ SU DONMAZ'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          KIŞ HAZIRLIĞI KURALI
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={40} fontWeight={900}>
          ANTİFRİZLİ KOY
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          ● DONDUYSA KOLU ASLA ZORLAMA
        </text>
      </g>
    </svg>
  );
};
