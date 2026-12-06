import React from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {InternalRingGear, SpurGear} from '../components/MechanicalPrimitives';
import {getLoopTailState, lerp, solveWillisLoopTargetDeg} from '../utils/loopTail';

interface PlanetarySceneProps {
  episode: EpisodeData;
  overrideFrame?: number;
}

function cueFrame(episode: EpisodeData, cueName: string, fallbackSec: number, fps: number): number {
  const found = episode.timeline?.cues?.[cueName];
  return found ? found.start_frame : Math.round(fallbackSec * fps);
}

function sceneRange(episode: EpisodeData, sceneId: string, fallbackStart: number, fallbackEnd: number, fps: number) {
  const found = episode.timeline?.scenes?.find((s) => s.id === sceneId);
  return {
    startFrame: found ? found.start_frame : Math.round(fallbackStart * fps),
    endFrame: found ? found.end_frame : Math.round(fallbackEnd * fps),
  };
}

/**
 * Integrates (omegaSun, omegaCarrier) smoothly over frame ranges and derives exact Ring velocity
 * from the Willis Fundamental Epicyclic Law: (Z_S + Z_R) * w_C = Z_S * w_S + Z_R * w_R.
 */
function integrateWillisState(
  frame: number,
  fps: number,
  zSun: number,
  zRing: number,
  keyframes: Array<{frame: number; wSun: number; wCarrier: number}>,
): {thetaSun: number; thetaCarrier: number; thetaRing: number; wSunNow: number; wCarrierNow: number; wRingNow: number} {
  let thetaSun = 0;
  let thetaCarrier = 0;
  let wSunNow = keyframes[0].wSun;
  let wCarrierNow = keyframes[0].wCarrier;

  for (let f = 0; f <= frame; f++) {
    let ws = keyframes[0].wSun;
    let wc = keyframes[0].wCarrier;
    for (let k = 0; k < keyframes.length - 1; k++) {
      const a = keyframes[k];
      const b = keyframes[k + 1];
      if (f >= a.frame && f <= b.frame) {
        const t = (f - a.frame) / Math.max(1, b.frame - a.frame);
        ws = a.wSun + (b.wSun - a.wSun) * t;
        wc = a.wCarrier + (b.wCarrier - a.wCarrier) * t;
        break;
      } else if (f > b.frame) {
        ws = b.wSun;
        wc = b.wCarrier;
      }
    }
    wSunNow = ws;
    wCarrierNow = wc;
    if (f < frame) {
      thetaSun += ws / fps;
      thetaCarrier += wc / fps;
    }
  }

  // Exact integrated Willis position at any instant:
  // (Z_S + Z_R) * thetaCarrier = Z_S * thetaSun + Z_R * thetaRing
  const thetaRing = ((zSun + zRing) * thetaCarrier - zSun * thetaSun) / zRing;
  const wRingNow = ((zSun + zRing) * wCarrierNow - zSun * wSunNow) / zRing;
  return {thetaSun, thetaCarrier, thetaRing, wSunNow, wCarrierNow, wRingNow};
}

/**
 * Curved rotation arrow arc around center (cx, cy) at radius r.
 */
const RotationArc: React.FC<{
  cx: number;
  cy: number;
  r: number;
  startDeg: number;
  spanDeg: number;
  clockwise: boolean;
  color: string;
  strokeWidth?: number;
}> = ({cx, cy, r, startDeg, spanDeg, clockwise, color, strokeWidth = 7}) => {
  const s = (startDeg * Math.PI) / 180;
  const dir = clockwise ? 1 : -1;
  const e = ((startDeg + dir * spanDeg) * Math.PI) / 180;
  const x1 = cx + r * Math.cos(s);
  const y1 = cy + r * Math.sin(s);
  const x2 = cx + r * Math.cos(e);
  const y2 = cy + r * Math.sin(e);
  const sweepFlag = clockwise ? 1 : 0;
  const largeArc = spanDeg > 180 ? 1 : 0;

  // Arrowhead tangent at end point
  const tangent = e + (clockwise ? Math.PI / 2 : -Math.PI / 2);
  const head = 18;
  const pL = {
    x: x2 - head * Math.cos(tangent - Math.PI / 6),
    y: y2 - head * Math.sin(tangent - Math.PI / 6),
  };
  const pR = {
    x: x2 - head * Math.cos(tangent + Math.PI / 6),
    y: y2 - head * Math.sin(tangent + Math.PI / 6),
  };

  return (
    <g>
      <path
        d={`M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${largeArc} ${sweepFlag} ${x2.toFixed(1)} ${y2.toFixed(1)}`}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      <polygon points={`${x2.toFixed(1)},${y2.toFixed(1)} ${pL.x.toFixed(1)},${pL.y.toFixed(1)} ${pR.x.toFixed(1)},${pR.y.toFixed(1)}`} fill={color} />
    </g>
  );
};

