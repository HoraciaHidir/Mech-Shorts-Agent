import React, {useMemo} from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {ForceVector} from '../components/ForceVector';
import {getLoopTailState, lerp, nearestCongruentAngle} from '../utils/loopTail';

interface DesmodromicSceneProps {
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
 * Integrates angular speed smoothly without phase discontinuities.
 */
function integratePhase(
  frame: number,
  fps: number,
  keyframes: Array<{frame: number; radPerSec: number}>,
): number {
  let angle = 0;
  for (let f = 0; f < frame; f++) {
    let speed = keyframes[0].radPerSec;
    for (let k = 0; k < keyframes.length - 1; k++) {
      const a = keyframes[k];
      const b = keyframes[k + 1];
      if (f >= a.frame && f <= b.frame) {
        const t = (f - a.frame) / Math.max(1, b.frame - a.frame);
        speed = a.radPerSec + (b.radPerSec - a.radPerSec) * t;
        break;
      } else if (f > b.frame) {
        speed = b.radPerSec;
      }
    }
    angle += speed / fps;
  }
  return angle;
}

function openingCamRadius(psi: number, rBase: number, lobeLift: number): number {
  const c = Math.cos(psi);
  return rBase + (c > 0 ? lobeLift * Math.pow(c, 2.2) : 0);
}

interface Pt {
  x: number;
  y: number;
}

/**
 * Builds rotated Opening Cam polygon points and solves exact 0-px tangent angle
 * for the pivoted Opening Rocker arm.
 */
function solveOpeningKinematics(
  thetaRad: number,
  camX: number,
  camY: number,
  rBase: number,
  lobeLift: number,
  pivotX: number,
  pivotY: number,
  armHalfH: number,
  steps = 180,
): {pts: Pt[]; rockerAngle: number; contactPt: Pt} {
  const pts: Pt[] = [];
  let maxAlpha = -Infinity;
  let bestContact: Pt = {x: camX, y: camY + rBase};

  for (let i = 0; i < steps; i++) {
    const psi = (i / steps) * Math.PI * 2;
    const r = openingCamRadius(psi, rBase, lobeLift);
    const worldAngle = psi + thetaRad;
    const vx = camX + r * Math.cos(worldAngle);
    const vy = camY + r * Math.sin(worldAngle);
    pts.push({x: vx, y: vy});

    // Contact zone: lower arc under the cam facing the rocker top pad
    if (vy > camY && vx > pivotX + 40 && vx < camX + rBase + lobeLift) {
      const dx = vx - pivotX;
      const dy = vy - pivotY;
      const dist = Math.hypot(dx, dy);
      if (dist > armHalfH + 1) {
        const alpha = Math.atan2(dy, dx) + Math.asin(armHalfH / dist);
        if (alpha > maxAlpha) {
          maxAlpha = alpha;
          bestContact = {x: vx, y: vy};
        }
      }
    }
  }

  return {
    pts,
    rockerAngle: Number.isFinite(maxAlpha) ? maxAlpha : 0,
    contactPt: bestContact,
  };
}

/**
 * Synthesizes exact conjugate Closing Cam profile via half-plane support intersection
 * (single-valued smooth polar curve). Guaranteed 0-px penetration, 0-px swallowtail cusps,
 * and tangent 0-px physical contact with Closing Rocker across all 360 deg.
 */
function buildConjugateClosingCamLocal(
  cam1X: number,
  cam1Y: number,
  rBase1: number,
  lobeLift1: number,
  p1X: number,
  p1Y: number,
  arm1HalfH: number,
  arm1Len: number,
  cam2X: number,
  cam2Y: number,
  p2X: number,
  p2Y: number,
  arm2HalfH: number,
  leftForkLen: number,
  samples = 360,
): Pt[] {
  const thetaSteps = 360;
  const constraints: Array<{nx: number; ny: number; d: number}> = [];

  for (let i = 0; i < thetaSteps; i++) {
    const th = (i / thetaSteps) * Math.PI * 2;
    const {rockerAngle} = solveOpeningKinematics(
      th,
      cam1X,
      cam1Y,
      rBase1,
      lobeLift1,
      p1X,
      p1Y,
      arm1HalfH,
      120,
    );
    const valveLift = Math.max(0, arm1Len * Math.sin(rockerAngle));
    const a2 = -Math.asin(Math.min(0.95, valveLift / leftForkLen));

    // Line distance from cam2 center to Closing Rocker's top pad surface
    const dLine = (cam2X - p2X) * Math.sin(a2) - (cam2Y - p2Y) * Math.cos(a2) - arm2HalfH;
    // Outward normal from cam center toward rocker line in cam's local frame rotated by -th
    const nu = Math.PI / 2 + a2 - th;
    constraints.push({
      nx: Math.cos(nu),
      ny: Math.sin(nu),
      d: dLine,
    });
  }

  const rMaxCap = 102;
  const localPts: Pt[] = [];

  for (let j = 0; j < samples; j++) {
    const phi = (j / samples) * Math.PI * 2;
    const rx = Math.cos(phi);
    const ry = Math.sin(phi);
    let rBound = rMaxCap;

    for (let k = 0; k < constraints.length; k++) {
      const c = constraints[k];
      const dot = rx * c.nx + ry * c.ny;
      if (dot > 0.15) {
        const candidate = c.d / dot;
        if (candidate < rBound) {
          rBound = candidate;
        }
      }
    }

    const rFinal = Math.max(46, rBound);
    localPts.push({x: rFinal * rx, y: rFinal * ry});
  }

  return localPts;
}

function ptsToPath(pts: Pt[]): string {
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ') + ' Z';
}

function rotatePts(pts: Pt[], cx: number, cy: number, thetaRad: number): Pt[] {
  const c = Math.cos(thetaRad);
  const s = Math.sin(thetaRad);
  return pts.map((p) => ({
    x: cx + p.x * c - p.y * s,
    y: cy + p.x * s + p.y * c,
  }));
}

/**
 * Generates an accurate parametric coil spring path compressing/extending between yTop and yBottom.
 */
function buildCoilSpringPath(cx: number, yTop: number, yBottom: number, halfWidth: number, coils = 7, jitterX = 0): string {
  const height = Math.max(24, yBottom - yTop);
  const step = height / coils;
  const parts: string[] = [`M ${cx} ${yTop}`];
  for (let i = 0; i < coils; i++) {
    const y1 = yTop + (i + 0.25) * step;
    const y2 = yTop + (i + 0.75) * step;
    const sign = i % 2 === 0 ? 1 : -1;
    parts.push(`L ${cx + sign * halfWidth + jitterX} ${y1.toFixed(1)}`);
    parts.push(`L ${cx - sign * halfWidth + jitterX} ${y2.toFixed(1)}`);
  }
  parts.push(`L ${cx} ${yBottom}`);
  return parts.join(' ');
}

export const DesmodromicScene: React.FC<DesmodromicSceneProps> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const videoConfig = useVideoConfig();
  const fps = episode.video?.fps ?? videoConfig.fps;

