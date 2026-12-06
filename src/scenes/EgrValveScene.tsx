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

export const EgrValveScene: React.FC<Props> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fRecirc = sceneStart(episode, 'recirc_15', 4.5, fps);
  const fJam = sceneStart(episode, 'soot_jam', 10.5, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  const sootAt = (f: number): number => {
    if (f < fRecirc) return 0.08;
    if (f < fJam) return lerp(0.08, 0.42, ss(f, fRecirc, fJam, 0, 1));
    if (f < fDecision) return lerp(0.42, 0.96, ss(f, fJam, fJam + 32, 0, 1));
    return lerp(0.96, 0.08, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const liftAt = (f: number): number => {
    if (f < fRecirc) return 0.05;
    if (f < fJam) return lerp(0.05, 0.35, ss(f, fRecirc, fRecirc + 26, 0, 1));
    if (f < fDecision) return lerp(0.35, 0.88, ss(f, fJam, fJam + 28, 0, 1));
    return lerp(0.88, 0.05, ss(f, fDecision, fDecision + 34, 0, 1));
  };

  const soot = loopTail.isInTail ? lerp(sootAt(sampleFrame), sootAt(0), loopTail.ease) : sootAt(sampleFrame);
  const valveLift = loopTail.isInTail ? lerp(liftAt(sampleFrame), liftAt(0), loopTail.ease) : liftAt(sampleFrame);

  const jamActive = soot > 0.65;
  const recircPct = Math.round(lerp(2, 42, valveLift));
  const phaseSec = sampleFrame / fps;

  // Shudder engine intake bar when jammed open
  const stumbleOffset = jamActive ? Math.sin(phaseSec * 24) * 5 * (1 - loopTail.ease) : 0;

  // Gas particles travelling purely in external ducts between exhaust box edge (300) and intake box edge (780)
  const particleCount = 8;
  const particles = Array.from({length: particleCount}, (_, i) => {
    const rawT = ((phaseSec * (jamActive ? 0.95 : 0.65) + i / particleCount) % 1 + 1) % 1;
    let px = 310 + rawT * 460;
    let py = 740;
    if (rawT < 0.32) {
      px = lerp(310, 445, rawT / 0.32);
      py = lerp(788, 710, rawT / 0.32);
    } else if (rawT < 0.68) {
      px = lerp(445, 635, (rawT - 0.32) / 0.36);
      py = 710 - Math.sin(((rawT - 0.32) / 0.36) * Math.PI) * 24;
    } else {
      px = lerp(635, 770, (rawT - 0.68) / 0.32);
      py = lerp(710, 788, (rawT - 0.68) / 0.32);
    }
    const visible = valveLift > 0.14 || i % 3 === 0;
    return {px, py, visible, rawT};
  });

  const pintleDrop = valveLift * 38;
  const sootThickness = soot * 24;

  return (
    <svg width={1080} height={1920} viewBox="0 0 1080 1920" style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}>
      {/* Top Technical Title */}
      <text x={540} y={448} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={22} fontWeight={800}>
        EGZOZ GERİ DÖNÜŞ (EGR) VALFİ KESİTİ
      </text>

      {/* Left: Exhaust Manifold Chamber */}
      <g transform="translate(190, 800)">
        <rect x={-110} y={-95} width={220} height={190} rx={22} fill="#1C1917" stroke="#F97316" strokeWidth={4} />
        <rect x={-92} y={-75} width={184} height={150} rx={14} fill="#431407" opacity={0.8} />
        <text x={0} y={-118} textAnchor="middle" fill="#FB923C" fontFamily={MONO} fontSize={21} fontWeight={800}>
          EGZOZ MANİFOLDU
        </text>
        <text x={0} y={-10} textAnchor="middle" fill="#FDBA74" fontFamily={MONO} fontSize={28} fontWeight={900}>
          YANMIŞ GAZ
        </text>
        <text x={0} y={32} textAnchor="middle" fill="#FED7AA" fontFamily={MONO} fontSize={19} fontWeight={700}>
          İS + YAĞ BUHARI
        </text>
      </g>

      {/* Connecting Ducts through EGR Body */}
      <path d="M 300 795 L 445 710 L 635 710 L 780 795" fill="none" stroke="#334155" strokeWidth={54} strokeLinecap="round" strokeLinejoin="round" />
      <path
        d="M 300 795 L 445 710 L 635 710 L 780 795"
        fill="none"
        stroke={jamActive ? '#292524' : '#0F172A'}
        strokeWidth={40}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Soot crust lining the passage walls */}
      {soot > 0.15 && (
        <path
          d="M 330 778 L 445 710 L 635 710 L 750 778"
          fill="none"
          stroke="#1C1917"
          strokeWidth={10 + sootThickness * 0.65}
          strokeDasharray="16 8"
          opacity={0.92}
        />
      )}

      {/* Center: Cutaway EGR Valve Body & Solenoid Actuator */}
      <g transform="translate(540, 650)">
        {/* Solenoid top cap */}
        <rect x={-72} y={-160} width={144} height={88} rx={14} fill="#0F172A" stroke="#38BDF8" strokeWidth={4} />
        <text x={0} y={-110} textAnchor="middle" fill="#38BDF8" fontFamily={MONO} fontSize={19} fontWeight={800}>
          EGR BOBİNİ
        </text>
        {/* Return coil spring */}
        <path
          d={`M -22 -72 L 22 ${-60 + pintleDrop * 0.25} L -22 ${-48 + pintleDrop * 0.5} L 22 ${-36 + pintleDrop * 0.75} L -22 ${-24 + pintleDrop}`}
          fill="none"
          stroke="#94A3B8"
          strokeWidth={4}
        />
        {/* Valve body cutaway */}
        <rect x={-98} y={-72} width={196} height={175} rx={18} fill="#111827" fillOpacity={0.94} stroke={jamActive ? '#EF4444' : '#64748B'} strokeWidth={4} />
        {/* Valve seat */}
        <rect x={-86} y={48} width={54} height={16} rx={4} fill="#475569" />
        <rect x={32} y={48} width={54} height={16} rx={4} fill="#475569" />

        {/* Caked Soot Wedged Inside Valve Seat */}
        {soot > 0.3 && (
          <g>
            <ellipse cx={-34} cy={58} rx={18} ry={8 + soot * 7} fill="#0C0A09" stroke="#78350F" strokeWidth={2.5} />
            <ellipse cx={34} cy={58} rx={18} ry={8 + soot * 7} fill="#0C0A09" stroke="#78350F" strokeWidth={2.5} />
          </g>
        )}

        {/* Pintle Stem & Poppet Valve */}
        <rect x={-7} y={-70} width={14} height={122 + pintleDrop} rx={4} fill="#E2E8F0" />
        <polygon
          points={`-36,${60 + pintleDrop} 36,${60 + pintleDrop} 24,${44 + pintleDrop} -24,${44 + pintleDrop}`}
          fill={jamActive ? '#EF4444' : '#F59E0B'}
          stroke="#F8FAFC"
          strokeWidth={2}
        />
        <text x={0} y={168} textAnchor="middle" fill={jamActive ? '#F87171' : '#FBBF24'} fontFamily={MONO} fontSize={20} fontWeight={800}>
          {jamActive ? 'KURUM VALFİ AÇIK KİLİTLEDİ!' : `VALF AÇIKLIĞI: %${recircPct}`}
        </text>
      </g>

      {/* Moving Gas / Soot Particles */}
      {particles.map(
        (p, idx) =>
          p.visible && (
            <circle
              key={`egr-p-${idx}`}
              cx={p.px}
              cy={p.py}
              r={jamActive ? 9 : 6}
              fill={jamActive ? '#57534E' : '#F59E0B'}
              stroke={jamActive ? '#EF4444' : '#FEF3C7'}
              strokeWidth={2}
              opacity={0.92}
            />
          ),
      )}

      {/* Right: Intake Manifold & Cylinder Breathing */}
      <g transform={`translate(${890 + stumbleOffset}, 800)`}>
        <rect x={-110} y={-95} width={220} height={190} rx={22} fill="#0F172A" stroke={jamActive ? '#EF4444' : '#34D399'} strokeWidth={4} />
        <rect
          x={-92}
          y={-75}
          width={184}
          height={150}
          rx={14}
          fill={jamActive ? '#292524' : '#064E3B'}
          opacity={0.78}
        />
        <text x={0} y={-118} textAnchor="middle" fill={jamActive ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={21} fontWeight={800}>
          EMME MANİFOLDU
        </text>
        <text x={0} y={-8} textAnchor="middle" fill={jamActive ? '#FCA5A5' : '#A7F3D0'} fontFamily={MONO} fontSize={26} fontWeight={900}>
          {jamActive ? 'OKSİJENSİZ!' : 'TEMİZ HAVA'}
        </text>
        <text x={0} y={32} textAnchor="middle" fill={jamActive ? '#F87171' : '#6EE7B7'} fontFamily={MONO} fontSize={19} fontWeight={700}>
          {jamActive ? 'TEKLİYOR + DUMAN' : 'VERİMLİ YANMA'}
        </text>
      </g>

      {/* Bottom Instrument Cards */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke={jamActive ? '#EF4444' : '#334155'} strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          EGZOZ GERİ DÖNÜŞÜ
        </text>
        <text x={26} y={112} fill={jamActive ? '#EF4444' : '#F59E0B'} fontFamily={MONO} fontSize={44} fontWeight={900}>
          {jamActive ? 'AÇIK KİLİT!' : `%${recircPct} AKIŞ`}
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {jamActive ? '● KATRAN MİLİ SIKIŞTIRDI' : '● NORMAL ISIL KONTROL'}
        </text>
      </g>

      <g transform="translate(560, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={21} fontWeight={700}>
          MOTOR ÇALIŞMA DURUMU
        </text>
        <text x={26} y={112} fill={jamActive ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={40} fontWeight={900}>
          {jamActive ? 'RÖLANTİ TEKLER' : 'STABİL ÇEKİŞ'}
        </text>
        <text x={26} y={168} fill="#CBD5E1" fontFamily={MONO} fontSize={19} fontWeight={700}>
          {jamActive ? '● İPTAL ETME, SÖK TEMİZLE' : '● TEMİZ EMME + DÜŞÜK İS'}
        </text>
      </g>
    </svg>
  );
};
