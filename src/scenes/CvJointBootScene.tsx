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

export const CvJointBootScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fTear = sceneStart(episode, 'boot_tear', 4.6, fps);
  const fDry = sceneStart(episode, 'dry_balls', 10.6, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  const wearAt = (f: number): number => {
    if (f < fTear) return 0.0;
    if (f < fDry) return lerp(0.0, 0.58, ss(f, fTear, fTear + 34, 0, 1));
    if (f < fDecision) return lerp(0.58, 1.0, ss(f, fDry, fDry + 30, 0, 1));
    return lerp(1.0, 0.0, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const turnAt = (f: number): number => {
    if (f < fTear) return 15;
    if (f < fDecision) return lerp(15, 42, ss(f, fTear, fDry, 0, 1));
    return lerp(42, 15, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const rawRot = (sampleFrame * 180) / fps;
  const spinDeg = loopTail.isInTail
    ? lerp(rawRot, nearestCongruentAngle(rawRot, 0, 60), loopTail.ease)
    : rawRot;

  const wear = loopTail.isInTail ? lerp(wearAt(sampleFrame), wearAt(0), loopTail.ease) : wearAt(sampleFrame);
  const turnDeg = Math.round(loopTail.isInTail ? lerp(turnAt(sampleFrame), turnAt(0), loopTail.ease) : turnAt(sampleFrame));

  const torn = wear >= 0.35;
  const dryGrit = wear >= 0.7;

  // 6 CV joint steel balls orbiting around joint cup
  const balls = Array.from({length: 6}, (_, i) => {
    const a = ((spinDeg + i * 60) * Math.PI) / 180;
    return {x: Math.cos(a) * 56, y: Math.sin(a) * 56};
  });

  // Clicking pulse on scored raceway
  const clickKnock = dryGrit ? Math.sin((spinDeg * Math.PI) / 30) * 6 * (1 - loopTail.ease) : 0;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      <text x={540} y={448} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
        DIŞ AKS KAFASI (CV JOINT) VE YIRTIK KÖRÜK ANALİZİ
      </text>

      {/* Main Cutaway Card */}
      <rect x={85} y={505} width={910} height={470} rx={24} fill="#0F172A" stroke={dryGrit ? '#EF4444' : '#334155'} strokeWidth={3.5} />

      {/* Left: Half-Shaft + Articulated Rubber Accordion Boot */}
      <g transform="translate(305, 740)">
        {/* Drive axle bar from transmission */}
        <rect x={-195} y={-20} width={220} height={40} rx={8} fill="#475569" stroke="#94A3B8" strokeWidth={3} />
        <text x={-95} y={-46} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={19} fontWeight={800}>
          AKS MİLİ
        </text>

        {/* Rubber Accordion CV Boot Ribs */}
        {[-35, -5, 25, 55, 85].map((bx, idx) => (
          <ellipse
            key={`rib-${idx}`}
            cx={bx}
            cy={0}
            rx={16}
            ry={48 + idx * 8}
            fill="#1C1917"
            stroke={torn && idx === 2 ? '#EF4444' : '#64748B'}
            strokeWidth={3.5}
          />
        ))}

        {/* Boot Tear + Centrifugal Grease Splash */}
        {torn && (
          <g>
            <path d="M 15 -68 L 28 -36 L 12 -18 L 32 8" fill="none" stroke="#EF4444" strokeWidth={5} />
            {/* Flying black grease droplets */}
            {[-1, 1].map((dir, i) => (
              <g key={`gr-${i}`}>
                <circle cx={25 + i * 28} cy={dir * (98 + ((sampleFrame * 3) % 40))} r={9} fill="#0C0A09" stroke="#F59E0B" strokeWidth={2.5} />
                <circle cx={58 - i * 16} cy={dir * (126 + ((sampleFrame * 4) % 35))} r={6} fill="#1C1917" stroke="#EF4444" strokeWidth={2} />
              </g>
            ))}
            <text x={25} y={-148} textAnchor="middle" fill="#F87171" fontFamily={MONO} fontSize={21} fontWeight={900}>
              KÖRÜK YIRTILDI → GRES FIRLAR!
            </text>
          </g>
        )}
        {!torn && (
          <text x={25} y={-148} textAnchor="middle" fill="#34D399" fontFamily={MONO} fontSize={21} fontWeight={800}>
            SAĞLAM LASTİK KÖRÜK (GRES DOLU)
          </text>
        )}
      </g>

      {/* Right: Articulated Outer CV Joint Cup & 6 Steel Balls Tilted by Turn Angle */}
      <g transform={`translate(${730 + clickKnock}, 740) rotate(${-turnDeg * 0.45})`}>
        {/* Outer Joint Bell Housing */}
        <circle cx={0} cy={0} r={116} fill="#1E293B" stroke={dryGrit ? '#EF4444' : '#38BDF8'} strokeWidth={6} />
        {/* Inner Star Race */}
        <circle cx={0} cy={0} r={82} fill="#0F172A" stroke="#64748B" strokeWidth={3} />

        {/* 6 Steel Ball Bearings */}
        {balls.map((b, idx) => (
          <circle
            key={`ball-${idx}`}
            cx={b.x}
            cy={b.y}
            r={16}
            fill={dryGrit ? '#EF4444' : '#CBD5E1'}
            stroke={dryGrit ? '#FEF08A' : '#475569'}
            strokeWidth={2.5}
          />
        ))}
        <circle cx={0} cy={0} r={28} fill="#334155" stroke="#94A3B8" strokeWidth={3} />

        {/* Output stub axle to wheel hub */}
        <rect x={112} y={-18} width={84} height={36} rx={6} fill="#64748B" stroke="#CBD5E1" strokeWidth={2.5} />
      </g>

      {/* Joint Status Annotation */}
      <text x={730} y={558} textAnchor="middle" fill={dryGrit ? '#F87171' : '#38BDF8'} fontFamily={MONO} fontSize={21} fontWeight={800}>
        {dryGrit ? 'KUM GİRDİ → TAK TAK VURUNTU!' : `AKS AÇISI: ${turnDeg}° SAĞLAM BİLYE`}
      </text>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={dryGrit ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          AKS KAFASI DURUMU
        </text>
        <text x={26} y={114} fill={dryGrit ? '#EF4444' : torn ? '#F59E0B' : '#34D399'} fontFamily={MONO} fontSize={44} fontWeight={900}>
          {dryGrit ? 'KURU & OYUK!' : torn ? 'GRES KAÇAĞI!' : 'TAM YAĞLI'}
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {dryGrit ? '● TAM TURDA KIRILMA RİSKİ' : '● JANT İÇİNDE YAĞ LEKESİNE BAK'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          ERKEN MÜDAHALE FARKI
        </text>
        <text x={26} y={114} fill="#38BDF8" fontFamily={MONO} fontSize={40} fontWeight={900}>
          KÖRÜĞÜ YENİLE
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          ● SES YOKSA SADECE KÖRÜK YETER
        </text>
      </g>
    </svg>
  );
};