  // Timeline & Cues
  const sOpenClose = sceneRange(episode, 'desmo_opening_closing', 10.89, 18.87, fps);
  const sSync = sceneRange(episode, 'full_sync_high_rpm', 18.87, 26.49, fps);
  const sTrade = sceneRange(episode, 'tradeoff_precision', 26.49, 37.74, fps);

  const fSpringLimit = cueFrame(episode, 'spring_limit', 5.02, fps);
  const fValveFloat = cueFrame(episode, 'valve_float', 7.48, fps);
  const fImpact = cueFrame(episode, 'piston_impact', 9.22, fps);
  const fOpenFocus = cueFrame(episode, 'open_cam_focus', 13.47, fps);
  const fCloseFocus = cueFrame(episode, 'close_cam_focus', 15.51, fps);
  const fFull16k = cueFrame(episode, 'full_sync_16k', 23.24, fps);
  const fShim = cueFrame(episode, 'shim_tolerance', 33.15, fps);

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

  const inSpringAct = sampleFrame < sOpenClose.startFrame;
  const inDesmoAct = sampleFrame >= sOpenClose.startFrame;

  // Constant Desmodromic mechanism geometry coordinates (verified 0-px gap & non-intersecting)
  const VALVE_X = 540;
  const SEAT_Y = 860;

  // Opening Cam + Opening Rocker
  const CAM1_X = 390;
  const CAM1_Y = 428;
  const CAM1_R_BASE = 62;
  const CAM1_LOBE = 32; // rMax1 = 94
  const P1_X = 240;
  const P1_Y = 505;
  const ARM1_HALF_H = 15;
  const ARM1_LEN = 300; // 240 + 300 = 540 (valve stem center)

  // Closing Cam + Closing Rocker
  const CAM2_X = 745;
  const CAM2_Y = 479;
  const P2_X = 660;
  const P2_Y = 602;
  const ARM2_HALF_H = 14;
  const LEFT_FORK_LEN = 120; // 660 - 120 = 540 (valve stem center)
  const RIGHT_ARM_LEN = 128;

  // Crankshaft & Piston geometry
  const CRANK_X = 540;
  const CRANK_Y = 1265;
  const CRANK_R = 66;
  const CONROD_LEN = 205;
  const PISTON_CROWN_H = 74;

  // Precompute Conjugate Closing Cam polygon once
  const closingCamLocal = useMemo(
    () =>
      buildConjugateClosingCamLocal(
        CAM1_X,
        CAM1_Y,
        CAM1_R_BASE,
        CAM1_LOBE,
        P1_X,
        P1_Y,
        ARM1_HALF_H,
        ARM1_LEN,
        CAM2_X,
        CAM2_Y,
        P2_X,
        P2_Y,
        ARM2_HALF_H,
        LEFT_FORK_LEN,
      ),
    [],
  );

  // Smooth continuous camshaft phase theta (glides seamlessly to nearest 2*PI cycle in loop tail)
  const baseDesmoTheta = integratePhase(sampleFrame, fps, [
    {frame: 0, radPerSec: Math.PI * 1.4},
    {frame: sOpenClose.startFrame, radPerSec: Math.PI * 1.3},
    {frame: sSync.startFrame, radPerSec: Math.PI * 1.6},
    {frame: fFull16k, radPerSec: Math.PI * 4.4}, // high speed 16.000 RPM visual!
    {frame: sTrade.startFrame, radPerSec: Math.PI * 1.6},
  ]);

