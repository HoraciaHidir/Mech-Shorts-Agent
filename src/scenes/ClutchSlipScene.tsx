import React from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {getLoopTailState, lerp, nearestCongruentAngle} from '../utils/loopTail';

interface ClutchSlipSceneProps {
  episode: EpisodeData;
  overrideFrame?: number;
}

function sceneStart(episode: EpisodeData, id: string, fallbackSec: number, fps: number): number {
  const sc = episode.timeline?.scenes?.find((s) => s.id === id);
  return sc ? sc.start_frame : Math.round(fallbackSec * fps);
}

function smoothStep(frame: number, start: number, end: number, from = 0, to = 1): number {
  if (end <= start) return frame >= start ? to : from;
  return interpolate(frame, [start, end], [from, to], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
}

const MONO = 'ui-monospace, monospace';
const BOLT_PERIOD_DEG = 60; // 6-bolt symmetrical flywheel/damper pattern

/**
 * Clutch Slip & 600°C Overheat Cutaway (Dark Matte Studio):
 * Left: Engine Flywheel (constant RPM)
 * Center: Friction Clutch Disc (torsion springs + lining)
 * Right: Pressure Plate + Diaphragm Spring + Release Bearing + Pedal Gauge
 *
 * Hook: Half-clutch slip starts, smoke & glow hint.
 * Slip Friction: Pressure plate partially open -> flywheel & disc spin at mismatched speeds.
 * Heat 600: Friction interface hits 600°C, glazing & rising heat particles.
 * Decision: Neutral + foot off pedal -> full clamp / zero slip, temperature cools down -> 42-frame loop tail.
 */
export const ClutchSlipScene: React.FC<ClutchSlipSceneProps> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fSlip = sceneStart(episode, 'slip_friction', 4.0, fps);
  const fHeat = sceneStart(episode, 'heat_600', 10.0, fps);
  const fDecision = sceneStart(episode, 'decision', 16.5, fps);
  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Pedal & slip state as pure function of frame f
  const pedalRatioAt = (f: number): number => {
    if (f < fSlip) return 0.45 + 0.05 * Math.sin((f / fps) * 3.0); // half-clutch hook
    if (f < fDecision) return 0.52; // held at half-clutch bite point
    return smoothStep(f, fDecision, fDecision + 24, 0.52, 0.0); // foot off pedal!
  };

  const slipIntensityAt = (f: number): number => {
    if (f < fSlip) return 0.35;
    if (f < fHeat) return smoothStep(f, fSlip, fSlip + 20, 0.35, 0.78);
    if (f < fDecision) return smoothStep(f, fHeat, fHeat + 24, 0.78, 1.0);
    return smoothStep(f, fDecision, fDecision + 26, 1.0, 0.0);
  };

  const flyDegPerSec = () => 340;
  const discDegPerSec = (f: number) => {
    const slip = slipIntensityAt(f);
    return 340 * (1 - 0.68 * slip); // mismatched speed during half-clutch
  };

  // Deterministic angle integration
  let rawFlyTheta = 0;
  let rawDiscTheta = 0;
  for (let k = 0; k < sampleFrame; k++) {
    rawFlyTheta += flyDegPerSec() / fps;
    rawDiscTheta += discDegPerSec(k) / fps;
  }

  const flyTheta = loopTail.isInTail
    ? lerp(rawFlyTheta, nearestCongruentAngle(rawFlyTheta, 0, BOLT_PERIOD_DEG), loopTail.ease)
    : rawFlyTheta;
  const discTheta = loopTail.isInTail
    ? lerp(rawDiscTheta, nearestCongruentAngle(rawDiscTheta, 0, BOLT_PERIOD_DEG), loopTail.ease)
    : rawDiscTheta;

  const rawPedal = pedalRatioAt(sampleFrame);
  const pedalRatio = loopTail.isInTail ? lerp(rawPedal, pedalRatioAt(0), loopTail.ease) : rawPedal;

  const rawSlip = slipIntensityAt(sampleFrame);
  const slip = loopTail.isInTail ? lerp(rawSlip, slipIntensityAt(0), loopTail.ease) : rawSlip;

  // Temperature: starts warm (180°C in hook), climbs to 600°C in heat_600, cools to 95°C in decision
  const rawTempC =
    sampleFrame < fSlip
      ? 180 + 40 * smoothStep(sampleFrame, 0, fSlip, 0, 1)
      : sampleFrame < fHeat
        ? lerp(220, 410, smoothStep(sampleFrame, fSlip, fHeat, 0, 1))
        : sampleFrame < fDecision
          ? lerp(410, 600, smoothStep(sampleFrame, fHeat, fHeat + 45, 0, 1))
          : lerp(600, 95, smoothStep(sampleFrame, fDecision, fDecision + 55, 0, 1));
  const tempC = Math.round(loopTail.isInTail ? lerp(rawTempC, 180, loopTail.ease) : rawTempC);

  const heatNorm = Math.max(0, Math.min(1, (tempC - 120) / 480));
  const glowColor =
    heatNorm > 0.7
      ? '#FF3B30'
      : heatNorm > 0.35
        ? '#FF7A00'
        : '#38BDF8';

  // Layout constants (safe center band y: 390..1280)
  const CY = 735;
  const FLY_X = 270;
  const DISC_X = 435;
  const PLATE_X = 540 + pedalRatio * 48; // shifts right slightly when pedal pressed (half gap)
  const BEARING_X = 760 - pedalRatio * 55; // release bearing pushes left toward diaphragm

  const R_OUTER = 235;
  const R_INNER = 92;

  const flyRpm = 2400;
  const discRpm = Math.round(flyRpm * (1 - 0.68 * slip));

  // Heat particles rising from friction gap
  const particles = Array.from({length: 8}, (_, i) => {
    const phase = ((sampleFrame / fps) * 1.4 + i * 0.13) % 1;
    const px = 352 + Math.sin(i * 2.1 + phase * 5) * 14;
    const py = CY - 210 - phase * 150;
    const op = slip * (1 - phase) * 0.85;
    const rad = 5 + phase * 9;
    return {px, py, op, rad};
  });

  // Flywheel & disc vertical markers rotating in perspective (side-cutaway projection)
  const flyMarkers = Array.from({length: 6}, (_, i) => {
    const a = ((flyTheta + i * 60) * Math.PI) / 180;
    const yOff = Math.sin(a) * (R_OUTER - 32);
    const vis = Math.cos(a);
    return {yOff, vis};
  });

  const discMarkers = Array.from({length: 6}, (_, i) => {
    const a = ((discTheta + i * 60) * Math.PI) / 180;
    const yOff = Math.sin(a) * (R_OUTER - 58);
    const vis = Math.cos(a);
    return {yOff, vis};
  });

  return (
    <svg
      width={1080}
      height={1920}
      viewBox="0 0 1080 1920"
      style={{position: 'absolute', inset: 0, pointerEvents: 'none'}}
    >
      <defs>
        <radialGradient id="clutchHeatGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={glowColor} stopOpacity={0.55 * heatNorm + 0.08} />
          <stop offset="65%" stopColor="#FF6B00" stopOpacity={0.2 * heatNorm} />
          <stop offset="100%" stopColor="#0D1117" stopOpacity={0} />
        </radialGradient>
        <linearGradient id="steelBody" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="50%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
        <linearGradient id="liningGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={heatNorm > 0.55 ? '#F97316' : '#92400E'} />
          <stop offset="50%" stopColor={heatNorm > 0.65 ? '#EF4444' : '#B45309'} />
          <stop offset="100%" stopColor={heatNorm > 0.55 ? '#F97316' : '#78350F'} />
        </linearGradient>
      </defs>

      {/* Ambient Thermal Glow at Friction Interface */}
      <ellipse
        cx={(FLY_X + DISC_X) / 2 + 25}
        cy={CY}
        rx={260}
        ry={300}
        fill="url(#clutchHeatGlow)"
      />

      {/* Crankshaft Input (Left) */}
      <rect x={80} y={CY - 44} width={160} height={88} rx={8} fill="url(#steelBody)" stroke="#94A3B8" strokeWidth={2.5} />
      <text x={152} y={CY - 62} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
        MOTOR
      </text>

      {/* 1. FLYWHEEL (VOLAN) */}
      <g>
        {/* Outer starter ring gear teeth */}
        <rect
          x={FLY_X - 42}
          y={CY - R_OUTER - 14}
          width={84}
          height={(R_OUTER + 14) * 2}
          rx={10}
          fill="#1E293B"
          stroke="#64748B"
          strokeWidth={3}
        />
        <rect
          x={FLY_X - 30}
          y={CY - R_OUTER}
          width={68}
          height={R_OUTER * 2}
          rx={6}
          fill="url(#steelBody)"
          stroke="#CBD5E1"
          strokeWidth={2.5}
        />
        {/* Rotating flywheel bolts / ribs */}
        {flyMarkers.map((m, idx) =>
          m.vis > -0.2 ? (
            <rect
              key={`fly-${idx}`}
              x={FLY_X - 20}
              y={CY + m.yOff - 8}
              width={40}
              height={16}
              rx={4}
              fill={m.vis > 0 ? '#E2E8F0' : '#475569'}
              opacity={0.35 + 0.65 * Math.max(0, m.vis)}
            />
          ) : null,
        )}
        {/* Friction face of flywheel glowing with heat */}
        <rect
          x={FLY_X + 32}
          y={CY - R_OUTER + 16}
          width={14}
          height={(R_OUTER - 16) * 2}
          rx={3}
          fill={heatNorm > 0.35 ? glowColor : '#94A3B8'}
          opacity={0.45 + 0.55 * heatNorm}
        />
      </g>

      {/* 2. FRICTION SLIP GAP & SPARKS */}
      {slip > 0.08 && (
        <g>
          <rect
            x={FLY_X + 46}
            y={CY - R_OUTER + 24}
            width={Math.max(8, DISC_X - 38 - (FLY_X + 46))}
            height={(R_OUTER - 24) * 2}
            fill={glowColor}
            opacity={0.38 * slip}
          />
          {particles.map((p, i) => (
            <circle key={`pt-${i}`} cx={p.px} cy={p.py} r={p.rad} fill={glowColor} opacity={p.op} />
          ))}
        </g>
      )}

      {/* 3. CLUTCH DISC (DEBRİYAJ BALATASI) */}
      <g>
        {/* Steel carrier hub */}
        <rect
          x={DISC_X - 18}
          y={CY - R_OUTER + 18}
          width={36}
          height={(R_OUTER - 18) * 2}
          rx={5}
          fill="#334155"
          stroke="#94A3B8"
          strokeWidth={2}
        />
        {/* Left & Right friction linings */}
        <rect
          x={DISC_X - 34}
          y={CY - R_OUTER + 22}
          width={16}
          height={(R_OUTER - 22) * 2}
          rx={3}
          fill="url(#liningGrad)"
          stroke={heatNorm > 0.5 ? '#FCA5A5' : '#D97706'}
          strokeWidth={2}
        />
        <rect
          x={DISC_X + 18}
          y={CY - R_OUTER + 22}
          width={16}
          height={(R_OUTER - 22) * 2}
          rx={3}
          fill="url(#liningGrad)"
          stroke={heatNorm > 0.5 ? '#FCA5A5' : '#D97706'}
          strokeWidth={2}
        />
        {/* Rotating disc damper markers */}
        {discMarkers.map((m, idx) =>
          m.vis > -0.2 ? (
            <rect
              key={`disc-${idx}`}
              x={DISC_X - 11}
              y={CY + m.yOff - 7}
              width={22}
              height={14}
              rx={3}
              fill={m.vis > 0 ? '#38BDF8' : '#1E3A8A'}
              opacity={0.3 + 0.7 * Math.max(0, m.vis)}
            />
          ) : null,
        )}
        {/* Torsion damper hub */}
        <rect
          x={DISC_X - 28}
          y={CY - R_INNER}
          width={56}
          height={R_INNER * 2}
          rx={10}
          fill="#1E293B"
          stroke="#38BDF8"
          strokeWidth={3}
        />
      </g>

      {/* Transmission Input Shaft (running through center to right) */}
      <rect
        x={DISC_X + 28}
        y={CY - 30}
        width={470}
        height={60}
        rx={6}
        fill="url(#steelBody)"
        stroke="#94A3B8"
        strokeWidth={2}
      />
      <text x={870} y={CY - 48} textAnchor="middle" fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
        ŞANZIMAN
      </text>

      {/* 4. PRESSURE PLATE + DIAPHRAGM SPRING (BASKI PLAKASI) */}
      <g>
        {/* Pressure ring */}
        <rect
          x={PLATE_X}
          y={CY - R_OUTER + 16}
          width={42}
          height={(R_OUTER - 16) * 2}
          rx={6}
          fill="url(#steelBody)"
          stroke="#CBD5E1"
          strokeWidth={2.5}
        />
        {/* Outer housing cover */}
        <path
          d={`M ${FLY_X + 40} ${CY - R_OUTER - 6} L ${PLATE_X + 95} ${CY - R_OUTER + 14} L ${PLATE_X + 95} ${CY - 96} M ${FLY_X + 40} ${CY + R_OUTER + 6} L ${PLATE_X + 95} ${CY + R_OUTER - 14} L ${PLATE_X + 95} ${CY + 96}`}
          fill="none"
          stroke="#64748B"
          strokeWidth={8}
          strokeLinecap="round"
        />
        {/* Diaphragm spring fingers */}
        <line
          x1={PLATE_X + 42}
          y1={CY - 160}
          x2={BEARING_X - 18}
          y2={CY - 46}
          stroke="#F59E0B"
          strokeWidth={10}
          strokeLinecap="round"
        />
        <line
          x1={PLATE_X + 42}
          y1={CY + 160}
          x2={BEARING_X - 18}
          y2={CY + 46}
          stroke="#F59E0B"
          strokeWidth={10}
          strokeLinecap="round"
        />
      </g>

      {/* 5. RELEASE BEARING (DEBRİYAJ BİLYASI) */}
      <rect
        x={BEARING_X - 24}
        y={CY - 64}
        width={48}
        height={128}
        rx={10}
        fill="#0F172A"
        stroke="#38BDF8"
        strokeWidth={3.5}
      />

      {/* TOP LABELS FOR PARTS */}
      <text x={FLY_X} y={CY - R_OUTER - 34} textAnchor="middle" fill="#E2E8F0" fontFamily={MONO} fontSize={23} fontWeight={800}>
        VOLAN
      </text>
      <text x={DISC_X} y={CY - R_OUTER - 34} textAnchor="middle" fill="#38BDF8" fontFamily={MONO} fontSize={23} fontWeight={800}>
        BALATA
      </text>
      <text x={PLATE_X + 24} y={CY - R_OUTER - 34} textAnchor="middle" fill="#F59E0B" fontFamily={MONO} fontSize={23} fontWeight={800}>
        BASKI
      </text>

      {/* BOTTOM INSTRUMENT CARDS (y: 1035..1245) */}
      {/* Left Card: Speed Mismatch */}
      <g transform="translate(80, 1045)">
        <rect width={440} height={195} rx={18} fill="#111827" fillOpacity={0.92} stroke="#334155" strokeWidth={2.5} />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          HIZ FARKI (KAYMA)
        </text>
        <text x={26} y={95} fill="#E2E8F0" fontFamily={MONO} fontSize={32} fontWeight={800}>
          VOLAN: {flyRpm} RPM
        </text>
        <text
          x={26}
          y={142}
          fill={slip > 0.2 ? '#FB923C' : '#34D399'}
          fontFamily={MONO}
          fontSize={32}
          fontWeight={800}
        >
          BALATA: {discRpm} RPM
        </text>
        <text x={26} y={178} fill={slip > 0.2 ? '#F87171' : '#34D399'} fontFamily={MONO} fontSize={20} fontWeight={700}>
          {slip > 0.2 ? '● SÜRTÜNEREK KAYIYOR' : '● TAM KİLİTLİ / BOŞTA'}
        </text>
      </g>

      {/* Right Card: Temperature + Pedal Position */}
      <g transform="translate(560, 1045)">
        <rect
          width={440}
          height={195}
          rx={18}
          fill="#111827"
          fillOpacity={0.92}
          stroke={tempC >= 450 ? '#EF4444' : '#334155'}
          strokeWidth={2.5}
        />
        <text x={26} y={42} fill="#94A3B8" fontFamily={MONO} fontSize={22} fontWeight={700}>
          BALATA SICAKLIĞI
        </text>
        <text x={26} y={110} fill={tempC >= 450 ? '#EF4444' : tempC >= 250 ? '#F59E0B' : '#34D399'} fontFamily={MONO} fontSize={58} fontWeight={900}>
          {tempC}°C
        </text>
        {/* Temperature bar */}
        <rect x={26} y={136} width={388} height={18} rx={9} fill="#1E293B" />
        <rect
          x={26}
          y={136}
          width={Math.max(16, 388 * Math.min(1, tempC / 600))}
          height={18}
          rx={9}
          fill={tempC >= 450 ? '#EF4444' : tempC >= 250 ? '#F59E0B' : '#34D399'}
        />
        <text x={26} y={180} fill="#CBD5E1" fontFamily={MONO} fontSize={20} fontWeight={700}>
          PEDAL: {pedalRatio > 0.15 ? 'YARIM BASILI' : 'TAM BIRAKILDI'}
        </text>
      </g>
    </svg>
  );
};
