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

export const SparkPlugGapScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fGap = sceneStart(episode, 'gap_wear', 4.6, fps);
  const fMisfire = sceneStart(episode, 'misfire_coil', 10.6, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  const gapAt = (f: number): number => {
    if (f < fGap) return 0.8;
    if (f < fMisfire) return lerp(0.8, 1.3, ss(f, fGap, fMisfire, 0, 1));
    if (f < fDecision) return 1.3;
    return lerp(1.3, 0.8, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const coilHeatAt = (f: number): number => {
    if (f < fGap) return 0.15;
    if (f < fMisfire) return lerp(0.15, 0.55, ss(f, fGap, fMisfire, 0, 1));
    if (f < fDecision) return lerp(0.55, 0.98, ss(f, fMisfire, fMisfire + 34, 0, 1));
    return lerp(0.98, 0.15, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const gapMm = loopTail.isInTail ? lerp(gapAt(sampleFrame), gapAt(0), loopTail.ease) : gapAt(sampleFrame);
  const coilHeat = loopTail.isInTail ? lerp(coilHeatAt(sampleFrame), coilHeatAt(0), loopTail.ease) : coilHeatAt(sampleFrame);
  const misfire = gapMm >= 1.15;

  // Periodic ignition pulse cycle
  const cycle = (sampleFrame % 24) / 24;
  const sparkFlash = cycle < 0.32 ? 1 - cycle / 0.32 : 0;
  // When worn gap, spark skips every other cycle and flickers weakly
  const skipCycle = Math.floor(sampleFrame / 24) % 2 === 1;
  const sparkVisible = misfire ? (!skipCycle && sparkFlash > 0.25) : sparkFlash > 0.1;

  // Visual erosion increases gap distance between center electrode and L strap
  const visualGapPx = lerp(18, 44, (gapMm - 0.8) / 0.5);

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      <text x={540} y={448} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
        BUJİ TIRNAK ARALIĞI VE ATEŞLEME BOBİNİ YÜKÜ
      </text>

      {/* Left: Cutaway Spark Plug + Electrode Gap Zoom */}
      <g transform="translate(360, 725)">
        {/* Cylinder Head Housing Wall */}
        <rect x={-165} y={-40} width={330} height={240} rx={20} fill="#111827" stroke={misfire ? '#EF4444' : '#38BDF8'} strokeWidth={3.5} />

        {/* Ceramic Insulator Ribs */}
        <rect x={-32} y={-230} width={64} height={125} rx={10} fill="#F1F5F9" stroke="#94A3B8" strokeWidth={3} />
        {[-205, -180, -155].map((ry, i) => (
          <rect key={`rib-${i}`} x={-38} y={ry} width={76} height={12} rx={5} fill="#E2E8F0" stroke="#CBD5E1" strokeWidth={1.5} />
        ))}
        {/* Steel Hex & Threads */}
        <rect x={-46} y={-105} width={92} height={46} rx={6} fill="#64748B" stroke="#CBD5E1" strokeWidth={2.5} />
        <rect x={-36} y={-59} width={72} height={74} rx={4} fill="#475569" stroke="#94A3B8" strokeWidth={2} />

        {/* Center Electrode (erodes shorter when gap opens) */}
        <rect
          x={-9}
          y={15}
          width={18}
          height={lerp(36, 16, (gapMm - 0.8) / 0.5)}
          rx={2}
          fill={misfire ? '#F59E0B' : '#38BDF8'}
        />

        {/* L-shaped Ground Electrode Strap */}
        <path
          d={`M 26 15 L 26 ${36 + visualGapPx} L -16 ${36 + visualGapPx}`}
          fill="none"
          stroke="#CBD5E1"
          strokeWidth={12}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Plasma Spark Arc */}
        {sparkVisible && (
          <path
            d={`M 0 ${lerp(50, 30, (gapMm - 0.8) / 0.5)} L ${misfire ? 9 : 4} ${32 + visualGapPx * 0.45} L -4 ${32 + visualGapPx * 0.72} L 0 ${30 + visualGapPx}`}
            fill="none"
            stroke={misfire ? '#F97316' : '#38BDF8'}
            strokeWidth={misfire ? 3 : 6}
            strokeLinecap="round"
          />
        )}

        {/* Gap Measurement Dimension Bracket */}
        <line x1={-66} y1={lerp(50, 30, (gapMm - 0.8) / 0.5)} x2={-66} y2={36 + visualGapPx} stroke="#FBBF24" strokeWidth={3} />
        <text x={-120} y={56 + visualGapPx * 0.4} textAnchor="middle" fill="#FBBF24" fontFamily={MONO} fontSize={20} fontWeight={900}>
          {gapMm.toFixed(1)}mm
        </text>

        {/* Raw Fuel Droplets Escaping Unburned on Misfire */}
        {misfire && (
          <g>
            {[-70, 0, 72].map((dx, idx) => (
              <circle
                key={`drop-${idx}`}
                cx={dx}
                cy={125 + ((sampleFrame * 4 + idx * 20) % 45)}
                r={8}
                fill="#F59E0B"
                stroke="#EF4444"
                strokeWidth={2}
              />
            ))}
            <text x={0} y={182} textAnchor="middle" fill="#F87171" fontFamily={MONO} fontSize={19} fontWeight={800}>
              ÇİĞ YAKIT EGZOZA KAÇIYOR!
            </text>
          </g>
        )}
        {!misfire && (
          <text x={0} y={172} textAnchor="middle" fill="#34D399" fontFamily={MONO} fontSize={20} fontWeight={800}>
            TAM KIVILCIM & TEMİZ YANMA
          </text>
        )}
      </g>

      {/* Right: Ignition Coil Overheat & Voltage Stress Panel */}
      <g transform="translate(805, 725)">
        <rect x={-165} y={-230} width={330} height={430} rx={22} fill="#111827" stroke={coilHeat > 0.65 ? '#EF4444' : '#334155'} strokeWidth={3.5} />
        <text x={0} y={-188} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={21} fontWeight={800}>
          ATEŞLEME BOBİNİ
        </text>

        {/* Coil Windings Visual */}
        <rect x={-72} y={-150} width={144} height={155} rx={14} fill="#1E293B" stroke={coilHeat > 0.65 ? '#EF4444' : '#38BDF8'} strokeWidth={4} />
        {[-125, -100, -75, -50, -25].map((wy, i) => (
          <line
            key={`coil-${i}`}
            x1={-55}
            y1={wy}
            x2={55}
            y2={wy}
            stroke={coilHeat > 0.65 ? '#EF4444' : '#F59E0B'}
            strokeWidth={8}
            strokeLinecap="round"
          />
        ))}

        {/* Voltage Needed Bar */}
        <text x={0} y={42} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={19} fontWeight={700}>
          BOBİN TERMAL YÜKÜ
        </text>
        <rect x={-120} y={62} width={240} height={28} rx={8} fill="#0F172A" stroke="#475569" strokeWidth={2} />
        <rect
          x={-116}
          y={66}
          width={Math.max(16, Math.round(232 * coilHeat))}
          height={20}
          rx={6}
          fill={coilHeat > 0.65 ? '#EF4444' : '#34D399'}
        />
        <text x={0} y={138} textAnchor="middle" fill={coilHeat > 0.65 ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={22} fontWeight={900}>
          {coilHeat > 0.65 ? 'AŞIRI ISINMA / YANMA!' : 'NORMAL VOLTAJ (12kV)'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={misfire ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          BUJİ TIRNAK ARALIĞI
        </text>
        <text x={26} y={114} fill={misfire ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={50} fontWeight={900}>
          {gapMm.toFixed(1)} MM
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {misfire ? '● %15 YAKIT FAZLA TÜKETİLİR' : '● FABRİKA ÖLÇÜSÜ: 0.8 MM'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          KULLANIM ÖMRÜ KURALI
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={44} fontWeight={900}>
          ZAMANINDA DEĞİŞ
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          ● BOBİN VE KATALİZÖRÜ KORU
        </text>
      </g>
    </svg>
  );
};
