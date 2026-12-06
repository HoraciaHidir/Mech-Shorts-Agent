import React, {useMemo} from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {getLoopTailState, lerp, nearestCongruentAngle} from '../utils/loopTail';

interface TurboStopSceneProps {
  episode: EpisodeData;
  overrideFrame?: number;
}

function sceneStart(episode: EpisodeData, id: string, fallbackSec: number, fps: number): number {
  const sc = episode.timeline?.scenes?.find((s) => s.id === id);
  return sc ? sc.start_frame : Math.round(fallbackSec * fps);
}

function cueFrame(episode: EpisodeData, cue: string, fallbackSec: number, fps: number): number {
  const found = episode.timeline?.cues?.[cue];
  return found ? found.start_frame : Math.round(fallbackSec * fps);
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothStep(frame: number, start: number, end: number, from = 0, to = 1): number {
  if (end <= start) return frame >= start ? to : from;
  return interpolate(frame, [start, end], [from, to], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
}

function integrateShaftAngle(
  frame: number,
  fps: number,
  keyframes: Array<{frame: number; degPerSec: number}>,
): number {
  let deg = 0;
  for (let f = 0; f < frame; f++) {
    let speed = keyframes[0].degPerSec;
    for (let k = 0; k < keyframes.length - 1; k++) {
      const a = keyframes[k];
      const b = keyframes[k + 1];
      if (f >= a.frame && f <= b.frame) {
        const t = (f - a.frame) / Math.max(1, b.frame - a.frame);
        speed = a.degPerSec + (b.degPerSec - a.degPerSec) * t;
        break;
      } else if (f > b.frame) {
        speed = b.degPerSec;
      }
    }
    deg += speed / fps;
  }
  return deg;
}

/**
 * Custom Dark Matte Studio Turbocharger Cutaway Animation:
 * - Left: Cold aluminum compressor wheel & blue intake flow
 * - Right: Hot exhaust turbine wheel & glowing orange-red exhaust flow
 * - Center: Rotating main shaft through CHRA journal bearing with top oil supply channel,
 *           oil starvation/inertia spin, red glowing overheated bearing + carbonization (coking),
 *           and 20-30s idle cooling oil recovery, ending with a 42-frame seamless return to frame 0.
 */
export const TurboStopScene: React.FC<TurboStopSceneProps> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {
          loopTailFrames: 42,
          loopStartFrame: 999999,
          totalFrames: 999999,
          isInTail: false,
          t: 0,
          ease: 0,
        }
      : getLoopTailState(episode, frame, fps);

  const fTurbo200k = sceneStart(episode, 'turbo_200k', 4.3, fps);
  const fOilCut = cueFrame(episode, 'oil_pump_off', 10.6, fps);
  const fInertia = cueFrame(episode, 'inertia_spin_dry', 11.7, fps);
  const fCoking = sceneStart(episode, 'coking_damage', 14.1, fps);
  const fOverheat = cueFrame(episode, 'bearing_overheat_glow', 17.1, fps);
  const fDecision = sceneStart(episode, 'decision', 19.8, fps);
  const fRestore = cueFrame(episode, 'idle_oil_restore', 22.0, fps);

  const speedKeyframes = useMemo(
    () => [
      {frame: 0, degPerSec: 420},
      {frame: fTurbo200k, degPerSec: 920},
      {frame: Math.max(fTurbo200k + 12, fOilCut), degPerSec: 920},
      {frame: fCoking, degPerSec: 680},
      {frame: fOverheat, degPerSec: 480},
      {frame: fDecision, degPerSec: 340},
      {frame: fRestore + 40, degPerSec: 360},
    ],
    [fTurbo200k, fOilCut, fCoking, fOverheat, fDecision, fRestore],
  );

  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;
  const rawTheta = integrateShaftAngle(sampleFrame, fps, speedKeyframes);
  const theta = loopTail.isInTail
    ? lerp(rawTheta, nearestCongruentAngle(rawTheta, 0, 360), loopTail.ease)
    : rawTheta;

  const evalStates = (f: number) => {
    const oilSupply =
      f < fOilCut
        ? smoothStep(f, 0, 10, 0.96, 1.0)
        : f < fRestore
          ? smoothStep(f, fOilCut, fOilCut + 20, 1.0, 0.0)
          : smoothStep(f, fRestore, fRestore + 26, 0.0, 0.98);

    const bearingHeat =
      f < fOilCut
        ? smoothStep(f, 0, fTurbo200k, 0.2, 0.32)
        : f < fRestore
          ? smoothStep(f, fOilCut + 6, fOverheat + 12, 0.32, 1.0)
          : smoothStep(f, fRestore + 6, fRestore + 58, 1.0, 0.2);

    const coking =
      f < fCoking
        ? smoothStep(f, Math.min(fInertia, fOilCut + 14), fCoking, 0.0, 0.25)
        : f < fRestore
          ? smoothStep(f, fCoking, fOverheat + 18, 0.25, 1.0)
          : smoothStep(f, fRestore + 8, fRestore + 50, 1.0, 0.0);

    const exhaustDrive =
      f < fOilCut
        ? smoothStep(f, 0, fTurbo200k + 15, 0.78, 1.0)
        : f < fRestore
          ? smoothStep(f, fOilCut, fOilCut + 18, 1.0, 0.18)
          : smoothStep(f, fRestore, fRestore + 25, 0.18, 0.58);

    const camZoom =
      f < fTurbo200k
        ? 1.0
        : f < fOilCut
          ? smoothStep(f, fTurbo200k, fTurbo200k + 24, 1.0, 1.03)
          : f < fDecision
            ? smoothStep(f, fOilCut, fOverheat, 1.03, 1.06)
            : smoothStep(f, fDecision, fRestore + 30, 1.06, 1.0);

    return {oilSupply, bearingHeat, coking, exhaustDrive, camZoom};
  };

  const state0 = evalStates(0);
  const stateCur = evalStates(sampleFrame);

  const oilSupply = loopTail.isInTail
    ? lerp(stateCur.oilSupply, state0.oilSupply, loopTail.ease)
    : stateCur.oilSupply;
  const bearingHeat = loopTail.isInTail
    ? lerp(stateCur.bearingHeat, state0.bearingHeat, loopTail.ease)
    : stateCur.bearingHeat;
  const cokingFactor = loopTail.isInTail
    ? lerp(stateCur.coking, state0.coking, loopTail.ease)
    : stateCur.coking;
  const exhaustDrive = loopTail.isInTail
    ? lerp(stateCur.exhaustDrive, state0.exhaustDrive, loopTail.ease)
    : stateCur.exhaustDrive;
  const camScale = loopTail.isInTail
    ? lerp(stateCur.camZoom, state0.camZoom, loopTail.ease)
    : stateCur.camZoom;

  const rawOilPhase = (sampleFrame / fps) * 1.9;
  const oilPhase = loopTail.isInTail
    ? lerp(rawOilPhase, Math.round(rawOilPhase), loopTail.ease)
    : rawOilPhase;

  const dryVibration =
    cokingFactor > 0.2 && !loopTail.isInTail
      ? Math.sin(frame * 1.45) * 2.0 * cokingFactor * (1 - oilSupply)
      : 0;

  // Geometry coordinates in 1016x1165 viewBox
  const cx = 508;
  const shaftY = 540 + dryVibration;
  const compX = 216;
  const turbX = 800;
  const bearingLeft = 342;
  const bearingRight = 674;
  const wheelOuterR = 122;

  const isStarved = oilSupply < 0.25;
  const isHot = bearingHeat > 0.55;

  const bearingGlowColor =
    bearingHeat > 0.72
      ? '#FF3E4D'
      : bearingHeat > 0.45
        ? '#FF6B35'
        : '#F7C948';

  const statusFrame = loopTail.isInTail && loopTail.ease >= 0.55 ? 0 : sampleFrame;
  const statusOilStarved = statusFrame >= fOilCut && statusFrame < fRestore;

  const statusRpmText =
    statusFrame >= fRestore
      ? 'RÖLANTİ SOĞUTMA'
      : statusFrame >= fOilCut
        ? 'ATALET DÖNÜŞÜ!'
        : '200.000 DEVİR/DK';

  const statusOilText = statusOilStarved
    ? '0 BAR • YAĞ KESİLDİ!'
    : statusFrame >= fRestore
      ? 'TAZE YAĞ AKIŞI'
      : '4.2 BAR YAĞ BASINCI';

  const shaftStripeOffset = (((theta % 360) + 360) % 360 / 360) * 44;

  // Draws authentic multi-vane radial turbocharger impeller wheel rotated cleanly by `theta`
  const renderTurboWheel = (
    wheelCx: number,
    wheelCy: number,
    numVanes: number,
    rimColor: string,
    vaneFillLight: string,
    vaneFillDark: string,
    hubFill: string,
    discGradId: string,
  ) => {
    const hubR = 27;
    const outerR = wheelOuterR - 6;
    const stepDeg = 360 / numVanes;
    const sweepRad = (stepDeg * 0.48 * Math.PI) / 180;

    return (
      <g>
        {/* Solid machined impeller backing disc */}
        <circle
          cx={wheelCx}
          cy={wheelCy}
          r={wheelOuterR}
          fill={`url(#${discGradId})`}
          stroke={rimColor}
          strokeWidth={2.5}
        />
        {/* Shrouded inner vane ring */}
        <circle
          cx={wheelCx}
          cy={wheelCy}
          r={outerR - 8}
          fill="none"
          stroke={rimColor}
          strokeOpacity={0.28}
          strokeWidth={1.5}
          strokeDasharray="6 5"
        />
        {/* Swept curved impeller vanes rotating lock-step with shaft angle theta */}
        {Array.from({length: numVanes}).map((_, i) => {
          const a0 = ((theta + i * stepDeg) * Math.PI) / 180;
          const aMid = a0 + sweepRad * 0.58;
          const aEnd = a0 + sweepRad;
          const p0x = wheelCx + hubR * Math.cos(a0);
          const p0y = wheelCy + hubR * Math.sin(a0);
          const pCtrlX = wheelCx + (outerR * 0.62) * Math.cos(aMid);
          const pCtrlY = wheelCy + (outerR * 0.62) * Math.sin(aMid);
          const pTipX = wheelCx + outerR * Math.cos(aEnd);
          const pTipY = wheelCy + outerR * Math.sin(aEnd);
          const pBackTipX = wheelCx + outerR * Math.cos(aEnd + 0.16);
          const pBackTipY = wheelCy + outerR * Math.sin(aEnd + 0.16);
          const pBackHubX = wheelCx + hubR * Math.cos(a0 + 0.24);
          const pBackHubY = wheelCy + hubR * Math.sin(a0 + 0.24);

          return (
            <path
              key={i}
              d={`M ${p0x.toFixed(1)} ${p0y.toFixed(1)} Q ${pCtrlX.toFixed(1)} ${pCtrlY.toFixed(1)} ${pTipX.toFixed(1)} ${pTipY.toFixed(1)} L ${pBackTipX.toFixed(1)} ${pBackTipY.toFixed(1)} Q ${(wheelCx + outerR * 0.56 * Math.cos(aMid + 0.18)).toFixed(1)} ${(wheelCy + outerR * 0.56 * Math.sin(aMid + 0.18)).toFixed(1)} ${pBackHubX.toFixed(1)} ${pBackHubY.toFixed(1)} Z`}
              fill={i % 2 === 0 ? vaneFillLight : vaneFillDark}
              stroke="#0D1117"
              strokeWidth={1.6}
            />
          );
        })}
        {/* Shaft center nut + phase dot (proves angular rotation & exact 360-deg loop match) */}
        <circle cx={wheelCx} cy={wheelCy} r={hubR} fill={hubFill} stroke={rimColor} strokeWidth={3} />
        <circle
          cx={wheelCx + 15 * Math.cos((theta * Math.PI) / 180)}
          cy={wheelCy + 15 * Math.sin((theta * Math.PI) / 180)}
          r={5.5}
          fill="#F0F6FC"
        />
      </g>
    );
  };

  return (
    <div
      style={{
        position: 'absolute',
        top: 268,
        left: 32,
        width: 1016,
        height: 1165,
        pointerEvents: 'none',
      }}
    >
      <svg width={1016} height={1165} viewBox="0 0 1016 1165">
        <defs>
          <linearGradient id="shaftMetal" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#6E7681" />
            <stop offset="35%" stopColor="#E6EDF3" />
            <stop offset="70%" stopColor="#8B949E" />
            <stop offset="100%" stopColor="#30363D" />
          </linearGradient>

          <radialGradient id="coldWheelDisc" cx="45%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#1E3A5F" />
            <stop offset="70%" stopColor="#0F253D" />
            <stop offset="100%" stopColor="#081526" />
          </radialGradient>

          <radialGradient id="hotWheelDisc" cx="45%" cy="45%" r="55%">
            <stop offset="0%" stopColor={isHot ? '#6E181D' : '#4A2418'} />
            <stop offset="70%" stopColor={isHot ? '#420F12' : '#2E160F'} />
            <stop offset="100%" stopColor="#180A0A" />
          </radialGradient>

          <linearGradient id="hotTurbineGlow" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="rgba(255, 62, 77, 0)" />
            <stop offset="55%" stopColor={`rgba(255, 107, 53, ${0.18 + bearingHeat * 0.45})`} />
            <stop offset="100%" stopColor={`rgba(255, 62, 77, ${0.38 + bearingHeat * 0.55})`} />
          </linearGradient>

          <radialGradient id="overheatRadial" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={`rgba(255, 62, 77, ${clamp01(bearingHeat * 0.94)})`} />
            <stop offset="50%" stopColor={`rgba(255, 107, 53, ${clamp01(bearingHeat * 0.6)})`} />
            <stop offset="100%" stopColor="rgba(255, 62, 77, 0)" />
          </radialGradient>

          <linearGradient id="oilStreamGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFE082" />
            <stop offset="55%" stopColor="#F7C948" />
            <stop offset="100%" stopColor="#D29922" />
          </linearGradient>

          <clipPath id="shaftClip">
            <rect x={compX - 24} y={shaftY - 17} width={turbX - compX + 48} height={34} rx={8} />
          </clipPath>
        </defs>

        <g transform={`translate(${cx}, 530) scale(${camScale.toFixed(4)}) translate(${-cx}, -530)`}>
          {/* === TOP OIL FEED LINE & RESERVOIR PIPE === */}
          <g>
            <path
              d={`M ${cx - 42} 145 L ${cx - 42} 312 L ${cx + 42} 312 L ${cx + 42} 145`}
              fill="rgba(22, 27, 34, 0.92)"
              stroke="#58A6FF"
              strokeWidth={3}
            />
            <rect
              x={cx - 19}
              y={148}
              width={38}
              height={320}
              fill="rgba(10, 14, 20, 0.95)"
              stroke="rgba(247, 201, 72, 0.35)"
              strokeWidth={1.8}
            />

            {oilSupply > 0.04 && (
              <g opacity={oilSupply}>
                <rect
                  x={cx - 13}
                  y={148}
                  width={26}
                  height={335}
                  fill="url(#oilStreamGrad)"
                  opacity={0.86}
                />
                {[0, 1, 2, 3, 4].map((idx) => {
                  const p = (oilPhase + idx * 0.2) % 1;
                  const yPos = 158 + p * 305;
                  return (
                    <ellipse
                      key={idx}
                      cx={cx}
                      cy={yPos}
                      rx={8}
                      ry={14}
                      fill="#FFF8DC"
                      opacity={0.75 * oilSupply}
                    />
                  );
                })}
              </g>
            )}

            {isStarved && (
              <g>
                <line
                  x1={cx}
                  y1={168}
                  x2={cx}
                  y2={450}
                  stroke="#FF3E4D"
                  strokeWidth={3.2}
                  strokeDasharray="12 12"
                  opacity={0.8}
                />
                <text
                  x={cx}
                  y={128}
                  textAnchor="middle"
                  fill="#FF6B6B"
                  fontSize={24}
                  fontWeight={900}
                  fontFamily="ui-monospace, monospace"
                >
                  YAĞ KESİLDİ! (0 BAR)
                </text>
              </g>
            )}
            {!isStarved && (
              <text
                x={cx}
                y={128}
                textAnchor="middle"
                fill="#F7C948"
                fontSize={24}
                fontWeight={900}
                fontFamily="ui-monospace, monospace"
              >
                YAĞ BESLEME KANALI
              </text>
            )}
          </g>

          {/* === BOTTOM OIL DRAIN CHANNEL === */}
          <g>
            <path
              d={`M ${cx - 46} 668 L ${cx - 46} 835 M ${cx + 46} 668 L ${cx + 46} 835`}
              stroke="#484F58"
              strokeWidth={3}
              fill="none"
            />
            <rect x={cx - 28} y={658} width={56} height={176} fill="rgba(10, 14, 20, 0.92)" />
            {oilSupply > 0.1 && (
              <g opacity={oilSupply * 0.8}>
                <rect x={cx - 18} y={662} width={36} height={168} fill="#B8860B" rx={6} />
                {[0, 1, 2].map((idx) => {
                  const p = (oilPhase + idx * 0.33) % 1;
                  return (
                    <circle
                      key={idx}
                      cx={cx + (idx - 1) * 7}
                      cy={672 + p * 145}
                      r={6}
                      fill="#F7C948"
                    />
                  );
                })}
              </g>
            )}
            <text
              x={cx}
              y={868}
              textAnchor="middle"
              fill="#8B949E"
              fontSize={21}
              fontWeight={800}
              fontFamily="ui-monospace, monospace"
            >
              KARTER YAĞ DÖNÜŞÜ
            </text>
          </g>

          {/* === LEFT: COLD COMPRESSOR VOLUTE & INTAKE === */}
          <g>
            <path
              d={`M ${compX - 105} 292 C ${compX - 165} 342, ${compX - 165} 738, ${compX - 105} 788 L ${bearingLeft - 6} 670 L ${bearingLeft - 6} 410 Z`}
              fill="rgba(17, 29, 44, 0.85)"
              stroke="#00E5FF"
              strokeWidth={3.5}
            />
            <circle cx={compX - 38} cy={355} r={48} fill="#0D1117" stroke="rgba(0,229,255,0.45)" strokeWidth={2.5} />
            <circle cx={compX - 38} cy={725} r={48} fill="#0D1117" stroke="rgba(0,229,255,0.45)" strokeWidth={2.5} />
            {[0, 1, 2].map((idx) => {
              const p = (oilPhase * 1.4 + idx * 0.33) % 1;
              return (
                <path
                  key={idx}
                  d={`M ${56 + p * 70} ${508 + (idx - 1) * 32} L ${82 + p * 70} ${508 + (idx - 1) * 32}`}
                  stroke="#00E5FF"
                  strokeWidth={4.5}
                  strokeLinecap="round"
                  opacity={0.35 + (1 - Math.abs(p - 0.5) * 2) * 0.65}
                />
              );
            })}
            <text
              x={compX - 12}
              y={252}
              textAnchor="middle"
              fill="#00E5FF"
              fontSize={24}
              fontWeight={900}
              fontFamily="ui-monospace, monospace"
            >
              SOĞUK EMME
            </text>
          </g>

          {/* === RIGHT: HOT EXHAUST TURBINE VOLUTE === */}
          <g>
            <path
              d={`M ${bearingRight + 6} 410 L ${turbX + 105} 292 C ${turbX + 165} 342, ${turbX + 165} 738, ${turbX + 105} 788 L ${bearingRight + 6} 670 Z`}
              fill="rgba(38, 20, 18, 0.88)"
              stroke={isHot ? '#FF3E4D' : '#FF6B35'}
              strokeWidth={3.5}
            />
            <circle
              cx={turbX + 38}
              cy={355}
              r={48}
              fill="#140C0C"
              stroke={`rgba(255, 90, 54, ${0.45 + exhaustDrive * 0.45})`}
              strokeWidth={2.5}
            />
            <circle
              cx={turbX + 38}
              cy={725}
              r={48}
              fill="#140C0C"
              stroke={`rgba(255, 90, 54, ${0.45 + exhaustDrive * 0.45})`}
              strokeWidth={2.5}
            />
            {[0, 1, 2].map((idx) => {
              const p = (oilPhase * 1.4 + idx * 0.33) % 1;
              const startX = 955 - p * 82;
              return (
                <path
                  key={idx}
                  d={`M ${startX} ${508 + (idx - 1) * 32} L ${startX - 26} ${508 + (idx - 1) * 32}`}
                  stroke="#FF6B35"
                  strokeWidth={4.5}
                  strokeLinecap="round"
                  opacity={(0.25 + exhaustDrive * 0.75) * (1 - Math.abs(p - 0.5) * 1.4)}
                />
              );
            })}
            <text
              x={turbX - 8}
              y={252}
              textAnchor="middle"
              fill="#FF6B35"
              fontSize={23}
              fontWeight={900}
              fontFamily="ui-monospace, monospace"
            >
              SICAK EGZOZ (900°C)
            </text>
          </g>

          {/* === CENTER BEARING HOUSING (CHRA) & FLOATING JOURNAL BEARINGS === */}
          <g>
            <rect
              x={bearingLeft}
              y={312}
              width={bearingRight - bearingLeft}
              height={360}
              rx={20}
              fill="rgba(22, 27, 34, 0.95)"
              stroke="#484F58"
              strokeWidth={3}
            />

            <rect
              x={bearingLeft + 26}
              y={454}
              width={bearingRight - bearingLeft - 52}
              height={172}
              rx={16}
              fill="#0A0E14"
              stroke="rgba(139, 148, 158, 0.35)"
              strokeWidth={2}
            />

            <rect
              x={bearingLeft + 18}
              y={448}
              width={bearingRight - bearingLeft - 36}
              height={184}
              rx={18}
              fill="url(#overheatRadial)"
            />

            {oilSupply > 0.05 && (
              <g opacity={oilSupply * 0.92}>
                <rect
                  x={bearingLeft + 34}
                  y={shaftY - 29}
                  width={bearingRight - bearingLeft - 68}
                  height={58}
                  rx={12}
                  fill="rgba(247, 201, 72, 0.34)"
                  stroke="#F7C948"
                  strokeWidth={2.5}
                />
              </g>
            )}

            {[bearingLeft + 46, bearingRight - 108].map((bx, idx) => (
              <g key={idx}>
                <rect
                  x={bx}
                  y={shaftY - 36}
                  width={62}
                  height={16}
                  rx={4}
                  fill={isHot ? bearingGlowColor : '#9E7B2F'}
                  stroke="#F0F6FC"
                  strokeOpacity={0.3}
                  strokeWidth={1.5}
                />
                <rect
                  x={bx}
                  y={shaftY + 20}
                  width={62}
                  height={16}
                  rx={4}
                  fill={isHot ? bearingGlowColor : '#9E7B2F'}
                  stroke="#F0F6FC"
                  strokeOpacity={0.3}
                  strokeWidth={1.5}
                />
              </g>
            ))}

            {/* === MAIN ROTATING STEEL TURBO SHAFT (COUPLED) === */}
            <rect
              x={compX - 24}
              y={shaftY - 17}
              width={turbX - compX + 48}
              height={34}
              rx={8}
              fill="url(#shaftMetal)"
              stroke="#E6EDF3"
              strokeOpacity={0.45}
              strokeWidth={1.5}
            />
            <rect
              x={cx - 10}
              y={shaftY - 17}
              width={turbX - cx + 34}
              height={34}
              rx={8}
              fill="url(#hotTurbineGlow)"
            />

            <g clipPath="url(#shaftClip)">
              {Array.from({length: 18}).map((_, idx) => {
                const sx = compX - 80 + idx * 44 + shaftStripeOffset;
                return (
                  <line
                    key={idx}
                    x1={sx}
                    y1={shaftY - 20}
                    x2={sx + 18}
                    y2={shaftY + 20}
                    stroke="#0D1117"
                    strokeWidth={4}
                    opacity={0.44}
                  />
                );
              })}
            </g>

            {/* Coking deposits + crisp internal warning label inside CHRA */}
            {cokingFactor > 0.08 && (
              <g opacity={cokingFactor}>
                {[
                  {x: cx - 78, y: shaftY - 22, r: 9},
                  {x: cx - 54, y: shaftY + 21, r: 8},
                  {x: cx + 48, y: shaftY - 21, r: 10},
                  {x: cx + 74, y: shaftY + 22, r: 11},
                  {x: cx + 92, y: shaftY - 19, r: 8},
                  {x: cx + 108, y: shaftY + 20, r: 9},
                ].map((dot, idx) => (
                  <g key={idx}>
                    <circle
                      cx={dot.x}
                      cy={dot.y}
                      r={dot.r * (0.5 + 0.5 * cokingFactor)}
                      fill="#160B0B"
                      stroke="#FF3E4D"
                      strokeWidth={2}
                    />
                    <circle cx={dot.x + 2} cy={dot.y - 1} r={dot.r * 0.35} fill="#FF6B35" />
                  </g>
                ))}
                <rect
                  x={cx - 134}
                  y={374}
                  width={268}
                  height={42}
                  rx={10}
                  fill="rgba(34, 12, 16, 0.94)"
                  stroke="#FF3E4D"
                  strokeWidth={2}
                />
                <text
                  x={cx}
                  y={402}
                  textAnchor="middle"
                  fill="#FF6B6B"
                  fontSize={22}
                  fontWeight={900}
                  fontFamily="ui-monospace, monospace"
                >
                  YATAK KIZARDI!
                </text>
              </g>
            )}
            {cokingFactor <= 0.08 && (
              <text
                x={cx}
                y={404}
                textAnchor="middle"
                fill="#8B949E"
                fontSize={22}
                fontWeight={800}
                fontFamily="ui-monospace, monospace"
              >
                MİL YATAĞI (CHRA)
              </text>
            )}
          </g>

          {/* === MULTI-VANE ROTATING TURBO WHEELS (1:1 LOCKED TO `theta`) === */}
          {renderTurboWheel(
            compX,
            shaftY,
            8,
            '#00E5FF',
            '#38BDF8',
            '#0284C7',
            '#0F172A',
            'coldWheelDisc',
          )}
          {renderTurboWheel(
            turbX,
            shaftY,
            9,
            isHot ? '#FF3E4D' : '#FF6B35',
            isHot ? '#FF5A5F' : '#FB923C',
            isHot ? '#B91C1C' : '#C2410C',
            '#2A1215',
            'hotWheelDisc',
          )}
        </g>

        {/* === COMPACT MOBILE TELEMETRY CARDS BELOW CUTAWAY === */}
        <g transform="translate(0, 955)">
          <rect
            x={44}
            y={0}
            width={444}
            height={138}
            rx={20}
            fill="rgba(13, 17, 23, 0.92)"
            stroke="rgba(0, 229, 255, 0.4)"
            strokeWidth={2.5}
          />
          <text
            x={72}
            y={42}
            fill="#8B949E"
            fontSize={22}
            fontWeight={800}
            fontFamily="ui-monospace, monospace"
          >
            TURBO MİL HIZI
          </text>
          <text
            x={72}
            y={94}
            fill="#00E5FF"
            fontSize={36}
            fontWeight={900}
            fontFamily="ui-monospace, monospace"
          >
            {statusRpmText}
          </text>

          <rect
            x={528}
            y={0}
            width={444}
            height={138}
            rx={20}
            fill="rgba(13, 17, 23, 0.92)"
            stroke={statusOilStarved ? '#FF3E4D' : '#3FB950'}
            strokeWidth={2.5}
          />
          <text
            x={556}
            y={42}
            fill="#8B949E"
            fontSize={22}
            fontWeight={800}
            fontFamily="ui-monospace, monospace"
          >
            YATAK YAĞLAMASI
          </text>
          <text
            x={556}
            y={94}
            fill={statusOilStarved ? '#FF6B6B' : '#56D364'}
            fontSize={32}
            fontWeight={900}
            fontFamily="ui-monospace, monospace"
          >
            {statusOilText}
          </text>
        </g>
      </svg>
    </div>
  );
};
