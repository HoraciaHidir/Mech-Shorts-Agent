import React from 'react';
import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {
  ElementalWormWheel,
  HelicalWormScrew,
  SpurGear,
  TireUnit,
} from '../components/MechanicalPrimitives';
import {ForceVector} from '../components/ForceVector';
import {getLoopTailState, lerp, nearestCongruentAngle} from '../utils/loopTail';

interface TorsenSceneProps {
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
 * Integrates angular speed smoothly over frame ranges so gears/wheels accelerate without jumps.
 */
function integrateRpm(
  frame: number,
  fps: number,
  keyframes: Array<{frame: number; degPerSec: number}>,
): number {
  let angle = 0;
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
    angle += speed / fps;
  }
  return angle;
}

export const TorsenScene: React.FC<TorsenSceneProps> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const rawFrame = overrideFrame ?? currentFrame;
  const videoConfig = useVideoConfig();
  const fps = episode.video?.fps ?? videoConfig.fps;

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
      : getLoopTailState(episode, rawFrame, fps);

  const frame = loopTail.isInTail ? loopTail.loopStartFrame : rawFrame;

  // Resolve exact TTS-aligned scene and cue frames
  const sHook = sceneRange(episode, 'hook', 0, 3.3, fps);
  const sOpen = sceneRange(episode, 'open_diff_paradox', 3.3, 12.95, fps);
  const sWorm = sceneRange(episode, 'worm_gear_physics', 12.95, 21.79, fps);
  const sTbr = sceneRange(episode, 'tbr_torque_transfer', 21.79, 34.99, fps);
  const sTrade = sceneRange(episode, 'tradeoff_limits', 34.99, 46.92, fps);

  const fIceIntro = cueFrame(episode, 'ice_patch_intro', 0.73, fps);
  const fSplit50 = cueFrame(episode, 'split_50_50', 5.13, fps);
  const fIce100 = cueFrame(episode, 'ice_limit_100', 7.37, fps);
  const fStuck200 = cueFrame(episode, 'total_stuck_200', 10.71, fps);
  const fWormGears = cueFrame(episode, 'show_worm_gears', 14.44, fps);
  const fWormLock = cueFrame(episode, 'worm_self_lock', 18.54, fps);
  const fCorner = cueFrame(episode, 'cornering_free', 21.91, fps);
  const fAxialLock = cueFrame(episode, 'axial_thrust_lock', 25.82, fps);
  const fTbr41 = cueFrame(episode, 'tbr_4_to_1', 27.35, fps);
  const fGrip400 = cueFrame(episode, 'grip_400_nm', 31.37, fps);
  const fPct80 = cueFrame(episode, 'percent_80_split', 32.86, fps);
  const fAirborne = cueFrame(episode, 'wheel_airborne', 38.02, fps);
  const fZeroTimes4 = cueFrame(episode, 'zero_times_four', 39.89, fps);
  const fCostWeight = cueFrame(episode, 'cost_weight', 42.82, fps);
  const fThermal = cueFrame(episode, 'thermal_stress', 43.73, fps);

  const pulse = loopTail.isInTail
    ? lerp(0.72 + 0.28 * Math.sin((frame / fps) * 7.5), 0.72, loopTail.ease)
    : 0.72 + 0.28 * Math.sin((frame / fps) * 7.5);

  // Determine active act
  const inOpenAct = frame < sWorm.startFrame;
  const inWormAct = frame >= sWorm.startFrame && frame < sTbr.startFrame;
  const inTbrAct = frame >= sTbr.startFrame && frame < sTrade.startFrame;
  const inTradeAct = frame >= sTrade.startFrame;

  // Compute smooth continuous wheel & gear angles
  const baseLeftWheelDeg = integrateRpm(frame, fps, [
    {frame: 0, degPerSec: 120},
    {frame: fIceIntro, degPerSec: 120},
    {frame: fIceIntro + 24, degPerSec: 540}, // rapid ice spin in Open Diff
    {frame: sWorm.startFrame, degPerSec: 540},
    {frame: fCorner, degPerSec: 200}, // cornering outer wheel
    {frame: fAxialLock, degPerSec: 360}, // brief slip triggers Torsen lock
    {frame: fTbr41 + 20, degPerSec: 195}, // controlled drive
    {frame: sTrade.startFrame, degPerSec: 195},
    {frame: fAirborne, degPerSec: 600}, // airborne wheel spins free!
  ]);

  const baseRightWheelDeg = integrateRpm(frame, fps, [
    {frame: 0, degPerSec: 120},
    {frame: fIceIntro, degPerSec: 120},
    {frame: fIceIntro + 24, degPerSec: 0}, // stalled on asphalt in Open Diff!
    {frame: sWorm.startFrame, degPerSec: 0},
    {frame: fCorner, degPerSec: 145}, // cornering inner wheel
    {frame: fAxialLock, degPerSec: 90},
    {frame: fTbr41 + 25, degPerSec: 185}, // Torsen drives gripping wheel!
    {frame: sTrade.startFrame, degPerSec: 185},
    {frame: fAirborne + 10, degPerSec: 0}, // zero torque -> stops
  ]);

  const leftWheelDeg = loopTail.isInTail
    ? lerp(baseLeftWheelDeg, nearestCongruentAngle(baseLeftWheelDeg, 0, 360), loopTail.ease)
    : baseLeftWheelDeg;
  const rightWheelDeg = loopTail.isInTail
    ? lerp(baseRightWheelDeg, nearestCongruentAngle(baseRightWheelDeg, 0, 360), loopTail.ease)
    : baseRightWheelDeg;

  const openTailProgress = loopTail.isInTail
    ? interpolate(loopTail.t, [0.45, 1.0], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
    : 0;
  const openEvalFrame = loopTail.isInTail ? 0 : frame;
  const openLeftWheelDeg = loopTail.isInTail ? lerp(-36, 0, Math.sin((openTailProgress * Math.PI) / 2)) : leftWheelDeg;
  const openRightWheelDeg = loopTail.isInTail ? lerp(-36, 0, Math.sin((openTailProgress * Math.PI) / 2)) : rightWheelDeg;

  const camScale = loopTail.isInTail
    ? lerp(1.03, 1.0, loopTail.ease)
    : inOpenAct
      ? 1.0
      : 1.03;

  // Helper opacity for act transitions (plus smooth loop-tail crossfade back to Open Act frame 0)
  const openOpacity = loopTail.isInTail
    ? openTailProgress
    : inOpenAct
      ? interpolate(frame, [sWorm.startFrame - 12, sWorm.startFrame], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
      : 0;
  const wormOpacity = inWormAct
    ? interpolate(frame, [sWorm.startFrame, sWorm.startFrame + 12, sTbr.startFrame - 10, sTbr.startFrame], [0, 1, 1, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0;
  const tbrOpacity = inTbrAct
    ? interpolate(frame, [sTbr.startFrame, sTbr.startFrame + 12, sTrade.startFrame - 10, sTrade.startFrame], [0, 1, 1, 0], {
        extrapolateLeft: 'clamp',
        extrapolateRight: 'clamp',
      })
    : 0;
  const tradeOpacity = loopTail.isInTail
    ? interpolate(loopTail.t, [0, 0.55], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
    : inTradeAct
      ? interpolate(frame, [sTrade.startFrame, sTrade.startFrame + 14], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
      : 0;

  return (
    <div
      style={{
        position: 'absolute',
        top: 232,
        left: 44,
        width: 992,
        height: 1148,
        overflow: 'hidden',
      }}
    >
      <svg width={992} height={1148} viewBox="0 0 992 1148">
        <g transform={`translate(496, 574) scale(${camScale.toFixed(4)}) translate(-496, -574)`}>
        {/* ================================================================ */}
        {/* ACT 1 & 2: OPEN DIFFERENTIAL PARADOX                             */}
        {/* ================================================================ */}
        {openOpacity > 0.01 && (
          <g opacity={openOpacity}>
            {/* Sub-header banner */}
            <g transform="translate(496, 46)">
              <rect x={-350} y={-28} width={700} height={56} rx={10} fill="rgba(22, 27, 34, 0.9)" stroke="#30363D" strokeWidth={2} />
              <text
                x={0}
                y={7}
                textAnchor="middle"
                fill={openEvalFrame >= fIceIntro ? '#FF8A5B' : '#00E5FF'}
                fontFamily="ui-monospace, Menlo, monospace"
                fontSize="24"
                fontWeight="800"
              >
                {openEvalFrame < fIceIntro
                  ? 'AÇIK DİFERANSİYEL // NORMAL SÜRÜŞ'
                  : 'AÇIK DİFERANSİYEL // TEK TEKER BUZDA PATİNAJDA'}
              </text>
            </g>

            {/* Vertical Input Driveshaft & Pinion */}
            <rect x={476} y={96} width={40} height={140} rx={4} fill="#21262D" stroke="#8B949E" strokeWidth={2} />
            <ForceVector x1={496} y1={108} x2={496} y2={220} color="#00E5FF" strokeWidth={6} label="GİRİŞ TORKU" labelDx={115} labelDy={0} pulse={pulse} />

            {/* Outer Differential Carrier Housing */}
            <rect
              x={316}
              y={230}
              width={360}
              height={314}
              rx={28}
              fill="rgba(22, 27, 34, 0.92)"
              stroke="#58A6FF"
              strokeWidth={3}
            />
            <text
              x={496}
              y={258}
              textAnchor="middle"
              fill="#8B949E"
              fontFamily="ui-monospace, Menlo, monospace"
              fontSize="16"
              fontWeight="700"
            >
              AÇIK KAFES (İSTAVROZ DİŞLİ GRUBU)
            </text>

            {/* Left & Right Half-Shafts */}
            <rect x={190} y={376} width={220} height={36} fill="#30363D" stroke="#C9D1D9" strokeWidth={2} />
            <rect x={582} y={376} width={220} height={36} fill="#30363D" stroke="#C9D1D9" strokeWidth={2} />
            {/* Drop shafts down to tires */}
            <rect x={174} y={376} width={32} height={470} rx={4} fill="#21262D" stroke="#8B949E" strokeWidth={2} />
            <rect x={786} y={376} width={32} height={470} rx={4} fill="#21262D" stroke="#8B949E" strokeWidth={2} />

            {/* Cross-pin spider shaft */}
            <line x1={496} y1={288} x2={496} y2={500} stroke="#8B949E" strokeWidth={8} strokeLinecap="round" />

            {/* Rotating Side Gears & Spider Pinion Gears (meshed pitch contact) */}
            <SpurGear
              cx={414}
              cy={394}
              teeth={14}
              modulePx={6.8}
              angleDeg={openLeftWheelDeg * 0.7}
              accentColor="#FF6B35"
              boreRadius={14}
            />
            <SpurGear
              cx={578}
              cy={394}
              teeth={14}
              modulePx={6.8}
              angleDeg={openRightWheelDeg * 0.7}
              accentColor="#3FB950"
              boreRadius={14}
            />
            {/* Top & Bottom Spider Gears spinning proportional to (wL - wR) */}
            <SpurGear
              cx={496}
              cy={312}
              teeth={12}
              modulePx={6.2}
              angleDeg={(openLeftWheelDeg - openRightWheelDeg) * 0.95}
              accentColor="#F0B429"
              boreRadius={11}
            />
            <SpurGear
              cx={496}
              cy={476}
              teeth={12}
              modulePx={6.2}
              angleDeg={-(openLeftWheelDeg - openRightWheelDeg) * 0.95}
              accentColor="#F0B429"
              boreRadius={11}
            />

            {/* Force Vectors cleanly outside differential cage walls */}
            <ForceVector
              x1={300}
              y1={352}
              x2={206}
              y2={352}
              color="#FF6B35"
              strokeWidth={5}
              label={openEvalFrame >= fIce100 ? 'MAX 100 Nm' : '%50 TORK'}
              labelDx={-12}
              labelDy={-16}
              pulse={pulse}
            />
            <ForceVector
              x1={692}
              y1={352}
              x2={786}
              y2={352}
              color={openEvalFrame >= fIce100 ? '#FF3E4D' : '#3FB950'}
              strokeWidth={5}
              label={openEvalFrame >= fIce100 ? 'SINIR: 100 Nm' : '%50 TORK'}
              labelDx={16}
              labelDy={-16}
              pulse={pulse}
            />

            {/* 50-50 Split Equation Overlay */}
            {openEvalFrame >= fSplit50 && (
              <g transform="translate(496, 610)">
                <rect
                  x={-370}
                  y={-42}
                  width={740}
                  height={84}
                  rx={14}
                  fill="rgba(22, 27, 34, 0.95)"
                  stroke={openEvalFrame >= fStuck200 ? '#FF3E4D' : '#F0B429'}
                  strokeWidth={2.5}
                />
                <text
                  x={0}
                  y={-6}
                  textAnchor="middle"
                  fill="#F7C948"
                  fontFamily="ui-monospace, Menlo, monospace"
                  fontSize="24"
                  fontWeight="800"
                >
                  AÇIK DİF KURALI: T_sol = T_sağ (%50 - %50)
                </text>
                <text
                  x={0}
                  y={26}
                  textAnchor="middle"
                  fill={openEvalFrame >= fStuck200 ? '#FF6B6B' : '#E6EDF3'}
                  fontFamily="ui-monospace, Menlo, monospace"
                  fontSize="22"
                  fontWeight="700"
                >
                  {openEvalFrame >= fStuck200
                    ? 'TOPLAM İTİŞ: 100 + 100 = 200 Nm (ARAÇ TIKANDI!)'
                    : 'Buzdaki teker 100 Nm tutarsa, asfalt da 100 Nm alır'}
                </text>
              </g>
            )}

            {/* Left & Right Tires */}
            <TireUnit
              cx={190}
              cy={905}
              angleDeg={openLeftWheelDeg}
              surface="ice"
              sideLabel="SOL TEKER"
              torqueNm={openEvalFrame >= fIceIntro ? 100 : 200}
              sharePct={50}
              rpmLabel={openEvalFrame >= fIceIntro ? '480 RPM!' : '120 RPM'}
              accentColor={openEvalFrame >= fIceIntro ? '#FF6B35' : '#00E5FF'}
              slipping={openEvalFrame >= fIceIntro}
              frame={openEvalFrame}
            />
            <TireUnit
              cx={802}
              cy={905}
              angleDeg={openRightWheelDeg}
              surface="asphalt"
              sideLabel="SAĞ TEKER"
              torqueNm={openEvalFrame >= fIceIntro ? 100 : 200}
              sharePct={50}
              rpmLabel={openEvalFrame >= fIceIntro ? '0 RPM' : '120 RPM'}
              accentColor={openEvalFrame >= fIceIntro ? '#FF3E4D' : '#3FB950'}
              slipping={false}
              frame={openEvalFrame}
            />
          </g>
        )}

        {/* ================================================================ */}
        {/* ACT 3: WORM GEAR SELF-LOCKING PHYSICS                            */}
        {/* ================================================================ */}
        {wormOpacity > 0.01 && (
          <g opacity={wormOpacity}>
            <g transform="translate(496, 46)">
              <rect x={-415} y={-28} width={830} height={56} rx={10} fill="rgba(22, 27, 34, 0.92)" stroke="#00E5FF" strokeWidth={2} />
              <text
                x={0}
                y={7}
                textAnchor="middle"
                fill="#00E5FF"
                fontFamily="ui-monospace, Menlo, monospace"
                fontSize="22"
                fontWeight="800"
              >
                TORSEN SIRRI: SONSUZ VİDA - KARŞILIK DİŞLİ ASİMETRİSİ
              </text>
            </g>

            {/* Case 1: Worm drives Worm Wheel (FREE) */}
            <g transform="translate(496, 290)">
              <rect
                x={-430}
                y={-185}
                width={860}
                height={370}
                rx={20}
                fill="rgba(22, 27, 34, 0.85)"
                stroke="#3FB950"
                strokeWidth={2.5}
              />
              <text
                x={-395}
                y={-142}
                fill="#56D364"
                fontFamily="ui-monospace, Menlo, monospace"
                fontSize="23"
                fontWeight="800"
              >
                1) VİDA → KARŞILIK DİŞLİSİNİ ÇEVİRİR (SERBEST ✓)
              </text>

              {/* Worm Screw meshed closely with Driven Spur/Worm Wheel */}
              <HelicalWormScrew
                cx={-110}
                cy={15}
                length={270}
                radius={42}
                turns={5}
                angleRad={(frame / fps) * Math.PI * 3.2}
                accentColor="#00E5FF"
              />
              <SpurGear
                cx={112}
                cy={15}
                teeth={18}
                modulePx={8.6}
                angleDeg={(frame / fps) * 65}
                accentColor="#3FB950"
                boreRadius={20}
              />

              <ForceVector
                x1={-245}
                y1={-60}
                x2={-35}
                y2={-60}
                color="#00E5FF"
                strokeWidth={5}
                label="VİDA İTKİSİ"
                labelDy={-14}
                pulse={pulse}
              />
              <ForceVector
                x1={115}
                y1={-108}
                x2={215}
                y2={-62}
                color="#3FB950"
                strokeWidth={5}
                label="DÖNME ✓"
                labelDx={34}
                labelDy={-14}
                pulse={pulse}
              />

              <text
                x={0}
                y={150}
                textAnchor="middle"
                fill="#C9D1D9"
                fontFamily="Inter, system-ui, sans-serif"
                fontSize="22"
                fontWeight="600"
              >
                Aks ucundaki sonsuz vida karşılık dişlisini rahatça tahrik eder
              </text>
            </g>

            {/* Case 2: Worm Wheel tries to back-drive Worm (LOCKED BY FRICTION ANGLE) */}
            {(() => {
              const lockActive = frame >= fWormLock;
              const lockSpring = spring({
                frame: Math.max(0, frame - fWormLock),
                fps,
                config: {damping: 14, stiffness: 120},
              });
              const jitter = lockActive ? Math.sin(frame * 1.8) * 1.4 : 0;

              return (
                <g transform="translate(496, 770)" opacity={frame >= fWormGears ? 1 : 0.35}>
                  <rect
                    x={-430}
                    y={-195}
                    width={860}
                    height={405}
                    rx={20}
                    fill="rgba(22, 27, 34, 0.9)"
                    stroke={lockActive ? '#FF6B35' : '#30363D'}
                    strokeWidth={lockActive ? 3 : 2}
                  />
                  <text
                    x={-395}
                    y={-150}
                    fill={lockActive ? '#FF8A5B' : '#8B949E'}
                    fontFamily="ui-monospace, Menlo, monospace"
                    fontSize="23"
                    fontWeight="800"
                  >
                    2) DİŞLİ → VİDAYI GERİ DÖNDÜREMEZ (SÜRTÜNME KİLİDİ ✕)
                  </text>

                  {/* Locked Worm Screw meshed with attempting back-drive gear */}
                  <HelicalWormScrew
                    cx={-110 + jitter}
                    cy={-5}
                    length={270}
                    radius={42}
                    turns={5}
                    angleRad={lockActive ? 0.3 : (frame / fps) * Math.PI * 1.2}
                    accentColor="#8B949E"
                    heatGlow={lockActive ? 0.85 * lockSpring : 0}
                  />
                  <SpurGear
                    cx={112}
                    cy={-5 + jitter * 0.5}
                    teeth={18}
                    modulePx={8.6}
                    angleDeg={lockActive ? -14 + jitter : -(frame / fps) * 35}
                    accentColor={lockActive ? '#FF6B35' : '#F0B429'}
                    boreRadius={20}
                  />

                  {/* Normal & Friction Force Vectors cleanly positioned above mesh */}
                  <ForceVector
                    x1={105}
                    y1={-105}
                    x2={34}
                    y2={-30}
                    color="#FF3E4D"
                    strokeWidth={6}
                    label="GERİ İTME"
                    labelDx={115}
                    labelDy={-22}
                    pulse={pulse}
                  />
                  {lockActive && (
                    <g opacity={lockSpring}>
                      <circle cx={26} cy={-5} r={24} fill="rgba(255, 107, 53, 0.25)" stroke="#FF6B35" strokeWidth={3} />
                      <ForceVector
                        x1={26}
                        y1={36}
                        x2={26}
                        y2={-48}
                        color="#F7C948"
                        strokeWidth={5}
                        pulse={1}
                      />
                      <g transform="translate(-145, -88)">
                        <rect x={-130} y={-20} width={260} height={36} rx={8} fill="rgba(13, 17, 23, 0.94)" stroke="#F7C948" strokeWidth={1.6} />
                        <text
                          x={0}
                          y={5}
                          textAnchor="middle"
                          fill="#F7C948"
                          fontFamily="ui-monospace, Menlo, monospace"
                          fontSize="19"
                          fontWeight="800"
                        >
                          F_sürtünme &gt; F_itki
                        </text>
                      </g>
                    </g>
                  )}

                  {/* Formula Callout */}
                  <rect
                    x={-405}
                    y={104}
                    width={810}
                    height={76}
                    rx={12}
                    fill="rgba(255, 107, 53, 0.12)"
                    stroke="#FF6B35"
                    strokeWidth={1.8}
                  />
                  <text
                    x={0}
                    y={136}
                    textAnchor="middle"
                    fill="#F7C948"
                    fontFamily="ui-monospace, Menlo, monospace"
                    fontSize="21"
                    fontWeight="800"
                  >
                    HELİS AÇISI (λ) vs SÜRTÜNME AÇISI (φ): DİŞ YÜZEYİ KİLİTLENİR
                  </text>
                  <text
                    x={0}
                    y={165}
                    textAnchor="middle"
                    fill="#E6EDF3"
                    fontFamily="Inter, system-ui, sans-serif"
                    fontSize="20"
                    fontWeight="600"
                  >
                    Kayan tekerden gelen tork farkı iç sürtünmeyi artırarak aksı tutar
                  </text>
                </g>
              );
            })()}
          </g>
        )}

        {/* ================================================================ */}
        {/* ACT 4: TORSEN TYPE-A MECHANISM & 4:1 TBR TORQUE TRANSFER         */}
        {/* ================================================================ */}
        {tbrOpacity > 0.01 && (
          <g opacity={tbrOpacity}>
            {(() => {
              const isLockedPhase = frame >= fAxialLock;
              const tbrActive = frame >= fTbr41;
              const transferProgress = interpolate(frame, [fTbr41, fGrip400 + 25], [0, 1], {
                extrapolateLeft: 'clamp',
                extrapolateRight: 'clamp',
              });
              const rightTorque = Math.round(100 + 300 * transferProgress);
              const rightShare = Math.round(50 + 30 * transferProgress);
              const leftShare = 100 - rightShare;
              const lockGlow = isLockedPhase
                ? interpolate(frame, [fAxialLock, fAxialLock + 20], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})
                : 0;

              return (
                <>
                  {/* Mode Header */}
                  <g transform="translate(496, 46)">
                    <rect
                      x={-370}
                      y={-28}
                      width={740}
                      height={56}
                      rx={10}
                      fill="rgba(22, 27, 34, 0.92)"
                      stroke={isLockedPhase ? '#3FB950' : '#00E5FF'}
                      strokeWidth={2.5}
                    />
                    <text
                      x={0}
                      y={7}
                      textAnchor="middle"
                      fill={isLockedPhase ? '#56D364' : '#00E5FF'}
                      fontFamily="ui-monospace, Menlo, monospace"
                      fontSize="23"
                      fontWeight="800"
                    >
                      {isLockedPhase
                        ? 'TORSEN TİP-A // PATİNAJDA 4:1 TBR TORK AKTARIMI'
                        : 'TORSEN TİP-A // VİRAJDA SERBEST DİFERANSİYEL'}
                    </text>
                  </g>

                  {/* Torsen Carrier Cutaway Housing */}
                  <rect
                    x={168}
                    y={140}
                    width={656}
                    height={395}
                    rx={26}
                    fill="rgba(22, 27, 34, 0.94)"
                    stroke={isLockedPhase ? '#F0B429' : '#58A6FF'}
                    strokeWidth={3}
                  />
                  <text
                    x={496}
                    y={174}
                    textAnchor="middle"
                    fill="#8B949E"
                    fontFamily="ui-monospace, Menlo, monospace"
                    fontSize="16"
                    fontWeight="700"
                  >
                    TORSEN KAFES KESİTİ (SONSUZ VİDA + EŞLENMİŞ ELEMANTER DİŞLİLER)
                  </text>

                  {/* Left & Right Half-Shafts */}
                  <rect x={144} y={322} width={190} height={34} fill="#30363D" stroke="#C9D1D9" strokeWidth={2} />
                  <rect x={658} y={322} width={190} height={34} fill="#30363D" stroke="#C9D1D9" strokeWidth={2} />
                  <rect x={144} y={322} width={32} height={520} rx={4} fill="#21262D" stroke="#8B949E" strokeWidth={2} />
                  <rect x={816} y={322} width={32} height={520} rx={4} fill="#21262D" stroke="#8B949E" strokeWidth={2} />

                  {/* Axial Thrust Friction Washers glowing when locked */}
                  {isLockedPhase && (
                    <g opacity={lockGlow}>
                      <rect x={262} y={282} width={14} height={114} rx={3} fill="#FF6B35" />
                      <rect x={716} y={282} width={14} height={114} rx={3} fill="#FF6B35" />
                      <ForceVector
                        x1={355}
                        y1={339}
                        x2={278}
                        y2={339}
                        color="#F7C948"
                        strokeWidth={4}
                        label="EKSENEL İTKİ"
                        labelDx={-14}
                        labelDy={-58}
                      />
                    </g>
                  )}

                  {/* Left & Right Axle Worm Gears */}
                  <HelicalWormScrew
                    cx={366}
                    cy={339}
                    length={170}
                    radius={34}
                    turns={4}
                    angleRad={(leftWheelDeg * Math.PI) / 180}
                    accentColor={isLockedPhase ? '#FF6B35' : '#00E5FF'}
                    heatGlow={lockGlow * 0.7}
                  />
                  <HelicalWormScrew
                    cx={626}
                    cy={339}
                    length={170}
                    radius={34}
                    turns={4}
                    angleRad={(rightWheelDeg * Math.PI) / 180}
                    accentColor="#3FB950"
                    heatGlow={lockGlow * 0.5}
                  />

                  {/* Top & Bottom Paired Elemental Worm Wheels (meshing cleanly onto axle worms) */}
                  <ElementalWormWheel
                    cx={496}
                    cy={270}
                    width={198}
                    height={66}
                    angleRad={((leftWheelDeg - rightWheelDeg) * Math.PI) / 180}
                    accentColor="#00E5FF"
                    lockGlow={lockGlow}
                  />
                  <ElementalWormWheel
                    cx={496}
                    cy={408}
                    width={198}
                    height={66}
                    angleRad={-((leftWheelDeg - rightWheelDeg) * Math.PI) / 180}
                    accentColor="#00E5FF"
                    lockGlow={lockGlow}
                  />

                  {/* Center Spur Mesh Engagement Highlight */}
                  <rect
                    x={420}
                    y={270}
                    width={152}
                    height={138}
                    rx={8}
                    fill="none"
                    stroke={isLockedPhase ? '#F7C948' : 'rgba(0,229,255,0.4)'}
                    strokeWidth={1.8}
                    strokeDasharray="6 4"
                  />

                  {/* Torque Flow Vectors cleanly inside cage margins without touching drop shafts */}
                  <ForceVector
                    x1={355}
                    y1={482}
                    x2={215}
                    y2={482}
                    color="#FF6B35"
                    strokeWidth={4}
                    label={`100 Nm (%${leftShare})`}
                    labelDy={-14}
                  />
                  <ForceVector
                    x1={635}
                    y1={482}
                    x2={785}
                    y2={482}
                    color="#3FB950"
                    strokeWidth={6 + 4 * transferProgress}
                    label={`${rightTorque} Nm (%${rightShare})`}
                    labelDy={-16}
                    pulse={pulse}
                  />

                  {/* Live Torque Bias Ratio (TBR) Distribution HUD */}
                  <g transform="translate(496, 618)">
                    <rect
                      x={-390}
                      y={-56}
                      width={780}
                      height={118}
                      rx={14}
                      fill="rgba(13, 17, 23, 0.94)"
                      stroke={tbrActive ? '#3FB950' : '#30363D'}
                      strokeWidth={2.5}
                    />
                    <text
                      x={0}
                      y={-22}
                      textAnchor="middle"
                      fill={tbrActive ? '#F7C948' : '#00E5FF'}
                      fontFamily="ui-monospace, Menlo, monospace"
                      fontSize="24"
                      fontWeight="900"
                    >
                      {tbrActive
                        ? `TBR 4:1 → 100 Nm × 4 = ${rightTorque} Nm ASFALTA!`
                        : 'EŞLENMİŞ DİŞLİLER HIZ FARKINI DENGELİYOR'}
                    </text>

                    {/* Split Progress Bar */}
                    <rect x={-340} y={2} width={680} height={24} rx={6} fill="#161B22" stroke="#30363D" strokeWidth={1.5} />
                    <rect
                      x={-340}
                      y={2}
                      width={680 * (leftShare / 100)}
                      height={24}
                      rx={6}
                      fill="#FF6B35"
                    />
                    <rect
                      x={-340 + 680 * (leftShare / 100)}
                      y={2}
                      width={680 * (rightShare / 100)}
                      height={24}
                      rx={6}
                      fill="#3FB950"
                    />
                    <text
                      x={0}
                      y={49}
                      textAnchor="middle"
                      fill="#E6EDF3"
                      fontFamily="ui-monospace, Menlo, monospace"
                      fontSize="18"
                      fontWeight="700"
                    >
                      {`SOL BUZ: %${leftShare} (100 Nm)  |  SAĞ ASFALT: %${rightShare} (${rightTorque} Nm)  |  TOPLAM: ${100 + rightTorque} Nm`}
                    </text>
                  </g>

                  {/* Left & Right Tires */}
                  <TireUnit
                    cx={190}
                    cy={905}
                    angleDeg={leftWheelDeg}
                    surface="ice"
                    sideLabel="SOL TEKER"
                    torqueNm={100}
                    sharePct={leftShare}
                    rpmLabel={isLockedPhase ? '205 RPM' : '135 RPM'}
                    accentColor="#FF6B35"
                    slipping={isLockedPhase && frame < fGrip400}
                    frame={frame}
                  />
                  <TireUnit
                    cx={802}
                    cy={905}
                    angleDeg={rightWheelDeg}
                    surface="asphalt"
                    sideLabel="SAĞ TEKER"
                    torqueNm={rightTorque}
                    sharePct={rightShare}
                    rpmLabel={tbrActive ? '185 RPM ✓' : '105 RPM'}
                    accentColor="#3FB950"
                    slipping={false}
                    frame={frame}
                  />
                </>
              );
            })()}
          </g>
        )}

        {/* ================================================================ */}
        {/* ACT 5: ENGINEERING TRADE-OFFS & PHYSICAL LIMITS                  */}
        {/* ================================================================ */}
        {tradeOpacity > 0.01 && (
          <g opacity={tradeOpacity}>
            <g transform="translate(496, 46)">
              <rect x={-370} y={-28} width={740} height={56} rx={10} fill="rgba(22, 27, 34, 0.92)" stroke="#FF6B35" strokeWidth={2.5} />
              <text
                x={0}
                y={7}
                textAnchor="middle"
                fill="#FF8A5B"
                fontFamily="ui-monospace, Menlo, monospace"
                fontSize="23"
                fontWeight="800"
              >
                MÜHENDİSLİK BEDELİ // NEDEN HER ARAÇTA YOK?
              </text>
            </g>

            {/* Card 1: Zero-Grip Airborne Wheel Paradox */}
            <g transform="translate(496, 368)">
              <rect
                x={-430}
                y={-282}
                width={860}
                height={552}
                rx={20}
                fill="rgba(22, 27, 34, 0.9)"
                stroke={frame >= fZeroTimes4 ? '#FF3E4D' : '#F0B429'}
                strokeWidth={2.5}
              />
              <text
                x={-395}
                y={-242}
                fill="#FF6B6B"
                fontFamily="ui-monospace, Menlo, monospace"
                fontSize="22"
                fontWeight="800"
              >
                1) SIFIR TUTUNMA PARADOKSU (TEKER HAVADAYSA)
              </text>

              {/* Equation Pill cleanly above tire badges */}
              <g transform="translate(0, -184)">
                <rect x={-320} y={-28} width={640} height={56} rx={12} fill="rgba(255, 62, 77, 0.14)" stroke="#FF3E4D" strokeWidth={2} />
                <text
                  x={0}
                  y={9}
                  textAnchor="middle"
                  fill="#FF8A8A"
                  fontFamily="ui-monospace, Menlo, monospace"
                  fontSize="30"
                  fontWeight="900"
                >
                  T_tutunan = 4 × 0 Nm = 0 Nm !
                </text>
              </g>

              {/* Mini two-wheel diagram cleanly spaced inside Card 1 */}
              <g transform="translate(-496, -860)">
                <TireUnit
                  cx={280}
                  cy={976}
                  angleDeg={leftWheelDeg}
                  surface={frame >= fAirborne ? 'airborne' : 'ice'}
                  sideLabel="HAVADAKİ TEKER"
                  torqueNm={0}
                  rpmLabel="600 RPM"
                  accentColor="#FF3E4D"
                  frame={frame}
                  badgeOffsetY={-4}
                />
                <TireUnit
                  cx={712}
                  cy={976}
                  angleDeg={rightWheelDeg}
                  surface="asphalt"
                  sideLabel="YERDEKİ TEKER"
                  torqueNm={0}
                  rpmLabel="0 RPM"
                  accentColor="#8B949E"
                  frame={frame}
                  badgeOffsetY={-4}
                />
              </g>
            </g>

            {/* Card 2: Cost, Mass & Thermal Stress */}
            <g transform="translate(496, 898)" opacity={frame >= fCostWeight ? 1 : 0.45}>
              <rect
                x={-430}
                y={-222}
                width={860}
                height={445}
                rx={20}
                fill="rgba(22, 27, 34, 0.92)"
                stroke={frame >= fThermal ? '#FF6B35' : '#30363D'}
                strokeWidth={2.5}
              />
              <text
                x={-395}
                y={-180}
                fill="#F7C948"
                fontFamily="ui-monospace, Menlo, monospace"
                fontSize="22"
                fontWeight="800"
              >
                2) KÜTLE, MALİYET VE ISIL GERİLME BEDELİ
              </text>

              {/* Heated Worm Gear illustration on left */}
              <g transform="translate(-205, 10)">
                <HelicalWormScrew
                  cx={0}
                  cy={-30}
                  length={280}
                  radius={42}
                  turns={5}
                  angleRad={(frame / fps) * 2.5}
                  accentColor="#FF6B35"
                  heatGlow={frame >= fThermal ? 0.95 : 0.35}
                />
                {/* Thermal heat wave curves */}
                {frame >= fThermal &&
                  [-90, 0, 90].map((hx, idx) => {
                    const yOff = ((frame * 1.4 + idx * 18) % 36) - 18;
                    return (
                      <path
                        key={idx}
                        d={`M ${hx - 14} ${-92 - yOff * 0.4} Q ${hx} ${-115 - yOff * 0.4} ${hx + 14} ${-92 - yOff * 0.4}`}
                        fill="none"
                        stroke="#FF6B35"
                        strokeWidth={3}
                        opacity={0.85}
                      />
                    );
                  })}
                <text
                  x={0}
                  y={54}
                  textAnchor="middle"
                  fill="#FF8A5B"
                  fontFamily="ui-monospace, Menlo, monospace"
                  fontSize="19"
                  fontWeight="800"
                >
                  {frame >= fThermal ? 'ΔT ↑ YÜKSEK ISIL GERİLME' : 'HASSAS HELİS TAŞLAMA'}
                </text>
                <text
                  x={0}
                  y={84}
                  textAnchor="middle"
                  fill="#8B949E"
                  fontFamily="ui-monospace, Menlo, monospace"
                  fontSize="16"
                >
                  Tolerans: ±0.005 mm
                </text>
              </g>

              {/* Engineering Comparison Metrics on right */}
              <g transform="translate(185, -75)">
                {[
                  {label: 'ÜRETİM MALİYETİ', val: '3.8× AÇIK DİF', pct: 0.88, col: '#F0B429'},
                  {label: 'AKTARMA KÜTLESİ', val: '+6.5 kg EK YÜK', pct: 0.74, col: '#00E5FF'},
                  {label: 'SÜRTÜNME ISISI', val: 'YÜKSEK ΔT', pct: 0.94, col: '#FF6B35'},
                ].map((row, idx) => {
                  const y = idx * 96;
                  const animW = interpolate(
                    frame,
                    [fCostWeight + idx * 10, fCostWeight + idx * 10 + 25],
                    [0, row.pct],
                    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
                  );
                  return (
                    <g key={row.label} transform={`translate(-180, ${y})`}>
                      <text
                        x={0}
                        y={0}
                        fill="#C9D1D9"
                        fontFamily="ui-monospace, Menlo, monospace"
                        fontSize="16"
                        fontWeight="700"
                      >
                        {row.label}
                      </text>
                      <text
                        x={365}
                        y={0}
                        textAnchor="end"
                        fill={row.col}
                        fontFamily="ui-monospace, Menlo, monospace"
                        fontSize="16"
                        fontWeight="800"
                      >
                        {row.val}
                      </text>
                      <rect x={0} y={14} width={365} height={22} rx={6} fill="#0D1117" stroke="#30363D" strokeWidth={1.5} />
                      <rect x={0} y={14} width={365 * animW} height={22} rx={6} fill={row.col} />
                    </g>
                  );
                })}
              </g>
            </g>
          </g>
        )}
        </g>
      </svg>
    </div>
  );
};