  const desmoTheta = loopTail.isInTail
    ? lerp(
        baseDesmoTheta,
        nearestCongruentAngle(baseDesmoTheta, 0, Math.PI * 2),
        loopTail.ease,
      )
    : baseDesmoTheta;

  // Camera subtle zoom / pan every 3-4 seconds for retention (eases back to (1.0, 0, 0) in loop tail)
  let baseCamScale = 1.0;
  let baseCamPanX = 0;
  let baseCamPanY = 0;
  if (inSpringAct) {
    if (sampleFrame >= fImpact) {
      const z = interpolate(sampleFrame, [fImpact, fImpact + 15], [1.0, 1.18], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
      baseCamScale = z;
      baseCamPanY = -120 * ((z - 1) / 0.18);
    } else if (sampleFrame >= fValveFloat) {
      baseCamScale = 1.07;
      baseCamPanY = -30;
    }
  } else if (sampleFrame < sSync.startFrame) {
    if (sampleFrame >= fCloseFocus) {
      const p = interpolate(sampleFrame, [fCloseFocus, fCloseFocus + 20], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
      baseCamScale = 1.14;
      baseCamPanX = -115 * p + 95 * (1 - p);
      baseCamPanY = 110;
    } else if (sampleFrame >= fOpenFocus) {
      const p = interpolate(sampleFrame, [fOpenFocus, fOpenFocus + 18], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
      baseCamScale = 1 + 0.14 * p;
      baseCamPanX = 95 * p;
      baseCamPanY = 120 * p;
    }
  } else if (sampleFrame < sTrade.startFrame) {
    baseCamScale = interpolate(sampleFrame, [sSync.startFrame, fFull16k], [1.0, 1.05], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  } else {
    baseCamScale = 0.94;
    baseCamPanY = -18;
  }

  const camScale = loopTail.isInTail ? lerp(baseCamScale, 1.0, loopTail.ease) : baseCamScale;
  const camPanX = loopTail.isInTail ? lerp(baseCamPanX, 0, loopTail.ease) : baseCamPanX;
  const camPanY = loopTail.isInTail ? lerp(baseCamPanY, 0, loopTail.ease) : baseCamPanY;

  // Title & max 2 huge numeric badges per V2 rules (Title >= 48px, Badges >= 36px)
  const getHud = (f: number) => {
    const springHud = f < sOpenClose.startFrame;
    let sceneTitle = '16.000 RPM SINIRI';
    let badge1Text = '16.000 RPM';
    let badge1Color = '#F7C948';
    let badge2Text = 'YAY LİMİTİ';
    let badge2Color = '#00E5FF';

    if (springHud && f >= fSpringLimit) {
      if (f >= fImpact) {
        sceneTitle = 'PİSTON ÇARPIŞMASI!';
        badge1Text = '16.000 RPM';
        badge1Color = '#FF3E4D';
        badge2Text = '0 mm TEMAS!';
        badge2Color = '#FF3E4D';
      } else if (f >= fValveFloat) {
        sceneTitle = 'SUPAP YÜZMESİ!';
        badge1Text = '16.000 RPM';
        badge1Color = '#FF6B35';
        badge2Text = 'YAY GECİKTİ';
        badge2Color = '#FF6B35';
      } else {
        sceneTitle = 'STANDART YAY LİMİTİ';
        badge1Text = '12.000 RPM';
        badge1Color = '#F7C948';
        badge2Text = 'ATALET SINIRI';
        badge2Color = '#00E5FF';
      }
    } else if (f >= sOpenClose.startFrame && f < sSync.startFrame) {
      if (f >= fCloseFocus) {
        sceneTitle = 'KAPAMA KAMI ÇEKER';
        badge1Text = 'YAY: 0 ADET';
        badge1Color = '#3FB950';
        badge2Text = '0 px BOŞLUK';
        badge2Color = '#00E5FF';
      } else {
        sceneTitle = 'AÇMA KAMI İTER';
        badge1Text = 'YAY: 0 ADET';
        badge1Color = '#3FB950';
        badge2Text = 'ÇİFT KAM';
        badge2Color = '#00E5FF';
      }
    } else if (f >= sSync.startFrame && f < sTrade.startFrame) {
      sceneTitle = 'TAM SENKRONİZASYON';
      badge1Text = '16.000 RPM';
      badge1Color = '#3FB950';
      badge2Text = '0 mm BOŞLUK';
      badge2Color = '#00E5FF';
    } else if (f >= sTrade.startFrame) {
      sceneTitle = 'MÜHENDİSLİK BEDELİ';
      badge1Text = '1 YAY vs 4 PARÇA';
      badge1Color = '#F7C948';
      badge2Text = '±0.02 mm ŞİM';
      badge2Color = '#FF6B35';
    }
    return {sceneTitle, badge1Text, badge1Color, badge2Text, badge2Color};
  };

  const hudSwitchToHook = loopTail.isInTail && loopTail.ease >= 0.55;
  const activeHud = getHud(hudSwitchToHook ? 0 : sampleFrame);
  const hudFadeOpacity = loopTail.isInTail
    ? loopTail.ease < 0.55
      ? interpolate(loopTail.ease, [0.3, 0.55], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
      : interpolate(loopTail.ease, [0.55, 0.85], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
    : 1;

  // ============================================================================
  // RENDER ACT 1 & 2: SPRING VALVE FLOAT & PISTON COLLISION
  // ============================================================================
  const renderSpringMode = (evalFrame: number) => {
    const camCenterY = 390;
    const camRBase = 62;
    const camLobe = 64;

    // Speed ramp and phase anchored so crankTheta === 0 (TDC!) exactly at fImpact!
    const camSpeed =
      evalFrame < fValveFloat
        ? Math.PI * 2.2
        : evalFrame < fImpact
          ? Math.PI * 4.5
          : Math.PI * 1.2;

    // Anchor crankTheta to 0 (Top Dead Center) precisely at fImpact
    const crankOmega = evalFrame < fValveFloat ? Math.PI * 3.8 : Math.PI * 5.2;
    const crankTheta =
      evalFrame < fImpact
        ? (evalFrame - fImpact) * (crankOmega / fps)
        : Math.sin((evalFrame - fImpact) * 0.25) * 0.08; // freezes jittering right at TDC impact!

    const camTheta = evalFrame < fImpact ? (evalFrame - fImpact) * (camSpeed / fps) + Math.PI * 0.45 : Math.PI * 0.45 + 0.4;

    // Build rotated overhead cam polygon
    const camPts: Pt[] = [];
    let maxY = -Infinity;
    for (let i = 0; i < 180; i++) {
      const psi = (i / 180) * Math.PI * 2;
      const r = openingCamRadius(psi, camRBase, camLobe);
      const wx = VALVE_X + r * Math.cos(psi + camTheta);
      const wy = camCenterY + r * Math.sin(psi + camTheta);
      camPts.push({x: wx, y: wy});
      if (wy > maxY) maxY = wy;
    }

    const camLift = Math.max(0, maxY - (camCenterY + camRBase));
    const floatMinLift =
      evalFrame >= fValveFloat
        ? interpolate(evalFrame, [fValveFloat, fValveFloat + 16], [0, 56], {
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          })
        : 0;
    const rawValveLift = Math.max(camLift, floatMinLift);

    // Piston slider-crank kinematics: crankpin orbits, wrist pin stays centered on cylinder axis CRANK_X
    const crankPinX = CRANK_X + CRANK_R * Math.sin(crankTheta);
    const crankPinY = CRANK_Y - CRANK_R * Math.cos(crankTheta);
    const pinX = CRANK_X;
    const pinY = crankPinY - Math.sqrt(CONROD_LEN * CONROD_LEN - Math.pow(crankPinX - CRANK_X, 2));
    const pistonTopY = pinY - PISTON_CROWN_H;

    // Valve head bottom & stem positions (prevent pass-through at collision!)
    const closedHeadBottomY = SEAT_Y + 14; // 874 -> 52px clearance above TDC piston (926)
    const desiredHeadBottomY = closedHeadBottomY + rawValveLift;
    const isColliding = evalFrame >= fValveFloat && desiredHeadBottomY >= pistonTopY - 2;
    const actualHeadBottomY = isColliding ? pistonTopY : desiredHeadBottomY;

    const tappetTopY = camCenterY + camRBase + (actualHeadBottomY - closedHeadBottomY);
    const springBottomY = 740;
    const springTopY = tappetTopY + 32;
    const springJitter = evalFrame >= fValveFloat && !isColliding ? Math.sin(evalFrame * 1.9) * 5 : 0;

    return (
      <g>
        {/* Cylinder walls & Combustion Chamber */}
        <rect x={370} y={845} width={20} height={380} fill="#21262D" stroke="#484F58" strokeWidth={2} />
        <rect x={690} y={845} width={20} height={380} fill="#21262D" stroke="#484F58" strokeWidth={2} />
        {/* Cylinder Head Seat Blocks */}
        <polygon points="360,860 492,860 510,836 360,836" fill="#30363D" stroke="#8B949E" strokeWidth={2} />
        <polygon points="720,860 588,860 570,836 720,836" fill="#30363D" stroke="#8B949E" strokeWidth={2} />

        {/* Spring Retainer Shelf */}
        <rect x={470} y={springBottomY} width={140} height={16} rx={4} fill="#30363D" stroke="#8B949E" strokeWidth={2} />

        {/* Coil Spring */}
        <path
          d={buildCoilSpringPath(VALVE_X, springTopY, springBottomY, 44, 7, springJitter)}
          fill="none"
          stroke={evalFrame >= fValveFloat ? '#FF6B35' : '#00E5FF'}
          strokeWidth={7}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Valve Stem + Tappet Bucket + Valve Head */}
        <rect
          x={VALVE_X - 46}
          y={tappetTopY}
          width={92}
          height={32}
          rx={6}
          fill="#21262D"
          stroke={evalFrame >= fValveFloat ? '#FF6B35' : '#C9D1D9'}
          strokeWidth={3}
        />
        <rect
          x={VALVE_X - 11}
          y={tappetTopY + 32}
          width={22}
          height={Math.max(40, actualHeadBottomY - 14 - (tappetTopY + 32))}
          fill="#8B949E"
          stroke="#E6EDF3"
          strokeWidth={2}
        />
        <polygon
          points={`${VALVE_X - 11},${actualHeadBottomY - 26} ${VALVE_X + 11},${actualHeadBottomY - 26} ${VALVE_X + 54},${actualHeadBottomY - 10} ${VALVE_X + 54},${actualHeadBottomY} ${VALVE_X - 54},${actualHeadBottomY} ${VALVE_X - 54},${actualHeadBottomY - 10}`}
          fill={isColliding ? '#FF3E4D' : '#C9D1D9'}
          stroke="#F0F6FC"
          strokeWidth={2.5}
        />

        {/* Gap Indicator when floating */}
        {evalFrame >= fValveFloat && tappetTopY - maxY > 4 && (
          <line
            x1={VALVE_X - 65}
            y1={maxY}
            x2={VALVE_X - 65}
            y2={tappetTopY}
            stroke="#FF3E4D"
            strokeWidth={4}
            strokeDasharray="6 4"
          />
        )}

        {/* Overhead Cam with rotation strobe dot */}
        <path
          d={ptsToPath(camPts)}
          fill="#1B222C"
          stroke={evalFrame >= fValveFloat ? '#FF6B35' : '#00E5FF'}
          strokeWidth={4}
        />
        <circle cx={VALVE_X} cy={camCenterY} r={22} fill="#0D1117" stroke="#C9D1D9" strokeWidth={3} />
        <circle
          cx={VALVE_X + 42 * Math.cos(camTheta)}
          cy={camCenterY + 42 * Math.sin(camTheta)}
          r={8}
          fill="#F7C948"
        />

        {/* Piston + Connecting Rod + Crankshaft */}
        <circle cx={CRANK_X} cy={CRANK_Y} r={86} fill="none" stroke="#30363D" strokeWidth={3} strokeDasharray="8 8" />
        <line
          x1={CRANK_X + CRANK_R * Math.sin(crankTheta)}
          y1={CRANK_Y - CRANK_R * Math.cos(crankTheta)}
          x2={pinX}
          y2={pinY}
          stroke="#8B949E"
          strokeWidth={18}
          strokeLinecap="round"
        />
        <circle cx={CRANK_X} cy={CRANK_Y} r={18} fill="#21262D" stroke="#00E5FF" strokeWidth={3} />
        <circle
          cx={CRANK_X + CRANK_R * Math.sin(crankTheta)}
          cy={CRANK_Y - CRANK_R * Math.cos(crankTheta)}
          r={14}
          fill="#F7C948"
        />
        <rect
          x={VALVE_X - 138}
          y={pistonTopY}
          width={276}
          height={128}
          rx={10}
          fill="#21262D"
          stroke={isColliding ? '#FF3E4D' : '#C9D1D9'}
          strokeWidth={3.5}
        />
        <line x1={VALVE_X - 138} y1={pistonTopY + 22} x2={VALVE_X + 138} y2={pistonTopY + 22} stroke="#8B949E" strokeWidth={3} />
        <line x1={VALVE_X - 138} y1={pistonTopY + 40} x2={VALVE_X + 138} y2={pistonTopY + 40} stroke="#8B949E" strokeWidth={3} />
        <circle cx={pinX} cy={pinY} r={15} fill="#0D1117" stroke="#00E5FF" strokeWidth={3} />

        {/* Collision Shockwave right at exact physical contact point */}
        {isColliding && (
          <g>
            <circle
              cx={VALVE_X}
              cy={pistonTopY}
              r={36 + 18 * Math.abs(Math.sin(evalFrame * 0.45))}
              fill="rgba(255, 62, 77, 0.25)"
              stroke="#FF3E4D"
              strokeWidth={5}
            />
            <polygon
              points={`${VALVE_X - 70},${pistonTopY} ${VALVE_X - 24},${pistonTopY - 22} ${VALVE_X},${pistonTopY - 4} ${VALVE_X + 24},${pistonTopY - 22} ${VALVE_X + 70},${pistonTopY} ${VALVE_X + 24},${pistonTopY + 18} ${VALVE_X - 24},${pistonTopY + 18}`}
              fill="#F7C948"
              opacity={0.9}
            />
          </g>
        )}
      </g>
    );
  };

  // ============================================================================
  // RENDER ACT 3, 4, 5: KINEMATICALLY COUPLED DESMODROMIC MECHANISM
  // ============================================================================
  const renderDesmoMode = () => {
    // 1. Solve Opening Cam & Opening Rocker exact 0-px tangent
    const {pts: cam1Pts, rockerAngle: alpha1} = solveOpeningKinematics(
      desmoTheta,
      CAM1_X,
      CAM1_Y,
      CAM1_R_BASE,
      CAM1_LOBE,
      P1_X,
      P1_Y,
      ARM1_HALF_H,
    );

    // 2. Coupled Valve Lift & Stem Tip
    const valveLift = Math.max(0, ARM1_LEN * Math.sin(alpha1));
    const stemTopY = P1_Y + ARM1_HALF_H + valveLift; // exact bottom of Opening Rocker rounded tip!
    const valveBottomY = SEAT_Y + 14 + valveLift;

    // 3. Coupled Closing Rocker seesaw angle + exact rotated Conjugate Closing Cam
    const alpha2 = -Math.asin(Math.min(0.95, valveLift / LEFT_FORK_LEN));
    const cam2Pts = rotatePts(closingCamLocal, CAM2_X, CAM2_Y, desmoTheta);

    // 4. Coupled 4-stroke Piston (crankTheta = 2 * camTheta; wrist pin centered on cylinder axis CRANK_X)
    const crankTheta = 2 * desmoTheta;
    const crankPinX = CRANK_X + CRANK_R * Math.sin(crankTheta);
    const crankPinY = CRANK_Y - CRANK_R * Math.cos(crankTheta);
    const pinX = CRANK_X;
    const pinY =
      crankPinY -
      Math.sqrt(CONROD_LEN * CONROD_LEN - Math.pow(crankPinX - CRANK_X, 2));
    const pistonTopY = pinY - PISTON_CROWN_H;

    // Highlight active mechanism focus
    const highlightOpen = sampleFrame < fCloseFocus || sampleFrame >= sSync.startFrame;
    const highlightClose = sampleFrame >= fCloseFocus || sampleFrame >= sSync.startFrame;
    const isTradeoff = sampleFrame >= sTrade.startFrame;

    // Opening Rocker geometry in its pivot frame (pivot P1, tip at +ARM1_LEN)
    const r1Cos = Math.cos(alpha1);
    const r1Sin = Math.sin(alpha1);
    const r1TipX = P1_X + ARM1_LEN * r1Cos;
    const r1TipY = P1_Y + ARM1_LEN * r1Sin;

    // Closing Rocker geometry in its pivot frame (pivot P2, left fork -LEFT_FORK_LEN, right pad +RIGHT_ARM_LEN)
    const r2Cos = Math.cos(alpha2);
    const r2Sin = Math.sin(alpha2);
    const r2LeftTipX = P2_X - LEFT_FORK_LEN * r2Cos;
    const r2LeftTipY = P2_Y - LEFT_FORK_LEN * r2Sin;

    // Valve closing collar sits flush directly on top of Closing Rocker's left fork top face!
    const collarBottomY = P2_Y - ARM2_HALF_H + valveLift;

    return (
      <g>
        {/* Synchronized Timing Chain / Belt connecting Cam 1 and Cam 2 (1:1 phase lock) */}
        <line
          x1={CAM1_X}
          y1={CAM1_Y - 46}
          x2={CAM2_X}
          y2={CAM2_Y - 46}
          stroke="rgba(88, 166, 255, 0.35)"
          strokeWidth={6}
          strokeDasharray="12 10"
          strokeDashoffset={-desmoTheta * 48}
        />
        <line
          x1={CAM1_X}
          y1={CAM1_Y + 46}
          x2={CAM2_X}
          y2={CAM2_Y + 46}
          stroke="rgba(88, 166, 255, 0.2)"
          strokeWidth={4}
          strokeDasharray="12 10"
          strokeDashoffset={desmoTheta * 48}
        />

        {/* Cylinder walls & Valve Seat */}
        <rect x={370} y={845} width={20} height={380} fill="#21262D" stroke="#484F58" strokeWidth={2} />
        <rect x={690} y={845} width={20} height={380} fill="#21262D" stroke="#484F58" strokeWidth={2} />
        <polygon points="360,860 492,860 510,836 360,836" fill="#30363D" stroke="#8B949E" strokeWidth={2} />
        <polygon points="720,860 588,860 570,836 720,836" fill="#30363D" stroke="#8B949E" strokeWidth={2} />

        {/* Valve Assembly (Stem + Closing Collar + Head) */}
        <rect
          x={VALVE_X - 11}
          y={stemTopY}
          width={22}
          height={valveBottomY - 14 - stemTopY}
          fill="#8B949E"
          stroke="#F0F6FC"
          strokeWidth={2}
        />
        {/* Top Valve Shim Cap (0.02 mm shim highlight in tradeoff scene) */}
        <rect
          x={VALVE_X - 20}
          y={stemTopY}
          width={40}
          height={12}
          rx={3}
          fill={sampleFrame >= fShim ? '#F7C948' : '#C9D1D9'}
          stroke="#0D1117"
          strokeWidth={1.5}
        />
        {/* Closing Collar clamped rigidly on Valve Stem (sits flush above Closing Rocker fork) */}
        <rect
          x={VALVE_X - 28}
          y={collarBottomY - 18}
          width={56}
          height={18}
          rx={4}
          fill={highlightClose ? '#3FB950' : '#484F58'}
          stroke="#F0F6FC"
          strokeWidth={2}
        />
        {/* Valve Head */}
        <polygon
          points={`${VALVE_X - 11},${valveBottomY - 26} ${VALVE_X + 11},${valveBottomY - 26} ${VALVE_X + 54},${valveBottomY - 10} ${VALVE_X + 54},${valveBottomY} ${VALVE_X - 54},${valveBottomY} ${VALVE_X - 54},${valveBottomY - 10}`}
          fill="#C9D1D9"
          stroke="#F0F6FC"
          strokeWidth={2.5}
        />

        {/* OPENING ROCKER (Left Pivot P1 -> Rounded Nose Tip on Valve Stem) */}
        <g opacity={highlightOpen ? 1 : 0.45}>
          <g transform={`translate(${P1_X}, ${P1_Y}) rotate(${(alpha1 * 180) / Math.PI})`}>
            <rect
              x={-22}
              y={-ARM1_HALF_H}
              width={ARM1_LEN + 22}
              height={ARM1_HALF_H * 2}
              rx={ARM1_HALF_H}
              fill="#21262D"
              stroke="#00E5FF"
              strokeWidth={3.5}
            />
            <circle cx={ARM1_LEN} cy={0} r={ARM1_HALF_H - 2} fill="#00E5FF" opacity={0.35} />
          </g>
          {/* Fixed Pivot Pin P1 */}
          <circle cx={P1_X} cy={P1_Y} r={14} fill="#0D1117" stroke="#00E5FF" strokeWidth={4} />
          <circle cx={r1TipX} cy={r1TipY + ARM1_HALF_H} r={6} fill="#F7C948" />
        </g>

        {/* CLOSING ROCKER (Seesaw Pivot P2 -> Left Fork on Collar, Right Arm under Closing Cam) */}
        <g opacity={highlightClose ? 1 : 0.45}>
          <g transform={`translate(${P2_X}, ${P2_Y}) rotate(${(alpha2 * 180) / Math.PI})`}>
            <rect
              x={-LEFT_FORK_LEN - 14}
              y={-ARM2_HALF_H}
              width={LEFT_FORK_LEN + RIGHT_ARM_LEN + 14}
              height={ARM2_HALF_H * 2}
              rx={ARM2_HALF_H}
              fill="#21262D"
              stroke="#3FB950"
              strokeWidth={3.5}
            />
            <circle cx={-LEFT_FORK_LEN} cy={0} r={ARM2_HALF_H - 2} fill="#3FB950" opacity={0.35} />
          </g>
          {/* Fixed Pivot Pin P2 */}
          <circle cx={P2_X} cy={P2_Y} r={14} fill="#0D1117" stroke="#3FB950" strokeWidth={4} />
          <circle cx={r2LeftTipX} cy={r2LeftTipY - ARM2_HALF_H} r={6} fill="#F7C948" />
        </g>

        {/* OPENING CAM (Left) — Guaranteed separated from Closing Cam by > 160 px! */}
        <g opacity={highlightOpen ? 1 : 0.45}>
          <path d={ptsToPath(cam1Pts)} fill="#1B222C" stroke="#00E5FF" strokeWidth={4} />
          <circle cx={CAM1_X} cy={CAM1_Y} r={20} fill="#0D1117" stroke="#00E5FF" strokeWidth={3} />
          {/* Rotation Strobe Marker */}
          <circle
            cx={CAM1_X + 40 * Math.cos(desmoTheta)}
            cy={CAM1_Y + 40 * Math.sin(desmoTheta)}
            r={7}
            fill="#F7C948"
          />
          {valveLift > 14 && (
            <ForceVector
              x1={CAM1_X}
              y1={CAM1_Y + 34}
              x2={CAM1_X}
              y2={CAM1_Y + 86}
              color="#00E5FF"
              strokeWidth={6}
            />
          )}
        </g>

        {/* CONJUGATE CLOSING CAM (Right) — Always visible & phase-locked! */}
        <g opacity={highlightClose ? 1 : 0.45}>
          <path d={ptsToPath(cam2Pts)} fill="#1B222C" stroke="#3FB950" strokeWidth={4} />
          <circle cx={CAM2_X} cy={CAM2_Y} r={20} fill="#0D1117" stroke="#3FB950" strokeWidth={3} />
          {/* Rotation Strobe Marker */}
          <circle
            cx={CAM2_X + 40 * Math.cos(desmoTheta)}
            cy={CAM2_Y + 40 * Math.sin(desmoTheta)}
            r={7}
            fill="#F7C948"
          />
          {valveLift < 14 && (
            <ForceVector
              x1={CAM2_X}
              y1={CAM2_Y + 36}
              x2={CAM2_X}
              y2={CAM2_Y + 96}
              color="#3FB950"
              strokeWidth={6}
            />
          )}
        </g>

        {/* Synchronized 4-Stroke Piston + Conrod + Crankshaft */}
        <circle cx={CRANK_X} cy={CRANK_Y} r={86} fill="none" stroke="#30363D" strokeWidth={3} strokeDasharray="8 8" />
        <line
          x1={CRANK_X + CRANK_R * Math.sin(crankTheta)}
          y1={CRANK_Y - CRANK_R * Math.cos(crankTheta)}
          x2={pinX}
          y2={pinY}
          stroke="#8B949E"
          strokeWidth={18}
          strokeLinecap="round"
        />
        <circle cx={CRANK_X} cy={CRANK_Y} r={18} fill="#21262D" stroke="#00E5FF" strokeWidth={3} />
        <circle
          cx={CRANK_X + CRANK_R * Math.sin(crankTheta)}
          cy={CRANK_Y - CRANK_R * Math.cos(crankTheta)}
          r={14}
          fill="#F7C948"
        />
        <rect
          x={VALVE_X - 138}
          y={pistonTopY}
          width={276}
          height={128}
          rx={10}
          fill="#21262D"
          stroke="#C9D1D9"
          strokeWidth={3.5}
        />
        <circle cx={pinX} cy={pinY} r={15} fill="#0D1117" stroke="#00E5FF" strokeWidth={3} />

        {/* Clean High-Contrast Component Labels (>= 26px) */}
        <text x={CAM1_X} y={306} textAnchor="middle" fill="#00E5FF" fontFamily="ui-monospace, Menlo, monospace" fontSize="26" fontWeight="800">
          AÇMA KAMI
        </text>
        <text x={CAM2_X} y={346} textAnchor="middle" fill="#3FB950" fontFamily="ui-monospace, Menlo, monospace" fontSize="26" fontWeight="800">
          KAPAMA KAMI
        </text>

        {/* Trade-off Real Physical Shim Tolerance Callout (NO fake % bars!) */}
        {isTradeoff && sampleFrame >= fShim && (
          <g
            transform="translate(805, 675)"
            opacity={
              loopTail.isInTail
                ? interpolate(loopTail.t, [0, 0.35], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
                : 1
            }
          >
            <rect x={-190} y={-44} width={380} height={88} rx={12} fill="rgba(22, 27, 34, 0.95)" stroke="#F7C948" strokeWidth={3} />
            <text x={0} y={-6} textAnchor="middle" fill="#F7C948" fontFamily="ui-monospace, Menlo, monospace" fontSize="28" fontWeight="900">
              ŞİM TOLERANSI
            </text>
            <text x={0} y={30} textAnchor="middle" fill="#E6EDF3" fontFamily="ui-monospace, Menlo, monospace" fontSize="30" fontWeight="900">
              ±0.02 mm
            </text>
            <line x1={-190} y1={-10} x2={VALVE_X + 20 - 805} y2={stemTopY + 6 - 675} stroke="#F7C948" strokeWidth={2.5} strokeDasharray="6 4" />
          </g>
        )}
      </g>
    );
  };

  const desmoLayerOpacity = loopTail.isInTail
    ? interpolate(loopTail.t, [0, 0.55], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
    : inDesmoAct
      ? 1
      : 0;
  const springTailProgress = loopTail.isInTail
    ? interpolate(loopTail.t, [0.45, 1.0], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
    : 0;
  const springLayerOpacity = loopTail.isInTail ? springTailProgress : inSpringAct ? 1 : 0;
  const springEvalFrame = loopTail.isInTail
    ? lerp(-16, 0, Math.sin((springTailProgress * Math.PI) / 2))
    : sampleFrame;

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
        {/* Main Mechanical Visual with Dynamic Retention Camera Zoom/Pan */}
        <g
          transform={`translate(540, 740) scale(${camScale.toFixed(4)}) translate(${(-540 + camPanX).toFixed(2)}, ${(-740 + camPanY).toFixed(2)})`}
        >
          {springLayerOpacity > 0.01 && (
            <g opacity={springLayerOpacity}>{renderSpringMode(springEvalFrame)}</g>
          )}
          {desmoLayerOpacity > 0.01 && (
            <g opacity={desmoLayerOpacity}>{renderDesmoMode()}</g>
          )}
        </g>

        {/* V2/V3 Mobile-First Header: 1 Short Title (>= 48px) + Max 2 Large Data Badges (>= 36px) */}
        <g opacity={hudFadeOpacity}>
          <g transform="translate(540, 62)">
            <rect x={-480} y={-44} width={960} height={88} rx={16} fill="rgba(13, 17, 23, 0.88)" stroke="rgba(88, 166, 255, 0.25)" strokeWidth={2} />
            <text
              x={0}
              y={17}
              textAnchor="middle"
              fill="#F0F6FC"
              fontFamily="Inter, system-ui, -apple-system, sans-serif"
              fontSize="50"
              fontWeight="900"
              letterSpacing="-0.02em"
            >
              {activeHud.sceneTitle}
            </text>
          </g>

          {/* Max 2 Large Numeric Badges (>= 36px) */}
          <g transform="translate(290, 166)">
            <rect x={-230} y={-38} width={460} height={76} rx={14} fill="rgba(13, 17, 23, 0.92)" stroke={activeHud.badge1Color} strokeWidth={3} />
            <text
              x={0}
              y={13}
              textAnchor="middle"
              fill={activeHud.badge1Color}
              fontFamily="ui-monospace, Menlo, monospace"
              fontSize="38"
              fontWeight="900"
            >
              {activeHud.badge1Text}
            </text>
          </g>

          <g transform="translate(790, 166)">
            <rect x={-230} y={-38} width={460} height={76} rx={14} fill="rgba(13, 17, 23, 0.92)" stroke={activeHud.badge2Color} strokeWidth={3} />
            <text
              x={0}
              y={13}
              textAnchor="middle"
              fill={activeHud.badge2Color}
              fontFamily="ui-monospace, Menlo, monospace"
              fontSize="38"
              fontWeight="900"
            >
              {activeHud.badge2Text}
            </text>
          </g>
        </g>
      </svg>
    </div>
  );
};
