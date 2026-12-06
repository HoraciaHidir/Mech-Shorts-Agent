import React from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {getLoopTailState, lerp, nearestCongruentAngle} from '../utils/loopTail';

interface AbsBrakeSceneProps {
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

function smoothStep(frame: number, start: number, end: number, from = 0, to = 1): number {
  if (end <= start) return frame >= start ? to : from;
  return interpolate(frame, [start, end], [from, to], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
}

/** Triangle wave in [-1, 1] with unit period. */
function tri(x: number): number {
  const p = x - Math.floor(x);
  return p < 0.5 ? -1 + 4 * p : 3 - 4 * p;
}

const ABS_HZ = 15;
const SPOKE_PERIOD_DEG = 72; // 5-spoke rim => 72 deg rotational symmetry
const DASH_SPACING = 120;
const MONO = 'ui-monospace, monospace';

/**
 * ABS Brake Cutaway (Dark Matte Studio):
 * Brake pedal -> master line -> ABS hydraulic modulator -> caliper squeezing disc.
 * Hook: ABS pulses (pedal shakes). Wheel-lock: no ABS, wheel stops (0 rpm) while the road keeps moving
 * (skid mark + steering lost). ABS: 15 Hz release/re-apply pressure saw, wheel keeps rolling.
 * Decision: pedal held fully + amber ABS warning lamp -> 42-frame loop return.
 */
export const AbsBrakeScene: React.FC<AbsBrakeSceneProps> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fLock = sceneStart(episode, 'wheel_lock', 4.2, fps);
  const fAbs = sceneStart(episode, 'abs_pulse', 10.5, fps);
  const fDecision = sceneStart(episode, 'decision', 17.0, fps);
  const fLamp = cueFrame(episode, 'abs_lamp_warn', 22.0, fps);
  const speechEnd = Math.min(loopTail.loopStartFrame, 60 * 40);

  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // --- Mode & physics helpers (all pure functions of frame) ---
  const lockAmount = (f: number) =>
    f < fLock ? 0 : f < fAbs ? smoothStep(f, fLock, fLock + 14, 0, 1) : smoothStep(f, fAbs, fAbs + 10, 1, 0);
  const absActive = (f: number) => 1 - lockAmount(f);
  const vehicleSpeed = (f: number) => 1 - 0.45 * Math.min(1, f / Math.max(1, speechEnd)); // normalized
  const pressure = (f: number) => {
    const t = f / fps;
    const absP = 0.56 + 0.32 * tri(ABS_HZ * t);
    return lerp(absP, 1.0, lockAmount(f));
  };
  const wheelDegPerSec = (f: number) => {
    const t = f / fps;
    const rolling = 520 * vehicleSpeed(f) * (0.9 + 0.08 * Math.sin(2 * Math.PI * ABS_HZ * t));
    return rolling * absActive(f);
  };

  // Integrate wheel angle & road offset frame by frame (deterministic).
  let rawTheta = 0;
  let rawRoad = 0;
  for (let k = 0; k < sampleFrame; k++) {
    rawTheta += wheelDegPerSec(k) / fps;
    rawRoad += (560 * vehicleSpeed(k)) / fps;
  }
  const theta = loopTail.isInTail
    ? lerp(rawTheta, nearestCongruentAngle(rawTheta, 0, SPOKE_PERIOD_DEG), loopTail.ease)
    : rawTheta;
  const roadOffset = loopTail.isInTail
    ? lerp(rawRoad, nearestCongruentAngle(rawRoad, 0, DASH_SPACING), loopTail.ease)
    : rawRoad;

  const evalStates = (f: number) => {
    const lock = lockAmount(f);
    const lamp = f < fLamp ? 0 : smoothStep(f, fLamp, fLamp + 12, 0, 1);
    const pedalPress = f < fDecision ? 0.82 : smoothStep(f, fDecision, fDecision + 18, 0.82, 1.0);
    const camZoom =
      f < fLock ? 1.0 : f < fAbs ? smoothStep(f, fLock, fLock + 22, 1.0, 1.04) : smoothStep(f, fAbs, fAbs + 22, 1.04, 1.0);
    return {lock, lamp, pedalPress, camZoom};
  };
  const s0 = evalStates(0);
  const sCur = evalStates(sampleFrame);
  const ease = loopTail.isInTail ? loopTail.ease : 0;
  const lock = lerp(sCur.lock, s0.lock, ease);
  const lamp = lerp(sCur.lamp, s0.lamp, ease);
  const pedalPress = lerp(sCur.pedalPress, s0.pedalPress, ease);
  const camScale = lerp(sCur.camZoom, s0.camZoom, ease);

  const absOn = 1 - lock;
  const tNow = sampleFrame / fps;
  const shake = absOn * (1 - ease) * 5 * Math.sin(2 * Math.PI * ABS_HZ * tNow);
  const pNow = lerp(pressure(sampleFrame), pressure(0), ease);
  const tValve = (loopTail.isInTail && loopTail.ease >= 0.55 ? 0 : sampleFrame) / fps;
  const valveOpen = absOn * (tri(ABS_HZ * tValve) > 0 ? 1 : 0);

  // Skid streak grows while locked
  const skidLen = sampleFrame < fLock ? 0 : Math.min(330, Math.max(0, (Math.min(sampleFrame, fAbs) - fLock) * 6)) * lock;

  const statusFrame = loopTail.isInTail && loopTail.ease >= 0.55 ? 0 : sampleFrame;
  const isLocked = statusFrame >= fLock + 8 && statusFrame < fAbs;
  const isLamp = statusFrame >= fLamp;
  const wheelText = isLocked ? 'KİLİTLİ — KAYIYOR!' : `ABS: ${ABS_HZ} KEZ/SN`;
  const steerText = isLocked ? 'KONTROL YOK!' : isLamp ? 'LAMBA = SERVİS' : 'KONTROL SENDE';
  const wheelColor = isLocked ? '#FF6B6B' : '#00E5FF';
  const steerColor = isLocked || isLamp ? '#FF6B6B' : '#56D364';

  // Wheel geometry
  const WX = 640;
  const WY = 470;
  const TIRE_R = 226;
  const RIM_R = 150;
  const DISC_R = 122;
  const caliperAngle = -135; // fixed upper-left
  const clampGap = lerp(10, 2, pNow);

  // Pedal geometry (pivot top, pad bottom)
  const pivot = {x: 150, y: 250};
  const pedalAngle = -8 + 26 * pedalPress; // degrees, positive = pushed forward (to the right)
  const pedalLen = 250;
  const pedalRad = (pedalAngle * Math.PI) / 180;
  const pad = {
    x: pivot.x + shake + Math.sin(pedalRad) * pedalLen,
    y: pivot.y + Math.cos(pedalRad) * pedalLen,
  };

  // Pressure scope history (last 1.5 s)
  const histFrames = 90;
  const scopeX = 60;
  const scopeW = 896;
  const scopeY = 770;
  const scopeH = 150;
  const pts: string[] = [];
  const samples = 360;
  for (let i = 0; i <= samples; i++) {
    const f = sampleFrame - histFrames + (i / samples) * histFrames;
    const p = f < 0 ? pressure(0) : pressure(f);
    const pp = lerp(p, pressure(0), ease);
    const x = scopeX + 20 + (i / samples) * (scopeW - 40);
    const y = scopeY + scopeH - 18 - pp * (scopeH - 70);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }

  const toXY = (r: number, deg: number) => {
    const a = (deg * Math.PI) / 180;
    return {x: WX + r * Math.cos(a), y: WY + r * Math.sin(a)};
  };
  const cal = toXY(DISC_R - 12, caliperAngle);

  return (
    <div style={{position: 'absolute', top: 268, left: 32, width: 1016, height: 1165, pointerEvents: 'none'}}>
      <svg width={1016} height={1165} viewBox="0 0 1016 1165">
        <defs>
          <radialGradient id="absDiscHeat" cx="50%" cy="50%" r="50%">
            <stop offset="55%" stopColor="#30363D" />
            <stop offset="100%" stopColor={lock > 0.5 ? '#B5452F' : '#6E7681'} />
          </radialGradient>
        </defs>

        <g transform={`translate(508, 500) scale(${camScale.toFixed(4)}) translate(-508, -500)`}>
          {/* === ROAD SURFACE === */}
          <g>
            <line x1={20} y1={WY + TIRE_R + 2} x2={996} y2={WY + TIRE_R + 2} stroke="#484F58" strokeWidth={4} />
            {Array.from({length: 11}).map((_, i) => {
              const x = ((i * DASH_SPACING - (roadOffset % DASH_SPACING)) % (DASH_SPACING * 11) + DASH_SPACING * 11) % (DASH_SPACING * 11) - 60;
              return <rect key={i} x={x} y={WY + TIRE_R + 22} width={64} height={8} rx={3} fill="#8B949E" opacity={0.55} />;
            })}
            {skidLen > 2 && (
              <rect
                x={WX - skidLen}
                y={WY + TIRE_R - 6}
                width={skidLen}
                height={12}
                rx={5}
                fill="#1A1A1A"
                stroke="#FF3E4D"
                strokeWidth={2}
                opacity={0.9}
              />
            )}
            {skidLen > 40 && (
              <text x={WX - TIRE_R - 75} y={WY + TIRE_R - 18} textAnchor="middle" fill="#FF6B6B" fontSize={20} fontWeight={900} fontFamily={MONO}>
                KAYMA İZİ
              </text>
            )}
          </g>

          {/* === WHEEL (tire + 5-spoke rim) rotating by theta === */}
          <g>
            <circle cx={WX} cy={WY} r={TIRE_R} fill="#161B22" stroke={lock > 0.5 ? '#FF3E4D' : '#00E5FF'} strokeWidth={4} />
            <circle cx={WX} cy={WY} r={TIRE_R - 34} fill="#0D1117" stroke="#30363D" strokeWidth={3} />
            <g transform={`rotate(${theta.toFixed(3)} ${WX} ${WY})`}>
              {/* Tread blocks (40 blocks => 9 deg, compatible with 72 deg symmetry) */}
              {Array.from({length: 40}).map((_, i) => {
                const a = i * 9;
                const o = toXY(TIRE_R - 4, a);
                const n = toXY(TIRE_R - 26, a);
                return <line key={i} x1={o.x} y1={o.y} x2={n.x} y2={n.y} stroke="#30363D" strokeWidth={6} />;
              })}
              {/* Brake disc */}
              <circle cx={WX} cy={WY} r={DISC_R} fill="url(#absDiscHeat)" stroke="#8B949E" strokeWidth={3} />
              {Array.from({length: 10}).map((_, i) => {
                const p = toXY(DISC_R - 26, i * 36 + 18);
                return <circle key={i} cx={p.x} cy={p.y} r={6} fill="#0D1117" />;
              })}
              {/* Rim spokes */}
              {Array.from({length: 5}).map((_, i) => {
                const a = i * 72;
                const o = toXY(RIM_R, a - 9);
                const o2 = toXY(RIM_R, a + 9);
                const hub = toXY(42, a);
                return (
                  <path
                    key={i}
                    d={`M ${hub.x} ${hub.y} L ${o.x} ${o.y} L ${o2.x} ${o2.y} Z`}
                    fill="rgba(201, 209, 217, 0.18)"
                    stroke="#C9D1D9"
                    strokeWidth={3}
                  />
                );
              })}
              <circle cx={WX} cy={WY} r={RIM_R} fill="none" stroke="#C9D1D9" strokeWidth={6} />
              <circle cx={WX} cy={WY} r={42} fill="#21262D" stroke="#C9D1D9" strokeWidth={3} />
              {Array.from({length: 5}).map((_, i) => {
                const p = toXY(24, i * 72 + 36);
                return <circle key={i} cx={p.x} cy={p.y} r={5} fill="#8B949E" />;
              })}
            </g>

            {/* Fixed caliper clamping disc edge */}
            <g transform={`rotate(${caliperAngle + 90} ${cal.x} ${cal.y})`}>
              <rect x={cal.x - 46} y={cal.y - 30} width={92} height={60} rx={14} fill="#B62324" stroke="#FF7B72" strokeWidth={3} />
              <rect x={cal.x - 36} y={cal.y + 30 - clampGap} width={72} height={10} rx={3} fill="#F7C948" />
            </g>
            <text x={cal.x - 40} y={cal.y - 70} textAnchor="middle" fill="#FF7B72" fontSize={21} fontWeight={900} fontFamily={MONO}>
              KALİPER
            </text>

            {/* Rotation indicator */}
            <text x={WX} y={WY - TIRE_R - 32} textAnchor="middle" fill={lock > 0.5 ? '#FF6B6B' : '#56D364'} fontSize={24} fontWeight={900} fontFamily={MONO}>
              {lock > 0.5 ? 'TEKER: 0 DEVİR' : 'TEKER DÖNÜYOR'}
            </text>
          </g>

          {/* === BRAKE PEDAL + HYDRAULIC LINE + ABS MODULATOR === */}
          <g>
            <circle cx={pivot.x} cy={pivot.y} r={12} fill="#484F58" stroke="#E6EDF3" strokeWidth={2} />
            <line x1={pivot.x} y1={pivot.y} x2={pad.x} y2={pad.y} stroke="#C9D1D9" strokeWidth={12} strokeLinecap="round" />
            <rect
              x={pad.x - 46}
              y={pad.y - 12}
              width={92}
              height={30}
              rx={8}
              fill="#30363D"
              stroke={absOn > 0.5 ? '#F7C948' : '#8B949E'}
              strokeWidth={3}
              transform={`rotate(${-pedalAngle} ${pad.x} ${pad.y})`}
            />
            {absOn > 0.5 && (
              <g opacity={absOn * (1 - ease)}>
                <path d={`M ${pad.x - 70} ${pad.y - 20} l -14 8 l 14 8 l -14 8`} stroke="#F7C948" strokeWidth={3} fill="none" />
                <path d={`M ${pad.x + 70} ${pad.y - 20} l 14 8 l -14 8 l 14 8`} stroke="#F7C948" strokeWidth={3} fill="none" />
              </g>
            )}
            <text x={pivot.x} y={pivot.y - 34} textAnchor="middle" fill="#F7C948" fontSize={22} fontWeight={900} fontFamily={MONO}>
              FREN PEDALI
            </text>

            {/* ABS modulator block */}
            <rect x={70} y={598} width={210} height={108} rx={16} fill="rgba(22, 27, 34, 0.95)" stroke="#00E5FF" strokeWidth={3} />
            <text x={175} y={634} textAnchor="middle" fill="#00E5FF" fontSize={22} fontWeight={900} fontFamily={MONO}>
              ABS BEYNİ
            </text>
            {[0, 1, 2].map((i) => {
              const open = i === 1 ? valveOpen : absOn * (tri(ABS_HZ * tValve + i * 0.33) > 0 ? 1 : 0);
              return (
                <rect
                  key={i}
                  x={98 + i * 56}
                  y={652}
                  width={40}
                  height={36}
                  rx={6}
                  fill={lock > 0.5 ? '#FF3E4D' : open ? '#3FB950' : '#1F6FEB'}
                  opacity={0.9}
                />
              );
            })}

            {/* Hydraulic lines: pedal -> modulator -> caliper (thickness = pressure) */}
            <path d={`M ${pad.x} ${pad.y + 18} L ${pad.x} 598`} stroke="#FF9F43" strokeWidth={4 + 6 * pNow} fill="none" opacity={0.85} />
            <path
              d={`M 280 652 L 360 652 Q 400 652 400 612 L 400 ${cal.y + 40} Q 400 ${cal.y} ${cal.x - 60} ${cal.y}`}
              stroke={lock > 0.5 ? '#FF3E4D' : '#FF9F43'}
              strokeWidth={4 + 6 * pNow}
              fill="none"
              opacity={0.85}
            />
          </g>

          {/* === ABS WARNING LAMP (dashboard) === */}
          {lamp > 0.02 && (
            <g opacity={lamp} transform="translate(880, 110)">
              <circle cx={0} cy={0} r={62} fill="rgba(13, 17, 23, 0.95)" stroke="#F7C948" strokeWidth={4} />
              <path d="M -44 -30 A 52 52 0 0 0 -44 30" stroke="#F7C948" strokeWidth={5} fill="none" />
              <path d="M 44 -30 A 52 52 0 0 1 44 30" stroke="#F7C948" strokeWidth={5} fill="none" />
              <circle cx={0} cy={0} r={36} fill="none" stroke="#F7C948" strokeWidth={5} />
              <text x={0} y={10} textAnchor="middle" fill="#F7C948" fontSize={28} fontWeight={900} fontFamily={MONO}>
                ABS
              </text>
              <text x={0} y={98} textAnchor="middle" fill="#FF6B6B" fontSize={21} fontWeight={900} fontFamily={MONO}>
                UYARI LAMBASI
              </text>
            </g>
          )}
        </g>

        {/* === PRESSURE SCOPE (15 Hz release / re-apply saw) === */}
        <g>
          <rect x={scopeX} y={scopeY} width={scopeW} height={scopeH} rx={18} fill="rgba(13, 17, 23, 0.92)" stroke="rgba(0, 229, 255, 0.4)" strokeWidth={2} />
          <text x={scopeX + 22} y={scopeY + 32} fill="#8B949E" fontSize={21} fontWeight={800} fontFamily={MONO}>
            FREN BASINCI
          </text>
          <text x={scopeX + scopeW - 22} y={scopeY + 32} textAnchor="end" fill={lock > 0.5 ? '#FF6B6B' : '#56D364'} fontSize={21} fontWeight={900} fontFamily={MONO}>
            {lock > 0.5 ? 'SABİT %100 → KİLİT' : `BAS-BIRAK ${ABS_HZ}/SN`}
          </text>
          <polyline points={pts.join(' ')} fill="none" stroke={lock > 0.5 ? '#FF6B6B' : '#00E5FF'} strokeWidth={3} strokeLinejoin="round" />
        </g>

        {/* === COMPACT MOBILE TELEMETRY CARDS === */}
        <g transform="translate(0, 955)">
          <rect x={44} y={0} width={444} height={138} rx={20} fill="rgba(13, 17, 23, 0.92)" stroke={isLocked ? '#FF3E4D' : 'rgba(0, 229, 255, 0.45)'} strokeWidth={2.5} />
          <text x={72} y={42} fill="#8B949E" fontSize={22} fontWeight={800} fontFamily={MONO}>
            TEKER DURUMU
          </text>
          <text x={72} y={94} fill={wheelColor} fontSize={isLocked ? 30 : 32} fontWeight={900} fontFamily={MONO}>
            {wheelText}
          </text>

          <rect x={528} y={0} width={444} height={138} rx={20} fill="rgba(13, 17, 23, 0.92)" stroke={steerColor === '#FF6B6B' ? '#FF3E4D' : '#3FB950'} strokeWidth={2.5} />
          <text x={556} y={42} fill="#8B949E" fontSize={22} fontWeight={800} fontFamily={MONO}>
            DİREKSİYON
          </text>
          <text x={556} y={94} fill={steerColor} fontSize={32} fontWeight={900} fontFamily={MONO}>
            {steerText}
          </text>
        </g>
      </svg>
    </div>
  );
};
