import React from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {ForceVector} from '../components/ForceVector';
import {getLoopTailState, lerp, nearestCongruentAngle} from '../utils/loopTail';

interface StrobeDialProps {
  cx: number;
  cy: number;
  radius: number;
  angleDeg: number;
  accentColor: string;
  dotColor: string;
}

const StrobeDial: React.FC<StrobeDialProps> = ({cx, cy, radius, angleDeg, accentColor, dotColor}) => (
  <g transform={`translate(${cx}, ${cy}) rotate(${angleDeg})`}>
    <circle cx={0} cy={0} r={radius} fill="#111827" stroke={accentColor} strokeWidth={4} />
    <circle
      cx={0}
      cy={0}
      r={radius * 0.72}
      fill="none"
      stroke={accentColor}
      strokeWidth={2}
      strokeDasharray="10 10"
      opacity={0.5}
    />
    {[0, 90, 180, 270].map((deg) => (
      <line
        key={`sp-${deg}`}
        x1={0}
        y1={0}
        x2={radius * 0.85 * Math.cos((deg * Math.PI) / 180)}
        y2={radius * 0.85 * Math.sin((deg * Math.PI) / 180)}
        stroke={deg === 0 ? dotColor : '#4B5563'}
        strokeWidth={deg === 0 ? 5 : 2.5}
        strokeLinecap="round"
      />
    ))}
    <circle cx={radius * 0.72} cy={0} r={8} fill={dotColor} />
    <circle cx={0} cy={0} r={10} fill="#0D1117" stroke={accentColor} strokeWidth={3} />
  </g>
);