export const PlanetaryScene: React.FC<PlanetarySceneProps> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const videoConfig = useVideoConfig();
  const fps = episode.video?.fps ?? videoConfig.fps;

  // Exact Willis gear parameters (Z_S + Z_R = 60 divisible by 3 planets!)
  const Z_SUN = 18;
  const Z_PLANET = 12;
  const Z_RING = 42; // 18 + 2*12 = 42
  const MODULE = 11.2;

  const R_SUN = (Z_SUN * MODULE) / 2; // 100.8 px
  const R_PLANET = (Z_PLANET * MODULE) / 2; // 67.2 px
  const R_CARRIER = R_SUN + R_PLANET; // 168.0 px (exact center distance!)
  const R_RING = (Z_RING * MODULE) / 2; // 235.2 px
  const RING_RIM_THICK = 42;
  const R_OUTER_RING = R_RING + MODULE * 1.15 + RING_RIM_THICK; // ~290 px

  const CX = 540;
  const CY = 735;

  // Timeline & Cue frames
  const sAnatomy = sceneRange(episode, 'anatomy_willis', 3.83, 12.36, fps);
  const sForward = sceneRange(episode, 'forward_reduction', 12.36, 21.17, fps);
  const sReverse = sceneRange(episode, 'reverse_mode', 21.17, 30.26, fps);
  const sTrade = sceneRange(episode, 'tradeoff_limits', 30.26, 41.7, fps);

  const fSun = cueFrame(episode, 'highlight_sun', 5.86, fps);
  const fPlanets = cueFrame(episode, 'highlight_planets', 7.21, fps);
  const fRing = cueFrame(episode, 'highlight_ring', 8.42, fps);
  const fClampRing = cueFrame(episode, 'clamp_ring_brake', 12.93, fps);
  const fRatio333 = cueFrame(episode, 'ratio_333', 18.14, fps);
  const fClampCarrier = cueFrame(episode, 'clamp_carrier_brake', 21.91, fps);
  const fReverseSpin = cueFrame(episode, 'reverse_spin', 28.85, fps);
  const fPinTol = cueFrame(episode, 'pin_tolerance', 36.26, fps);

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

  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Base Sun input angular speed = 130 deg/s forward throughout
  const W_INPUT = 130;
  const W_CARRIER_FWD = (W_INPUT * Z_SUN) / (Z_SUN + Z_RING); // 39 deg/s (exact Ring stationary!)

  const baseWillis = integrateWillisState(sampleFrame, fps, Z_SUN, Z_RING, [
    {frame: 0, wSun: W_INPUT, wCarrier: 0}, // Hook starts in reverse tease!
    {frame: sAnatomy.startFrame - 6, wSun: W_INPUT, wCarrier: 0},
    {frame: sAnatomy.startFrame + 12, wSun: W_INPUT, wCarrier: W_CARRIER_FWD * 0.6}, // All parts spin cleanly in anatomy
    {frame: sForward.startFrame, wSun: W_INPUT, wCarrier: W_CARRIER_FWD}, // Ring locks smoothly to 0!
    {frame: sReverse.startFrame - 10, wSun: W_INPUT, wCarrier: W_CARRIER_FWD},
    {frame: fClampCarrier, wSun: W_INPUT, wCarrier: 0}, // Carrier locks cleanly to 0 -> Ring reverses!
    {frame: sTrade.startFrame, wSun: W_INPUT, wCarrier: 0},
    {frame: sTrade.startFrame + 24, wSun: W_INPUT, wCarrier: W_CARRIER_FWD}, // Switch back cleanly in trade-off demo
  ]);

  let thetaSun = baseWillis.thetaSun;
  let thetaCarrier = baseWillis.thetaCarrier;
  let thetaRing = baseWillis.thetaRing;

  if (loopTail.isInTail) {
    const {sunTargetDeg, carrierTargetDeg} = solveWillisLoopTargetDeg(
      baseWillis.thetaSun,
      baseWillis.thetaCarrier,
    );
    thetaSun = lerp(baseWillis.thetaSun, sunTargetDeg, loopTail.ease);
    thetaCarrier = lerp(baseWillis.thetaCarrier, carrierTargetDeg, loopTail.ease);
    thetaRing = ((Z_SUN + Z_RING) * thetaCarrier - Z_SUN * thetaSun) / Z_RING;
  }

  // Exact Planet World Angle: theta_P = theta_C + (180 / Z_P) - (Z_S / Z_P) * (theta_S - theta_C)
  const planetSelfDeg = thetaCarrier + 180 / Z_PLANET - (Z_SUN / Z_PLANET) * (thetaSun - thetaCarrier);

  // Brake clamp states + smooth loop-tail crossfade back to Hook state (frame 0)
  const rawRingLocked =
    (sampleFrame >= sForward.startFrame && sampleFrame < sReverse.startFrame - 5) ||
    sampleFrame >= sTrade.startFrame + 18;
  const rawCarrierLocked =
    sampleFrame < sAnatomy.startFrame ||
    (sampleFrame >= fClampCarrier - 8 && sampleFrame < sTrade.startFrame + 12);

  const ringLockAlpha = loopTail.isInTail
    ? rawRingLocked
      ? interpolate(loopTail.t, [0, 0.42], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
      : 0
    : rawRingLocked
      ? 1
      : 0;

  const carrierLockAlpha = loopTail.isInTail
    ? interpolate(loopTail.t, [0.55, 1.0], [rawCarrierLocked ? 1 : 0, 1], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : rawCarrierLocked
      ? 1
      : 0;

  const showCarrierLockStyle = loopTail.isInTail ? loopTail.t >= 0.55 : rawCarrierLocked;
  const showRingLockStyle = loopTail.isInTail ? rawRingLocked && loopTail.t < 0.45 : rawRingLocked;

  // Camera zoom/pan (at frame 0: camScale = 1.04, camPanX = 0, camPanY = 0)
  const computeCamera = (f: number) => {
    let scale = 1.04;
    let panX = 0;
    let panY = 0;
    if (f < sAnatomy.startFrame) {
      scale = interpolate(f, [0, sAnatomy.startFrame], [1.04, 1.12], {extrapolateRight: 'clamp'});
    } else if (f < sForward.startFrame) {
      scale = interpolate(f, [fSun, fRing + 20], [1.0, 1.16], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
      panX = f >= fPlanets ? -65 : 0;
    } else if (f < sReverse.startFrame) {
      scale = interpolate(f, [fClampRing, fRatio333 + 15], [1.02, 1.14], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
      panY = 20;
    } else if (f < sTrade.startFrame) {
      scale = interpolate(f, [fClampCarrier, fReverseSpin + 15], [1.02, 1.12], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
      panY = -15;
    } else {
      scale = interpolate(f, [fPinTol, fPinTol + 24], [1.05, 1.1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
      panY = interpolate(f, [fPinTol, fPinTol + 24], [0, 14], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
    }
    return {scale, panX, panY};
  };

  const baseCam = computeCamera(sampleFrame);
  const camScale = loopTail.isInTail ? lerp(baseCam.scale, 1.04, loopTail.ease) : baseCam.scale;
  const camPanX = loopTail.isInTail ? lerp(baseCam.panX, 0, loopTail.ease) : baseCam.panX;
  const camPanY = loopTail.isInTail ? lerp(baseCam.panY, 0, loopTail.ease) : baseCam.panY;

  // V2/V3 Mobile Typography: 1 short title (>= 48px) + max 2 numeric cards (>= 36px)
  const getHud = (f: number) => {
    let sceneTitle = 'TEK SET, TERS YÖN?';
    let badge1 = 'GİRİŞ: +130°/s';
    let badge1Col = '#00E5FF';
    let badge2 = 'ÇIKIŞ: GERİ';
    let badge2Col = '#FF6B35';

    if (f >= sAnatomy.startFrame && f < sForward.startFrame) {
      sceneTitle = 'WILLIS PLANET SİSTEMİ';
      badge1 = '18G • 12U • 42H';
      badge1Col = '#00E5FF';
      badge2 = f >= fRing ? '3 PARÇA KİLİTLİ' : '3 KADEMELİ AKS';
      badge2Col = '#F7C948';
    } else if (f >= sForward.startFrame && f < sReverse.startFrame) {
      sceneTitle = 'HALKA KİLİTLİ (İLERİ)';
      badge1 = 'ORAN: 3.33:1';
      badge1Col = '#3FB950';
      badge2 = 'HALKA: 0 RPM';
      badge2Col = '#FF6B35';
    } else if (f >= sReverse.startFrame && f < sTrade.startFrame) {
      sceneTitle = 'KAFES KİLİTLİ (GERİ)';
      badge1 = 'ORAN: -2.33:1';
      badge1Col = '#FF3E4D';
      badge2 = 'KAFES: 0 RPM';
      badge2Col = '#F7C948';
    } else if (f >= sTrade.startFrame) {
      sceneTitle = 'MÜHENDİSLİK BEDELİ';
      badge1 = 'HİDROLİK FREN';
      badge1Col = '#F7C948';
      badge2 = '±0.01 mm PİM';
      badge2Col = '#FF6B35';
    }
    return {sceneTitle, badge1, badge1Col, badge2, badge2Col};
  };

  const hudSwitchToHook = loopTail.isInTail && loopTail.ease >= 0.55;
  const activeHud = getHud(hudSwitchToHook ? 0 : sampleFrame);
  const hudFadeOpacity = loopTail.isInTail
    ? loopTail.ease < 0.55
      ? interpolate(loopTail.ease, [0.3, 0.55], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
      : interpolate(loopTail.ease, [0.55, 0.85], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
    : 1;

  // Color emphasis per scene cue (resets smoothly to frame 0 hook styling in loop tail)
  const sunAccent = !hudSwitchToHook && sampleFrame >= fSun && sampleFrame < fPlanets ? '#F7C948' : '#00E5FF';
  const planetAccent = !hudSwitchToHook && sampleFrame >= fPlanets && sampleFrame < fRing ? '#F7C948' : '#58A6FF';
  const ringAccent = showRingLockStyle
    ? '#FF6B35'
    : showCarrierLockStyle
      ? '#3FB950'
      : '#3FB950';

  const tradeoffFooterOpacity =
    sampleFrame >= sTrade.startFrame
      ? loopTail.isInTail
        ? interpolate(loopTail.t, [0, 0.4], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
        : 1
      : 0;

  return (
    <div
      style={{
        position: 'absolute',
        top: 76,
        left: 0,
        width: 1080,
        height: 1380,
        overflow: 'hidden',
      }}
    >
      <svg width={1080} height={1380} viewBox="0 0 1080 1380">
        {/* Main Kinematically Coupled Planetary Gear Assembly */}
        <g transform={`translate(${CX}, ${CY}) scale(${camScale.toFixed(4)}) translate(${(-CX + camPanX).toFixed(2)}, ${(-CY + camPanY).toFixed(2)})`}>
          {/* Outer Internal Ring Gear (Z=42) */}
          <InternalRingGear
            cx={CX}
            cy={CY}
            teeth={Z_RING}
            modulePx={MODULE}
            angleDeg={thetaRing}
            rimThicknessPx={RING_RIM_THICK}
            stroke={ringAccent}
            accentColor={ringAccent}
          />

          {/* Planetary Carrier Spider Frame (3 arms at 120 deg) */}
          <g transform={`translate(${CX}, ${CY}) rotate(${thetaCarrier})`}>
            {[0, 120, 240].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const px = Math.cos(rad) * R_CARRIER;
              const py = Math.sin(rad) * R_CARRIER;
              return (
                <g key={deg}>
                  <line
                    x1={0}
                    y1={0}
                    x2={px}
                    y2={py}
                    stroke={showCarrierLockStyle ? '#FF3E4D' : showRingLockStyle ? '#3FB950' : '#8B949E'}
                    strokeWidth={22}
                    strokeLinecap="round"
                    opacity={0.45}
                  />
                  <line
                    x1={0}
                    y1={0}
                    x2={px}
                    y2={py}
                    stroke={showCarrierLockStyle ? '#FF6B6B' : showRingLockStyle ? '#56D364' : '#C9D1D9'}
                    strokeWidth={8}
                    strokeLinecap="round"
                  />
                </g>
              );
            })}
            <circle
              cx={0}
              cy={0}
              r={42}
              fill="#161B22"
              stroke={showCarrierLockStyle ? '#FF3E4D' : '#3FB950'}
              strokeWidth={4}
            />
          </g>

          {/* Center Sun Gear (Z=18) */}
          <SpurGear
            cx={CX}
            cy={CY}
            teeth={Z_SUN}
            modulePx={MODULE}
            angleDeg={thetaSun}
            fill="#1B222C"
            stroke={sunAccent}
            accentColor={sunAccent}
            boreRadius={24}
          />

          {/* 3 Planet Gears (Z=12) revolving at exact carrier radius R_CARRIER */}
          {[0, 120, 240].map((baseDeg, idx) => {
            const worldOrbitRad = ((thetaCarrier + baseDeg) * Math.PI) / 180;
            const px = CX + Math.cos(worldOrbitRad) * R_CARRIER;
            const py = CY + Math.sin(worldOrbitRad) * R_CARRIER;
            return (
              <g key={idx}>
                <SpurGear
                  cx={px}
                  cy={py}
                  teeth={Z_PLANET}
                  modulePx={MODULE}
                  angleDeg={planetSelfDeg}
                  fill="#21262D"
                  stroke={planetAccent}
                  accentColor={planetAccent}
                  boreRadius={16}
                />
                {/* Trade-off precision pin tolerance marker on top planet */}
                {sampleFrame >= fPinTol && idx === 2 && (
                  <g
                    transform={`translate(${px}, ${py})`}
                    opacity={
                      loopTail.isInTail
                        ? interpolate(loopTail.t, [0, 0.4], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
                        : 1
                    }
                  >
                    <circle cx={0} cy={0} r={26} fill="none" stroke="#F7C948" strokeWidth={4} strokeDasharray="5 4" />
                  </g>
                )}
              </g>
            );
          })}

          {/* Physical Brake Clamps Locking Outer Ring (Mode 1: 3.33:1 Forward) */}
          {ringLockAlpha > 0.01 && (
            <g opacity={ringLockAlpha}>
              {[-1, 1].map((side) => {
                const bx = CX + side * (R_OUTER_RING + 24);
                return (
                  <g key={side} transform={`translate(${bx}, ${CY})`}>
                    <rect
                      x={-20}
                      y={-56}
                      width={40}
                      height={112}
                      rx={8}
                      fill="#FF6B35"
                      stroke="#F0F6FC"
                      strokeWidth={3}
                    />
                    <line
                      x1={side * 22}
                      y1={0}
                      x2={-side * 24}
                      y2={0}
                      stroke="#F7C948"
                      strokeWidth={6}
                    />
                  </g>
                );
              })}
              <text
                x={CX}
                y={CY + R_OUTER_RING + 56}
                textAnchor="middle"
                fill="#FF8A5B"
                fontFamily="ui-monospace, Menlo, monospace"
                fontSize="28"
                fontWeight="900"
              >
                HALKA FRENLE KİLİTLİ
              </text>
            </g>
          )}

          {/* Physical Carrier Lock Pin / Clutch (Mode 2 & Hook Reverse Tease) */}
          {carrierLockAlpha > 0.01 && (
            <g opacity={carrierLockAlpha}>
              <circle
                cx={CX}
                cy={CY}
                r={52}
                fill="none"
                stroke="#FF3E4D"
                strokeWidth={5}
                strokeDasharray="10 6"
              />
              <text
                x={CX}
                y={CY + R_OUTER_RING + 56}
                textAnchor="middle"
                fill="#FF6B6B"
                fontFamily="ui-monospace, Menlo, monospace"
                fontSize="28"
                fontWeight="900"
              >
                KAFES KİLİTLİ → TERS DÖNÜŞ!
              </text>
            </g>
          )}

          {/* Thick Velocity / Torque Direction Arcs */}
          {/* Sun Input Forward Arc */}
          <RotationArc
            cx={CX}
            cy={CY}
            r={58}
            startDeg={-125}
            spanDeg={120}
            clockwise={true}
            color="#00E5FF"
            strokeWidth={7}
          />
          {/* Output Carrier Forward Arc when Ring locked */}
          {ringLockAlpha > 0.01 && (
            <g opacity={ringLockAlpha}>
              <RotationArc
                cx={CX}
                cy={CY}
                r={R_OUTER_RING + 32}
                startDeg={-135}
                spanDeg={90}
                clockwise={true}
                color="#3FB950"
                strokeWidth={9}
              />
            </g>
          )}
          {/* Output Ring REVERSE Arc when Carrier locked */}
          {carrierLockAlpha > 0.01 && (
            <g opacity={carrierLockAlpha}>
              <RotationArc
                cx={CX}
                cy={CY}
                r={R_OUTER_RING + 32}
                startDeg={-40}
                spanDeg={95}
                clockwise={false}
                color="#FF3E4D"
                strokeWidth={9}
              />
            </g>
          )}
        </g>

        {/* V2/V3 Mobile-First Header: 1 Short Title (>= 48px) + Max 2 Large Data Badges (>= 36px) */}
        <g opacity={hudFadeOpacity}>
          <g transform="translate(540, 62)">
            <rect
              x={-480}
              y={-44}
              width={960}
              height={88}
              rx={16}
              fill="rgba(13, 17, 23, 0.88)"
              stroke="rgba(88, 166, 255, 0.25)"
              strokeWidth={2}
            />
            <text
              x={0}
              y={17}
              textAnchor="middle"
              fill="#F0F6FC"
              fontFamily="Inter, system-ui, -apple-system, sans-serif"
              fontSize="49"
              fontWeight="900"
              letterSpacing="-0.02em"
            >
              {activeHud.sceneTitle}
            </text>
          </g>

          <g transform="translate(290, 166)">
            <rect
              x={-230}
              y={-38}
              width={460}
              height={76}
              rx={14}
              fill="rgba(13, 17, 23, 0.92)"
              stroke={activeHud.badge1Col}
              strokeWidth={3}
            />
            <text
              x={0}
              y={13}
              textAnchor="middle"
              fill={activeHud.badge1Col}
              fontFamily="ui-monospace, Menlo, monospace"
              fontSize="38"
              fontWeight="900"
            >
              {activeHud.badge1}
            </text>
          </g>

          <g transform="translate(790, 166)">
            <rect
              x={-230}
              y={-38}
              width={460}
              height={76}
              rx={14}
              fill="rgba(13, 17, 23, 0.92)"
              stroke={activeHud.badge2Col}
              strokeWidth={3}
            />
            <text
              x={0}
              y={13}
              textAnchor="middle"
              fill={activeHud.badge2Col}
              fontFamily="ui-monospace, Menlo, monospace"
              fontSize="38"
              fontWeight="900"
            >
              {activeHud.badge2}
            </text>
          </g>
        </g>

        {/* Trade-off Real Willis Equation Footer Badge (zero fabricated %) */}
        {tradeoffFooterOpacity > 0.01 && (
          <g transform="translate(540, 1210)" opacity={tradeoffFooterOpacity}>
            <rect
              x={-410}
              y={-42}
              width={820}
              height={84}
              rx={14}
              fill="rgba(13, 17, 23, 0.94)"
              stroke="#F7C948"
              strokeWidth={3}
            />
            <text
              x={0}
              y={11}
              textAnchor="middle"
              fill="#F7C948"
              fontFamily="ui-monospace, Menlo, monospace"
              fontSize="36"
              fontWeight="900"
            >
              60·ω_K = 18·ω_G + 42·ω_H
            </text>
          </g>
        )}
      </svg>
    </div>
  );
};
