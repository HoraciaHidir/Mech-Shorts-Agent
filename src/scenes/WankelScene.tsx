import React, {useMemo} from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {InternalRingGear, SpurGear} from '../components/MechanicalPrimitives';
import {getLoopTailState, lerp, nearestCongruentAngle} from '../utils/loopTail';

interface WankelSceneProps {
  episode: EpisodeData;
  overrideFrame?: number;
}

interface Pt {
  x: number;
  y: number;
}

function cueFrame(episode: EpisodeData, cueName: string, fallbackSec: number, fps: number): number {
  const found = episode.timeline?.cues?.[cueName];
  return found ? found.start_frame : Math.round(fallbackSec * fps);
}

function sceneRange(
  episode: EpisodeData,
  sceneId: string,
  fallbackStart: number,
  fallbackEnd: number,
  fps: number,
) {
  const found = episode.timeline?.scenes?.find((s) => s.id === sceneId);
  return {
    startFrame: found ? found.start_frame : Math.round(fallbackStart * fps),
    endFrame: found ? found.end_frame : Math.round(fallbackEnd * fps),
  };
}

/**
 * Integrates eccentric shaft angular velocity continuously without phase discontinuities.
 */
function integrateShaftDeg(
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

function epitrochoidPoint(cx: number, cy: number, e: number, R: number, alpha: number): Pt {
  return {
    x: cx + e * Math.cos(3 * alpha) + R * Math.cos(alpha),
    y: cy + e * Math.sin(3 * alpha) + R * Math.sin(alpha),
  };
}

/**
 * Evaluates a rotor flank point between apex k and apex k+1 (u in [0, 1]) in world coordinates.
 * Guarantees 0-px wall interference at minor waist (clearance = 0.5*R - 2*e - bulge > 20 px)
 * while matching each apex exactly to epitrochoidPoint(alpha_k).
 */
function rotorFlankPoint(
  rx: number,
  ry: number,
  R: number,
  rotorRad: number,
  faceIdx: number,
  u: number,
  bulge = 34,
): Pt {
  const a0 = rotorRad + (faceIdx * 2 * Math.PI) / 3;
  const a1 = rotorRad + ((faceIdx + 1) * 2 * Math.PI) / 3;
  const p0 = {x: rx + R * Math.cos(a0), y: ry + R * Math.sin(a0)};
  const p1 = {x: rx + R * Math.cos(a1), y: ry + R * Math.sin(a1)};

  const midAngle = rotorRad + ((faceIdx + 0.5) * 2 * Math.PI) / 3;
  const nx = Math.cos(midAngle);
  const ny = Math.sin(midAngle);

  // Smooth circular-arc style bulge with shallow central combustion recess pocket
  const arc = Math.sin(Math.PI * u) * bulge;
  const pocket = 5.5 * Math.exp(-Math.pow((u - 0.5) / 0.14, 2));
  const offset = arc - pocket;

  return {
    x: p0.x + (p1.x - p0.x) * u + nx * offset,
    y: p0.y + (p1.y - p0.y) * u + ny * offset,
  };
}

function ptsToPath(pts: Pt[], close = true): string {
  if (pts.length === 0) return '';
  const body = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
    .join(' ');
  return close ? `${body} Z` : body;
}

export const WankelScene: React.FC<WankelSceneProps> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const videoConfig = useVideoConfig();
  const fps = episode.video?.fps ?? videoConfig.fps;

  // Classic Mazda-proportioned Wankel kinematics (K = R / e = 6.59)
  const CX = 540;
  const CY = 685;
  const E_ECC = 44; // 2*e = 88px sun pitch radius, 3*e = 132px rotor ring pitch radius
  const R_GEN = 290; // Major half-axis R+e = 334px, waist half-axis R-e = 246px
  const FLANK_BULGE = 34;

  // Timeline & cues
  const sEpitrochoid = sceneRange(episode, 'epitrochoid_geometry', 3.4, 12.0, fps);
  const sGearing = sceneRange(episode, 'gearing_3_to_1', 12.0, 21.5, fps);
  const sStrokes = sceneRange(episode, 'concurrent_strokes', 21.5, 31.0, fps);
  const sTrade = sceneRange(episode, 'tradeoff_apex_wear', 31.0, 41.0, fps);

  const fGearLock = cueFrame(episode, 'gear_ratio_lock', 12.5, fps);
  const fShaft31 = cueFrame(episode, 'shaft_3_to_1', 15.0, fps);
  const fApexContact = cueFrame(episode, 'apex_seal_contact', 18.0, fps);
  const fCompression = cueFrame(episode, 'compression_pocket', 23.0, fps);
  const fCombustion = cueFrame(episode, 'combustion_flash', 25.0, fps);
  const fExhaust = cueFrame(episode, 'exhaust_port', 27.5, fps);
  const fApexHeat = cueFrame(episode, 'apex_heat_wear', 33.5, fps);
  const fThermalLoss = cueFrame(episode, 'thermal_loss', 36.5, fps);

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

  // Single master phase theta (Eccentric Shaft Angle in degrees).
  // Rotor Angle is ALWAYS exact analytical theta / 3 (due to 24:36 = 2:3 phasing gear lock).
  const baseShaftDeg = integrateShaftDeg(sampleFrame, fps, [
    {frame: 0, degPerSec: 175},
    {frame: sEpitrochoid.startFrame, degPerSec: 185},
    {frame: sGearing.startFrame, degPerSec: 165},
    {frame: sStrokes.startFrame, degPerSec: 215},
    {frame: sTrade.startFrame, degPerSec: 245},
  ]);

  const shaftDeg = loopTail.isInTail
    ? lerp(baseShaftDeg, nearestCongruentAngle(baseShaftDeg, 0, 360), loopTail.ease)
    : baseShaftDeg;

  const shaftRad = (shaftDeg * Math.PI) / 180;
  const rotorDeg = shaftDeg / 3;
  const rotorRad = shaftRad / 3;

  // Orbiting Rotor Center O_R = O_H + e * [cos(theta), sin(theta)]
  const rx = CX + E_ECC * Math.cos(shaftRad);
  const ry = CY + E_ECC * Math.sin(shaftRad);

  // Precompute fixed Epitrochoid Housing inner wall & outer water-cooled block outline
  const {innerHousingPath, outerBlockPath} = useMemo(() => {
    const steps = 240;
    const innerPts: Pt[] = [];
    const outerPts: Pt[] = [];
    const WALL = 62;

    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const p = epitrochoidPoint(CX, CY, E_ECC, R_GEN, a);
      innerPts.push(p);

      // Analytical outward normal of epitrochoid x'=-3e sin3a - R sin a, y'=3e cos3a + R cos a
      const dx = -3 * E_ECC * Math.sin(3 * a) - R_GEN * Math.sin(a);
      const dy = 3 * E_ECC * Math.cos(3 * a) + R_GEN * Math.cos(a);
      const len = Math.max(1e-4, Math.hypot(dx, dy));
      const nx = dy / len;
      const ny = -dx / len;
      outerPts.push({x: p.x + nx * WALL, y: p.y + ny * WALL});
    }

    return {
      innerHousingPath: ptsToPath(innerPts, true),
      outerBlockPath: ptsToPath(outerPts, true),
    };
  }, []);

  // Construct exact 3-flank rotor polygon with central cutaway bore (evenodd)
  const rotorOutlinePath = useMemo(() => {
    const faceSteps = 22;
    const pts: Pt[] = [];
    for (let f = 0; f < 3; f++) {
      for (let s = 0; s < faceSteps; s++) {
        const u = s / faceSteps;
        pts.push(rotorFlankPoint(rx, ry, R_GEN, rotorRad, f, u, FLANK_BULGE));
      }
    }
    const outer = ptsToPath(pts, true);
    const holeR = 148;
    const hole = `M ${rx + holeR} ${ry} A ${holeR} ${holeR} 0 1 0 ${rx - holeR} ${ry} A ${holeR} ${holeR} 0 1 0 ${rx + holeR} ${ry} Z`;
    return `${outer} ${hole}`;
  }, [rx, ry, rotorRad]);

  // Construct the 3 enclosed gas chambers between Rotor Flanks and Epitrochoid Chamber Wall
  const chambers = useMemo(() => {
    const list: Array<{
      faceIdx: number;
      polyPath: string;
      alphaMidDeg: number;
      strokeName: string;
      fill: string;
      strokeColor: string;
      isCombustionFlash: boolean;
      labelPt: Pt;
    }> = [];

    for (let f = 0; f < 3; f++) {
      const a0 = rotorRad + (f * 2 * Math.PI) / 3;
      const a1 = rotorRad + ((f + 1) * 2 * Math.PI) / 3;
      const midAngle = (a0 + a1) / 2;
      const midDegNorm = (((midAngle * 180) / Math.PI) % 360 + 360) % 360;

      const pts: Pt[] = [];
      const arcSteps = 20;
      for (let i = 0; i <= arcSteps; i++) {
        const a = a0 + (i / arcSteps) * (a1 - a0);
        pts.push(epitrochoidPoint(CX, CY, E_ECC, R_GEN, a));
      }
      const flankSteps = 16;
      for (let i = flankSteps - 1; i >= 1; i--) {
        const u = i / flankSteps;
        pts.push(rotorFlankPoint(rx, ry, R_GEN, rotorRad, f, u, FLANK_BULGE));
      }

      // Thermodynamic 4-stroke mapping around clockwise circle:
      // 270..360 (12->3 o'clock): INTAKE (EMME)
      // 0..90    (3->6 o'clock): COMPRESSION (SIKIŞTIRMA) + flash at 80..104 deg
      // 90..190  (6->9:20):     POWER (İŞ)
      // 190..270 (9:20->12):     EXHAUST (EGZOZ)
      let strokeName = 'EMME';
      let fill = 'rgba(0, 229, 255, 0.22)';
      let strokeColor = '#00E5FF';
      let isCombustionFlash = false;

      if (midDegNorm >= 270 || midDegNorm < 5) {
        strokeName = 'EMME';
        fill = 'rgba(0, 229, 255, 0.22)';
        strokeColor = '#00E5FF';
      } else if (midDegNorm >= 5 && midDegNorm < 88) {
        const sq = interpolate(midDegNorm, [5, 88], [0.22, 0.48], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        strokeName = 'SIKIŞTIRMA';
        fill = `rgba(247, 201, 72, ${sq.toFixed(2)})`;
        strokeColor = '#F7C948';
        if (midDegNorm >= 76) {
          isCombustionFlash = true;
        }
      } else if (midDegNorm >= 88 && midDegNorm < 185) {
        isCombustionFlash = midDegNorm <= 108;
        const pwrAlpha = interpolate(midDegNorm, [88, 185], [0.58, 0.28], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        strokeName = midDegNorm <= 112 ? 'ATEŞLEME!' : 'İŞ (GÜÇ)';
        fill = `rgba(255, 62, 77, ${pwrAlpha.toFixed(2)})`;
        strokeColor = '#FF3E4D';
      } else {
        strokeName = 'EGZOZ';
        fill = 'rgba(255, 107, 53, 0.24)';
        strokeColor = '#FF6B35';
      }

      const wallMid = epitrochoidPoint(CX, CY, E_ECC, R_GEN, midAngle);
      const flankMid = rotorFlankPoint(rx, ry, R_GEN, rotorRad, f, 0.5, FLANK_BULGE);
      const labelPt = {
        x: wallMid.x * 0.62 + flankMid.x * 0.38,
        y: wallMid.y * 0.62 + flankMid.y * 0.38,
      };

      list.push({
        faceIdx: f,
        polyPath: ptsToPath(pts, true),
        alphaMidDeg: midDegNorm,
        strokeName,
        fill,
        strokeColor,
        isCombustionFlash,
        labelPt,
      });
    }
    return list;
  }, [rx, ry, rotorRad]);

  // Exact 3 Apex Seal coordinates on the Epitrochoid wall (0-px gap)
  const apexPts = useMemo(() => {
    return [0, 1, 2].map((k) => {
      const a = rotorRad + (k * 2 * Math.PI) / 3;
      return {
        pt: epitrochoidPoint(CX, CY, E_ECC, R_GEN, a),
        angle: a,
      };
    });
  }, [rotorRad]);

  // Epitrochoid trace arc in Act 2 behind Apex 0
  const epitrochoidTracePath = useMemo(() => {
    if (sampleFrame < sEpitrochoid.startFrame || sampleFrame >= sGearing.startFrame) {
      return '';
    }
    const pts: Pt[] = [];
    const span = Math.PI * 1.15;
    for (let i = 0; i <= 50; i++) {
      const a = rotorRad - (i / 50) * span;
      pts.push(epitrochoidPoint(CX, CY, E_ECC, R_GEN, a));
    }
    return ptsToPath(pts, false);
  }, [rotorRad, sampleFrame, sEpitrochoid.startFrame, sGearing.startFrame]);

  // Subtle dynamic camera zoom/pan every 3-4 seconds (returns to 1.0, 0, 0 in 42-frame tail)
  const computeCamera = (f: number) => {
    let scale = 1.0;
    let panX = 0;
    let panY = 0;
    if (f < sEpitrochoid.startFrame) {
      scale = interpolate(f, [0, sEpitrochoid.startFrame], [1.0, 1.06], {extrapolateRight: 'clamp'});
    } else if (f < sGearing.startFrame) {
      scale = interpolate(f, [sEpitrochoid.startFrame, sGearing.startFrame - 12], [1.04, 1.11], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
    } else if (f < sStrokes.startFrame) {
      // Zoom smoothly into center 24:36 phasing gear & 3:1 eccentric crank while keeping full outer block in frame
      scale = interpolate(f, [fGearLock, fApexContact + 15], [1.08, 1.22], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
    } else if (f < sTrade.startFrame) {
      const z = interpolate(f, [fCompression, fCombustion + 20], [1.02, 1.13], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
      scale = z;
      panY = interpolate(f, [fCompression, fCombustion + 20], [0, -64], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
    } else {
      scale = interpolate(f, [fApexHeat, fThermalLoss + 20], [1.04, 1.14], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      });
      panY = -18;
    }
    return {scale, panX, panY};
  };

  const baseCam = computeCamera(sampleFrame);
  const camScale = loopTail.isInTail ? lerp(baseCam.scale, 1.0, loopTail.ease) : baseCam.scale;
  const camPanX = loopTail.isInTail ? lerp(baseCam.panX, 0, loopTail.ease) : baseCam.panX;
  const camPanY = loopTail.isInTail ? lerp(baseCam.panY, 0, loopTail.ease) : baseCam.panY;

  // V2/V3 Mobile Typography: 1 short Title (>= 48px) + max 2 Data Badges (>= 36px)
  const getHud = (f: number) => {
    let title = 'TEK GÖVDEDE 4 ZAMAN?';
    let badge1 = '1 ROTOR • 0 PİSTON';
    let badge1Col = '#00E5FF';
    let badge2 = '3 ODA EŞ ZAMANLI';
    let badge2Col = '#F7C948';

    if (f >= sEpitrochoid.startFrame && f < sGearing.startFrame) {
      title = 'EPİTROKOİD GEOMETRİ';
      badge1 = 'r = e·cos3α + R·cosα';
      badge1Col = '#00E5FF';
      badge2 = '0 px TEMAS';
      badge2Col = '#3FB950';
    } else if (f >= sGearing.startFrame && f < sStrokes.startFrame) {
      title = '2:3 DİŞLİ & 3:1 MİL';
      badge1 = 'DİŞLİ: 24 / 36';
      badge1Col = '#F7C948';
      badge2 = 'MİL: 3:1 ROTOR';
      badge2Col = '#00E5FF';
    } else if (f >= sStrokes.startFrame && f < sTrade.startFrame) {
      title = 'AYNI ANDA 4 ZAMAN!';
      badge1 = 'SIKIŞTIRMA: 9.5:1';
      badge1Col = '#F7C948';
      badge2 = '1 TUR = 1 GÜÇ';
      badge2Col = '#FF3E4D';
    } else if (f >= sTrade.startFrame) {
      title = 'MÜHENDİSLİK BEDELİ';
      badge1 = '3× APEKS AŞINMA';
      badge1Col = '#FF6B35';
      badge2 = 'YÜKSEK ΔT + YAĞ';
      badge2Col = '#FF3E4D';
    }
    return {title, badge1, badge1Col, badge2, badge2Col};
  };

  const hudSwitchToHook = loopTail.isInTail && loopTail.ease >= 0.55;
  const activeHud = getHud(hudSwitchToHook ? 0 : sampleFrame);
  const hudFadeOpacity = loopTail.isInTail
    ? loopTail.ease < 0.55
      ? interpolate(loopTail.ease, [0.3, 0.55], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
      : interpolate(loopTail.ease, [0.55, 0.85], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
    : 1;

  // Highlight states
  const highlightGear =
    !hudSwitchToHook && sampleFrame >= sGearing.startFrame && sampleFrame < sStrokes.startFrame;
  const highlightApexHeat =
    !hudSwitchToHook && sampleFrame >= sTrade.startFrame && sampleFrame >= fApexHeat;
  const apexHeatGlow = highlightApexHeat
    ? loopTail.isInTail
      ? interpolate(loopTail.t, [0, 0.45], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
      : 1
    : 0;

  const anySparkFiring = chambers.some((c) => c.isCombustionFlash);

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
        {/* Main Kinematically Coupled Wankel Rotary Assembly */}
        <g
          transform={`translate(${CX}, ${CY}) scale(${camScale.toFixed(4)}) translate(${(-CX + camPanX).toFixed(2)}, ${(-CY + camPanY).toFixed(2)})`}
        >
          {/* Outer Stator Water-Cooled Rotor Housing Block */}
          <path
            d={outerBlockPath}
            fill="rgba(22, 27, 34, 0.94)"
            stroke={apexHeatGlow > 0.3 ? '#FF6B35' : '#484F58'}
            strokeWidth={3.5}
          />

          {/* Housing Cooling Passages (subtle CAD realism around perimeter) */}
          {[0, 30, 60, 120, 150, 180, 210, 300, 330].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            const p = epitrochoidPoint(CX, CY, E_ECC, R_GEN + 32, rad);
            return (
              <circle
                key={deg}
                cx={p.x}
                cy={p.y}
                r={10}
                fill="#0D1117"
                stroke={apexHeatGlow > 0.3 ? 'rgba(255, 107, 53, 0.55)' : 'rgba(88, 166, 255, 0.28)'}
                strokeWidth={2}
              />
            );
          })}

          {/* Inner Epitrochoid Chamber Backing */}
          <path d={innerHousingPath} fill="#0D1117" stroke="#58A6FF" strokeWidth={3} />

          {/* Dynamic Enclosed Gas Chambers (Simultaneous Intake / Compression / Power / Exhaust) */}
          {chambers.map((ch) => {
            const hidePinchLabel = ch.alphaMidDeg >= 72 && ch.alphaMidDeg <= 108;
            return (
              <g key={ch.faceIdx}>
                <path d={ch.polyPath} fill={ch.fill} stroke={ch.strokeColor} strokeWidth={1.6} />
                {!hidePinchLabel && (
                  <text
                    x={ch.labelPt.x}
                    y={ch.labelPt.y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill={ch.strokeColor}
                    fontFamily="ui-monospace, Menlo, monospace"
                    fontSize="22"
                    fontWeight="900"
                  >
                    {ch.strokeName}
                  </text>
                )}
              </g>
            );
          })}

          {/* Peripheral Intake Port (Upper-Right Shoulder ~308..332 deg) */}
          {(() => {
            const pPort = epitrochoidPoint(CX, CY, E_ECC, R_GEN + 34, (320 * Math.PI) / 180);
            return (
              <g transform={`translate(${pPort.x + 26}, ${pPort.y - 24}) rotate(35)`}>
                <rect x={-32} y={-22} width={96} height={44} rx={8} fill="#0D1117" stroke="#00E5FF" strokeWidth={3} />
                <text
                  x={18}
                  y={7}
                  textAnchor="middle"
                  fill="#00E5FF"
                  fontFamily="ui-monospace, Menlo, monospace"
                  fontSize="20"
                  fontWeight="900"
                >
                  EMME
                </text>
              </g>
            );
          })()}

          {/* Peripheral Exhaust Port (Upper-Left Shoulder ~218..242 deg) */}
          {(() => {
            const pPort = epitrochoidPoint(CX, CY, E_ECC, R_GEN + 34, (226 * Math.PI) / 180);
            return (
              <g transform={`translate(${pPort.x - 28}, ${pPort.y - 22}) rotate(-35)`}>
                <rect
                  x={-68}
                  y={-22}
                  width={102}
                  height={44}
                  rx={8}
                  fill="#0D1117"
                  stroke={sampleFrame >= fExhaust ? '#FF8A5B' : '#FF6B35'}
                  strokeWidth={3}
                />
                <text
                  x={-17}
                  y={7}
                  textAnchor="middle"
                  fill="#FF8A5B"
                  fontFamily="ui-monospace, Menlo, monospace"
                  fontSize="20"
                  fontWeight="900"
                >
                  EGZOZ
                </text>
              </g>
            );
          })()}

          {/* Twin Spark Plugs at Bottom TDC Pinch Waist (6 o'clock, Leading & Trailing) */}
          {[-24, 24].map((dx, idx) => (
            <g key={idx} transform={`translate(${CX + dx}, ${CY + (R_GEN - E_ECC) + 34})`}>
              <rect
                x={-11}
                y={-26}
                width={22}
                height={62}
                rx={4}
                fill="#21262D"
                stroke={anySparkFiring ? '#F7C948' : '#8B949E'}
                strokeWidth={2.5}
              />
              <line x1={0} y1={-34} x2={0} y2={-24} stroke="#F7C948" strokeWidth={4} strokeLinecap="round" />
              {anySparkFiring && (
                <g>
                  <circle cx={0} cy={-38} r={22} fill="rgba(247, 201, 72, 0.38)" />
                  <polygon
                    points="-16,-36 -5,-44 0,-58 5,-44 16,-36 5,-32 0,-22 -5,-32"
                    fill="#FFFFFF"
                    stroke="#F7C948"
                    strokeWidth={2}
                  />
                </g>
              )}
            </g>
          ))}

          {/* Epitrochoid Trace Highlight in Act 2 */}
          {epitrochoidTracePath && (
            <path
              d={epitrochoidTracePath}
              fill="none"
              stroke="#00E5FF"
              strokeWidth={7}
              strokeLinecap="round"
              opacity={0.85}
            />
          )}

          {/* Rotating 36-Tooth Rotor Internal Ring Gear (centered at O_R, rotating at theta/3) */}
          <InternalRingGear
            cx={rx}
            cy={ry}
            teeth={36}
            modulePx={7.333}
            angleDeg={rotorDeg}
            rimThicknessPx={22}
            fill="#1B222C"
            stroke={highlightGear ? '#00E5FF' : '#58A6FF'}
            accentColor="#00E5FF"
            showSplines={false}
          />

          {/* Triangular Reuleaux-style Rotor Body (orbiting around O_H at O_R with central cutaway) */}
          <path
            d={rotorOutlinePath}
            fill="rgba(33, 38, 45, 0.9)"
            fillRule="evenodd"
            stroke="#E6EDF3"
            strokeWidth={4}
            strokeLinejoin="round"
          />

          {/* Rotor Symmetric Oil Seal Ring */}
          <circle
            cx={rx}
            cy={ry}
            r={164}
            fill="none"
            stroke="rgba(247, 201, 72, 0.45)"
            strokeWidth={2.5}
            strokeDasharray="10 6"
          />

          {/* Stationary 24-Tooth Housing Phasing Sun Gear at O_H (exact 2:3 mesh with Rotor 36T Ring) */}
          <SpurGear
            cx={CX}
            cy={CY}
            teeth={24}
            modulePx={7.333}
            angleDeg={7.5}
            fill="#161B22"
            stroke={highlightGear ? '#F7C948' : '#F0B429'}
            accentColor="#F7C948"
            boreRadius={24}
          />

          {/* Rotating Eccentric Shaft & Crank Journal Arm O_H -> O_R (Spins at 3× Rotor Speed!) */}
          <g>
            <line
              x1={CX}
              y1={CY}
              x2={rx}
              y2={ry}
              stroke="#00E5FF"
              strokeWidth={14}
              strokeLinecap="round"
              opacity={0.85}
            />
            <circle cx={rx} cy={ry} r={20} fill="#0D1117" stroke="#00E5FF" strokeWidth={4} />
            {/* Shaft Strobe Rotation Dot at 3:1 speed */}
            <circle
              cx={CX + 32 * Math.cos(shaftRad)}
              cy={CY + 32 * Math.sin(shaftRad)}
              r={8}
              fill="#FF3E4D"
            />
            <circle cx={CX} cy={CY} r={12} fill="#00E5FF" />
          </g>

          {/* 3 Spring-Loaded Apex Seals touching exact Epitrochoid wall (0-px gap!) */}
          {apexPts.map(({pt, angle}, idx) => (
            <g
              key={idx}
              transform={`translate(${pt.x}, ${pt.y}) rotate(${(angle * 180) / Math.PI})`}
            >
              {apexHeatGlow > 0.05 && (
                <circle
                  cx={0}
                  cy={0}
                  r={22 + 6 * Math.sin(frame * 0.4 + idx)}
                  fill={`rgba(255, 62, 77, ${(0.35 * apexHeatGlow).toFixed(2)})`}
                  stroke="#FF6B35"
                  strokeWidth={3}
                />
              )}
              <rect
                x={-11}
                y={-6}
                width={14}
                height={12}
                rx={3}
                fill={apexHeatGlow > 0.3 ? '#FF3E4D' : '#F7C948'}
                stroke="#0D1117"
                strokeWidth={2}
              />
            </g>
          ))}

          {/* Bottom Housing Engineering Equation Callout (pure physics, no fabricated %) */}
          <g transform={`translate(${CX}, ${CY + 390})`}>
            <rect
              x={-370}
              y={-38}
              width={740}
              height={76}
              rx={14}
              fill="rgba(13, 17, 23, 0.92)"
              stroke={apexHeatGlow > 0.3 ? '#FF6B35' : '#30363D'}
              strokeWidth={2.5}
            />
            <text
              x={0}
              y={12}
              textAnchor="middle"
              fill={apexHeatGlow > 0.3 ? '#FF8A5B' : '#F7C948'}
              fontFamily="ui-monospace, Menlo, monospace"
              fontSize="36"
              fontWeight="900"
            >
              {apexHeatGlow > 0.3
                ? '3× HIZ FARKI → APEKS AŞINMASI'
                : 'ω_mil = 3 · ω_rotor  (24 : 36)'}
            </text>
          </g>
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
              {activeHud.title}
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
              fontSize="36"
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
              fontSize="36"
              fontWeight="900"
            >
              {activeHud.badge2}
            </text>
          </g>
        </g>
      </svg>
    </div>
  );
};