interface SynchromeshSceneProps {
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

function ss(frame: number, start: number, end: number, from = 0, to = 1): number {
  if (end <= start) return frame >= start ? to : from;
  return interpolate(frame, [start, end], [from, to], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
}

const MONO = 'ui-monospace, monospace';

/**
 * Custom V4 Synchromesh Gearbox Cutaway Animation:
 * - Upper dual StrobeRotor RPM indicators tracking shaft vs speed-gear speed differential
 * - Middle coaxial mainshaft cutaway: Splined Hub, Sliding Selector Sleeve + Fork,
 *   Brass Tapered Blocker Ring (0px mating contact glow), Male Steel Taper Cone & Dog Teeth
 * - 42-frame seamless ease-in-out return to frame 0 orientation via loopTail.ts
 */
export const SynchromeshScene: React.FC<SynchromeshSceneProps> = ({
  episode,
  overrideFrame,
}) => {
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

  const fMismatch = sceneStart(episode, 'speed_mismatch', 3.4, fps);
  const fCone = sceneStart(episode, 'brass_cone_friction', 8.5, fps);
  const fConeTouch = cueFrame(episode, 'cone_friction_contact', 10.5, fps);
  const fLock = sceneStart(episode, 'sleeve_lock', 14.5, fps);
  const fDecision = sceneStart(episode, 'decision', 20.5, fps);

  const evalStates = (f: number) => {
    // 0: neutral open, 0.55: brass friction contact, 1.0: sleeve overrides & locks dog teeth
    const shiftProgress =
      f < fMismatch
        ? 0.08 + 0.06 * Math.sin((f / fps) * 2)
        : f < fCone
          ? ss(f, fMismatch, fCone, 0.1, 0.25)
          : f < fLock
            ? ss(f, fCone, Math.max(fCone + 18, fConeTouch + 24), 0.25, 0.58)
            : f < fDecision
              ? ss(f, fLock, fLock + 36, 0.58, 1.0)
              : 0.52 + 0.05 * Math.sin(((f - fDecision) / fps) * 6);

    const hubRpm =
      f < fCone
        ? 800
        : f < fLock
          ? ss(f, fConeTouch, fLock, 800, 2400)
          : f < fDecision
            ? 2400
            : 1450;

    const wearMode = f >= fDecision ? ss(f, fDecision, fDecision + 18, 0, 1) : 0;
    const camZoom =
      f < fCone
        ? 1.0
        : f < fLock
          ? ss(f, fCone, fCone + 20, 1.0, 1.05)
          : f < fDecision
            ? ss(f, fLock, fLock + 20, 1.05, 1.07)
            : ss(f, fDecision, fDecision + 20, 1.07, 1.02);

    return {shiftProgress, hubRpm, wearMode, camZoom};
  };

  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;
  let hubAngleRaw = 0;
  let gearAngleRaw = 0;
  for (let k = 0; k < sampleFrame; k++) {
    const s = evalStates(k);
    hubAngleRaw += (320 * (s.hubRpm / 2400)) / fps;
    gearAngleRaw += 320 / fps;
  }

  const ease = loopTail.isInTail ? loopTail.ease : 0;
  const hubAngleDeg = lerp(hubAngleRaw, nearestCongruentAngle(hubAngleRaw, 0, 360), ease);
  const gearAngleDeg = lerp(gearAngleRaw, nearestCongruentAngle(gearAngleRaw, 0, 360), ease);

  const s0 = evalStates(0);
  const sc = evalStates(sampleFrame);
  const shiftProgress = lerp(sc.shiftProgress, s0.shiftProgress, ease);
  const hubRpm = lerp(sc.hubRpm, s0.hubRpm, ease);
  const wearMode = lerp(sc.wearMode, s0.wearMode, ease);
  const camScale = lerp(sc.camZoom, s0.camZoom, ease);

  const conePhase = Math.max(0, Math.min(1, (shiftProgress - 0.15) / 0.4));
  const lockPhase = Math.max(0, Math.min(1, (shiftProgress - 0.62) / 0.38));

  const frictionIntensity =
    conePhase > 0.78 && lockPhase < 0.7
      ? Math.max(0, Math.min(1, (conePhase - 0.78) / 0.22)) *
        (1 - Math.max(0, Math.min(1, (lockPhase - 0.35) / 0.35)))
      : 0;
  const isLocked = lockPhase >= 0.85;

  const brassShiftX = conePhase * 42;
  const sleeveShiftX = conePhase * 42 + lockPhase * 155;
  const gearLineShift = ((gearAngleDeg % 40) + 40) % 40;
  const hubLineShift = ((hubAngleDeg % 40) + 40) % 40;
  const gearRpm = 2400;

  return (
    <div
      style={{
        position: 'absolute',
        top: 255,
        left: 40,
        width: 1000,
        height: 1180,
        overflow: 'hidden',
      }}
    >
      <svg width={1000} height={1180} viewBox="0 0 1000 1180">
        <g transform={`translate(500, 480) scale(${camScale.toFixed(4)}) translate(-500, -480)`}>
          {/* Upper Twin RPM Rotor Comparators */}
          <g>
            <StrobeDial
              cx={235}
              cy={150}
              radius={74}
              angleDeg={hubAngleDeg}
              accentColor={isLocked ? '#3FB950' : '#00E5FF'}
              dotColor={isLocked ? '#3FB950' : '#F7C948'}
            />
            <text x={235} y={258} textAnchor="middle" fill="#00E5FF" fontSize={25} fontWeight={900} fontFamily={MONO}>
              MİL: {Math.round(hubRpm)} RPM
            </text>

            <StrobeDial
              cx={765}
              cy={150}
              radius={74}
              angleDeg={gearAngleDeg}
              accentColor={isLocked ? '#3FB950' : '#F7C948'}
              dotColor="#F7C948"
            />
            <text x={765} y={258} textAnchor="middle" fill="#F7C948" fontSize={25} fontWeight={900} fontFamily={MONO}>
              DİŞLİ: {gearRpm} RPM
            </text>

            <rect
              x={375}
              y={112}
              width={250}
              height={74}
              rx={16}
              fill="rgba(13, 17, 23, 0.94)"
              stroke={
                wearMode > 0.35
                  ? '#FF3E4D'
                  : isLocked
                    ? '#3FB950'
                    : frictionIntensity > 0.2
                      ? '#F7C948'
                      : '#6E7681'
              }
              strokeWidth={3}
            />
            <text
              x={500}
              y={159}
              textAnchor="middle"
              fill={
                wearMode > 0.35
                  ? '#FF6B6B'
                  : isLocked
                    ? '#56D364'
                    : frictionIntensity > 0.2
                      ? '#F7C948'
                      : '#F0F6FC'
              }
              fontSize={28}
              fontWeight={900}
              fontFamily={MONO}
            >
              {isLocked ? 'EŞİTLENDİ ✓' : `Δ ${Math.abs(Math.round(gearRpm - hubRpm))} RPM`}
            </text>
          </g>

          {/* Main Coaxial Synchromesh Cutaway Assembly */}
          <g transform="translate(500, 540)">
            {/* Continuous Output Mainshaft */}
            <rect x={-370} y={-28} width={740} height={56} rx={6} fill="#1E293B" stroke="#94A3B8" strokeWidth={3} />
            {[-280, -200, -120, -40, 40, 120, 200, 280].map((lx) => (
              <line key={`sh-${lx}`} x1={lx} y1={-28} x2={lx + 18} y2={28} stroke="#334155" strokeWidth={2} />
            ))}

            {/* Splined Output Hub */}
            <rect x={-260} y={-108} width={220} height={216} rx={10} fill="#0F172A" stroke="#00E5FF" strokeWidth={3.5} />
            {[-72, -36, 0, 36, 72].map((off) => {
              const yBand = ((off + hubLineShift * 0.9 + 180) % 180) - 90;
              return (
                <rect key={`hs-${off}`} x={-250} y={yBand - 6} width={200} height={12} rx={3} fill="#1E293B" opacity={0.75} />
              );
            })}
            <text x={-150} y={8} textAnchor="middle" fill="#00E5FF" fontSize={22} fontWeight={900} fontFamily={MONO}>
              ANA GÖBEK
            </text>

            {/* Free-Wheeling Speed Gear + Male Friction Cone + Dog Teeth */}
            <g>
              <rect x={160} y={-168} width={165} height={336} rx={12} fill="#111827" stroke="#94A3B8" strokeWidth={3.5} />
              {[-140, -100, -60, -20, 20, 60, 100, 140].map((off) => {
                const yT = ((off + gearLineShift * 1.4 + 300) % 300) - 150;
                return (
                  <polygon
                    key={`gt-${off}`}
                    points={`164,${yT - 8} 321,${yT + 8} 321,${yT + 22} 164,${yT + 6}`}
                    fill="#1E293B"
                    stroke="#475569"
                    strokeWidth={1.6}
                  />
                );
              })}
              <rect x={192} y={-44} width={116} height={88} rx={8} fill="#0D1117" stroke="#64748B" strokeWidth={2} />
              <text x={250} y={8} textAnchor="middle" fill="#F7C948" fontSize={21} fontWeight={900} fontFamily={MONO}>
                VİTES DİŞLİ
              </text>

              <rect x={108} y={-110} width={52} height={20} rx={3} fill="#334155" stroke="#CBD5E1" strokeWidth={2.5} />
              <rect x={108} y={90} width={52} height={20} rx={3} fill="#334155" stroke="#CBD5E1" strokeWidth={2.5} />

              <polygon points="42,-64 108,-90 108,-42 42,-42" fill="#475569" stroke="#CBD5E1" strokeWidth={2.5} />
              <polygon points="42,64 108,90 108,42 42,42" fill="#475569" stroke="#CBD5E1" strokeWidth={2.5} />
            </g>

            {/* Brass Synchronizer Blocker Cone Ring */}
            <g transform={`translate(${brassShiftX}, 0)`}>
              <polygon
                points="0,-64 66,-90 66,-110 0,-110"
                fill={wearMode > 0.3 ? '#FF3E4D' : '#F59E0B'}
                stroke="#FDE68A"
                strokeWidth={2.8}
              />
              <polygon
                points="0,64 66,90 66,110 0,110"
                fill={wearMode > 0.3 ? '#FF3E4D' : '#F59E0B'}
                stroke="#FDE68A"
                strokeWidth={2.8}
              />
              {frictionIntensity > 0.08 && (
                <g opacity={frictionIntensity}>
                  <line x1={2} y1={-64} x2={66} y2={-90} stroke="#FFEDD5" strokeWidth={7} strokeLinecap="round" />
                  <line x1={2} y1={64} x2={66} y2={90} stroke="#FFEDD5" strokeWidth={7} strokeLinecap="round" />
                </g>
              )}
            </g>

            {/* Sliding Selector Sleeve + Shifting Fork */}
            <g transform={`translate(${sleeveShiftX}, 0)`}>
              <rect
                x={-225}
                y={-154}
                width={185}
                height={44}
                rx={6}
                fill={isLocked ? '#14532D' : '#0369A1'}
                stroke={isLocked ? '#3FB950' : '#00E5FF'}
                strokeWidth={3.2}
              />
              <rect
                x={-225}
                y={110}
                width={185}
                height={44}
                rx={6}
                fill={isLocked ? '#14532D' : '#0369A1'}
                stroke={isLocked ? '#3FB950' : '#00E5FF'}
                strokeWidth={3.2}
              />
              <rect x={-157} y={-216} width={50} height={62} rx={8} fill="#1F2937" stroke="#9CA3AF" strokeWidth={3} />
              <text x={-132} y={-230} textAnchor="middle" fill="#9CA3AF" fontSize={21} fontWeight={900} fontFamily={MONO}>
                VİTES ÇATALI
              </text>
            </g>

            {shiftProgress > 0.14 && shiftProgress < 0.96 && (
              <ForceVector
                x1={-155}
                y1={208}
                x2={55}
                y2={208}
                color="#00E5FF"
                strokeWidth={7}
                label="MANŞON İLERLER"
                labelDy={36}
                dashed={true}
                pulse={0.85}
              />
            )}
          </g>
        </g>

        {/* Bottom Telemetry Cards Cleanly Above Subtitle Band */}
        <g transform="translate(0, 910)">
          <rect x={44} y={0} width={440} height={124} rx={20} fill="rgba(13, 17, 23, 0.92)" stroke="#F59E0B" strokeWidth={2.5} />
          <text x={72} y={44} fill="#8B949E" fontSize={22} fontWeight={800} fontFamily={MONO}>
            SENKROMEÇ HALKASI
          </text>
          <text x={72} y={94} fill={wearMode > 0.35 ? '#FF6B6B' : '#F7C948'} fontSize={32} fontWeight={900} fontFamily={MONO}>
            {wearMode > 0.35 ? 'KONİ AŞINMASI' : isLocked ? 'DEVİR EŞİTLENDİ' : 'KONİK SÜRTÜNME'}
          </text>

          <rect x={516} y={0} width={440} height={124} rx={20} fill="rgba(13, 17, 23, 0.92)" stroke={isLocked ? '#3FB950' : '#00E5FF'} strokeWidth={2.5} />
          <text x={544} y={44} fill="#8B949E" fontSize={22} fontWeight={800} fontFamily={MONO}>
            MANŞON DURUMU
          </text>
          <text x={544} y={94} fill={isLocked ? '#56D364' : '#00E5FF'} fontSize={32} fontWeight={900} fontFamily={MONO}>
            {isLocked ? 'VİTES KİLİTLİ ✓' : 'KAYAR GEÇİŞ'}
          </text>
        </g>
      </svg>
    </div>
  );
};
