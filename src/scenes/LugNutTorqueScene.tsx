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

export const LugNutTorqueScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fStretch = sceneStart(episode, 'bolt_stretch', 4.5, fps);
  const fSnap = sceneStart(episode, 'snap_hazard', 10.4, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  const torqueAt = (f: number): number => {
    if (f < fStretch) return 110;
    if (f < fSnap) return lerp(110, 250, ss(f, fStretch, fStretch + 34, 0, 1));
    if (f < fDecision) return 250;
    return lerp(250, 110, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const snapAt = (f: number): number => {
    if (f < fSnap) return 0;
    if (f < fDecision) return ss(f, fSnap + 12, fSnap + 36, 0, 1);
    return lerp(1, 0, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const torqueNm = Math.round(loopTail.isInTail ? lerp(torqueAt(sampleFrame), torqueAt(0), loopTail.ease) : torqueAt(sampleFrame));
  const snapFactor = loopTail.isInTail ? lerp(snapAt(sampleFrame), snapAt(0), loopTail.ease) : snapAt(sampleFrame);
  const overTorque = torqueNm >= 165;
  const boltBroken = snapFactor >= 0.65;

  // Star sequence 5-bolt hub positions (1 -> 3 -> 5 -> 2 -> 4 -> 1)
  const hubR = 92;
  const boltAngles = [-90, -18, 54, 126, 198];
  const bolts = boltAngles.map((deg, idx) => {
    const r = (deg * Math.PI) / 180;
    return {x: Math.cos(r) * hubR, y: Math.sin(r) * hubR, label: idx + 1};
  });
  // Star tightening path connecting 1(0) -> 3(2) -> 5(4) -> 2(1) -> 4(3) -> 1(0)
  const starPts = [bolts[0], bolts[2], bolts[4], bolts[1], bolts[3], bolts[0]]
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');

  // Bolt necking / elongation
  const stretchPx = ((torqueNm - 110) / 140) * 28;
  const neckThick = lerp(26, 15, (torqueNm - 110) / 140);

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      <text x={540} y={448} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
        BİJON TORKU (110 NM vs 250 NM) VE YILDIZ SIKMA SIRASI
      </text>

      {/* Left: 5-Lug Wheel Hub Star Tightening Diagram */}
      <g transform="translate(295, 745)">
        <circle cx={0} cy={0} r={150} fill="#111827" stroke={overTorque ? '#F59E0B' : '#38BDF8'} strokeWidth={5} />
        <circle cx={0} cy={0} r={42} fill="#1E293B" stroke="#64748B" strokeWidth={4} />

        {/* Star tightening sequence lines */}
        <polyline
          points={starPts}
          fill="none"
          stroke={overTorque ? '#EF4444' : '#34D399'}
          strokeWidth={4}
          strokeDasharray="10 6"
        />

        {bolts.map((b, idx) => (
          <g key={`hub-b-${idx}`} transform={`translate(${b.x}, ${b.y})`}>
            <circle
              cx={0}
              cy={0}
              r={22}
              fill={boltBroken && idx === 0 ? '#7F1D1D' : '#1E293B'}
              stroke={overTorque ? '#EF4444' : '#34D399'}
              strokeWidth={3.5}
            />
            <text x={0} y={7} textAnchor="middle" fill="#F8FAFC" fontFamily={MONO} fontSize={20} fontWeight={900}>
              {b.label}
            </text>
          </g>
        ))}

        <text x={0} y={-176} textAnchor="middle" fill="#38BDF8" fontFamily={MONO} fontSize={21} fontWeight={800}>
          YILDIZ SIRA (1-3-5-2-4)
        </text>
        <text x={0} y={190} textAnchor="middle" fill={overTorque ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={20} fontWeight={800}>
          {overTorque ? 'SIRASIZ SIKMA JANTI KASAR!' : 'EŞİT OTURMA YÜZEYİ'}
        </text>
      </g>

      {/* Right: Cutaway Lug Bolt Tensile Yield & Shear */}
      <g transform="translate(780, 745)">
        <rect x={-185} y={-185} width={370} height={370} rx={22} fill="#111827" stroke={overTorque ? '#EF4444' : '#334155'} strokeWidth={3.5} />
        <text x={0} y={-146} textAnchor="middle" fill={overTorque ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          CİVATA ÇELİK KESİTİ
        </text>

        {/* Hub flange + Wheel rim plates */}
        <rect x={-130} y={-40} width={52} height={115} rx={6} fill="#334155" stroke="#64748B" strokeWidth={2.5} />
        <rect x={-74} y={-40} width={44} height={115} rx={6} fill="#475569" stroke="#94A3B8" strokeWidth={2.5} />

        {/* Bolt head & stretched/sheared shank */}
        <g transform={`translate(0, 18)`}>
          {/* Bolt Flange & Head */}
          <rect x={-124} y={-24} width={22} height={48} rx={4} fill="#CBD5E1" />
          {/* Left half of shank */}
          <rect
            x={-102}
            y={-neckThick / 2}
            width={110 + stretchPx * 0.4}
            height={neckThick}
            rx={3}
            fill={overTorque ? '#EF4444' : '#94A3B8'}
          />
          {/* Right half shearing away if broken */}
          <g transform={`translate(${boltBroken ? 18 * snapFactor : 0}, ${boltBroken ? 22 * snapFactor : 0}) rotate(${boltBroken ? 14 * snapFactor : 0})`}>
            <rect
              x={8 + stretchPx * 0.4}
              y={-neckThick / 2}
              width={78 + stretchPx * 0.6}
              height={neckThick}
              rx={3}
              fill={overTorque ? '#F87171' : '#CBD5E1'}
            />
            {/* Conical lug nut */}
            <polygon points={`${82 + stretchPx},-22 ${118 + stretchPx},-22 ${118 + stretchPx},22 ${82 + stretchPx},22 ${66 + stretchPx},12 ${66 + stretchPx},-12`} fill="#F59E0B" />
          </g>

          {boltBroken && (
            <path d="M 10 -26 L 0 -6 L 14 8 L 2 28" fill="none" stroke="#FEF08A" strokeWidth={4} />
          )}
        </g>

        <text x={0} y={136} textAnchor="middle" fill={overTorque ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={21} fontWeight={900}>
          {boltBroken ? 'CİVATA VİRAJDA KESİLİR!' : overTorque ? 'AŞIRI TORK DİŞİ SÜNDÜRÜR' : 'ELASTİK GERİLME SINIRI'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={overTorque ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          UYGULANAN TORK DEĞERİ
        </text>
        <text x={26} y={114} fill={overTorque ? '#EF4444' : '#34D399'} fontFamily={MONO} fontSize={50} fontWeight={900}>
          {torqueNm} NM
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {overTorque ? '● TABANCA CİVATAYI UZATTI!' : '● FABRİKA HEDEFİ: 110 NM'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          GÜVENLİK PROTOKOLÜ
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={42} fontWeight={900}>
          TORK ANAHTARI
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          ● 100 KM SONRA KONTROL ET
        </text>
      </g>
    </svg>
  );
};
