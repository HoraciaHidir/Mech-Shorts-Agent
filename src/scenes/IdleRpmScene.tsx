import React, {useMemo} from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {getLoopTailState, lerp, nearestCongruentAngle} from '../utils/loopTail';

interface IdleRpmSceneProps {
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

function integrateAngle(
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
 * Custom Dark Matte Studio Cutaway:
 * Electronic throttle hairline crack -> airflow -> analytical slider-crank engine (13 rev/s)
 * -> V-belt driven alternator & oil pump -> <600 RPM stall shudder warning -> 42-frame loop return.
 */
export const IdleRpmScene: React.FC<IdleRpmSceneProps> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fThrottle = sceneStart(episode, 'throttle_minimum', 4.4, fps);
  const fCrank13 = sceneStart(episode, 'crank_13_rps', 9.2, fps);
  const fWarn = cueFrame(episode, 'idle_drop_warning', 19.5, fps);
  const fEndWarn = cueFrame(episode, 'idle_recovery_end', 24.5, fps);

  const speedKeyframes = useMemo(
    () => [
      {frame: 0, degPerSec: 460},
      {frame: fCrank13, degPerSec: 580},
      {frame: fWarn, degPerSec: 260},
      {frame: fEndWarn, degPerSec: 420},
    ],
    [fCrank13, fWarn, fEndWarn],
  );

  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;
  const rawTheta = integrateAngle(sampleFrame, fps, speedKeyframes);
  const theta = loopTail.isInTail
    ? lerp(rawTheta, nearestCongruentAngle(rawTheta, 0, 360), loopTail.ease)
    : rawTheta;

  const evalStates = (f: number) => {
    const throttleAngleDeg = f < fThrottle ? 6 : f < fWarn ? 8.5 : smoothStep(f, fWarn, fWarn + 18, 8.5, 1.5);
    const auxHealth = f < fWarn ? 1.0 : smoothStep(f, fWarn, fWarn + 20, 1.0, 0.25);
    const stallWarning = f < fWarn ? 0.0 : smoothStep(f, fWarn, fWarn + 16, 0.0, 1.0);
    const camZoom =
      f < fThrottle
        ? 1.0
        : f < fCrank13
          ? smoothStep(f, fThrottle, fThrottle + 20, 1.0, 1.05)
          : f < fWarn
            ? smoothStep(f, fCrank13, fCrank13 + 20, 1.05, 1.02)
            : smoothStep(f, fWarn, fWarn + 20, 1.02, 1.05);
    return {throttleAngleDeg, auxHealth, stallWarning, camZoom};
  };

  const s0 = evalStates(0);
  const sCur = evalStates(sampleFrame);

  const throttleAngle = loopTail.isInTail ? lerp(sCur.throttleAngleDeg, s0.throttleAngleDeg, loopTail.ease) : sCur.throttleAngleDeg;
  const auxHealth = loopTail.isInTail ? lerp(sCur.auxHealth, s0.auxHealth, loopTail.ease) : sCur.auxHealth;
  const stallWarning = loopTail.isInTail ? lerp(sCur.stallWarning, s0.stallWarning, loopTail.ease) : sCur.stallWarning;
  const camScale = loopTail.isInTail ? lerp(sCur.camZoom, s0.camZoom, loopTail.ease) : sCur.camZoom;

  const rawFlow = (sampleFrame / fps) * 1.8;
  const flowPhase = loopTail.isInTail ? lerp(rawFlow, Math.round(rawFlow), loopTail.ease) : rawFlow;

  const chatter = stallWarning > 0.25 && !loopTail.isInTail ? Math.sin(frame * 1.9) * 2.8 * stallWarning : 0;

  // Slider-Crank Kinematics (coupled 1:1 to `theta`)
  const crankX = 485 + chatter;
  const crankY = 665;
  const rCrank = 58;
  const rodLen = 158;
  const rad = (theta * Math.PI) / 180;
  const pinX = crankX + rCrank * Math.sin(rad);
  const pinY = crankY - rCrank * Math.cos(rad);
  const pistonPinY = pinY - Math.sqrt(Math.max(100, rodLen * rodLen - Math.pow(pinX - crankX, 2)));
  const pistonHeight = 64;
  const tdcFlash = Math.pow(Math.max(0, Math.cos(rad)), 10);

  // Auxiliary pulleys driven 2:1 via V-belt (2 * theta mod 360 == 0 at frame 0 & loop end!)
  const altX = 795;
  const altY = 485;
  const pumpX = 795;
  const pumpY = 715;
  const beltDashOffset = -((theta % 360) / 360) * 60;

  // Throttle housing coordinates (left)
  const thX = 195;
  const thY = 395;

  const statusFrame = loopTail.isInTail && loopTail.ease >= 0.55 ? 0 : sampleFrame;
  const isRisk = statusFrame >= fWarn;
  const rpmLabel = isRisk ? '540 RPM (TİTREŞİM!)' : statusFrame >= fCrank13 ? '800 RPM • 13 TUR/SN' : '800 RPM SABİT';
  const auxLabel = isRisk ? 'BASINÇ & ŞARJ DÜŞTÜ!' : 'YAĞ & ŞARJ AKTİF';

  return (
    <div style={{position: 'absolute', top: 268, left: 32, width: 1016, height: 1165, pointerEvents: 'none'}}>
      <svg width={1016} height={1165} viewBox="0 0 1016 1165">
        <defs>
          <linearGradient id="pistonAlloy" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#484F58" />
            <stop offset="40%" stopColor="#E6EDF3" />
            <stop offset="100%" stopColor="#30363D" />
          </linearGradient>
          <radialGradient id="sparkFlash" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={`rgba(247, 201, 72, ${0.85 * tdcFlash})`} />
            <stop offset="60%" stopColor={`rgba(0, 229, 255, ${0.45 * tdcFlash})`} />
            <stop offset="100%" stopColor="rgba(0, 229, 255, 0)" />
          </radialGradient>
        </defs>

        <g transform={`translate(508, 520) scale(${camScale.toFixed(4)}) translate(-508, -520)`}>
          {/* === LEFT: THROTTLE BODY & MICRO AIR LEAK === */}
          <g>
            <rect x={84} y={thY - 62} width={224} height={124} rx={16} fill="rgba(22, 27, 34, 0.94)" stroke="#00E5FF" strokeWidth={3} />
            <rect x={90} y={thY - 46} width={212} height={92} fill="#0A0E14" />
            {/* Air streaks sneaking past butterfly plate */}
            {[0, 1, 2].map((i) => {
              const p = (flowPhase + i * 0.33) % 1;
              return (
                <g key={i} opacity={0.45 + 0.5 * auxHealth}>
                  <path
                    d={`M ${96 + p * 175} ${thY - 32} L ${126 + p * 175} ${thY - 32}`}
                    stroke="#00E5FF"
                    strokeWidth={3.5}
                    strokeLinecap="round"
                  />
                  <path
                    d={`M ${96 + p * 175} ${thY + 32} L ${126 + p * 175} ${thY + 32}`}
                    stroke="#00E5FF"
                    strokeWidth={3.5}
                    strokeLinecap="round"
                  />
                </g>
              );
            })}
            {/* Intake pipe linking throttle to cylinder head */}
            <path
              d={`M 308 ${thY - 36} L 402 ${thY - 36} L 402 418 L 308 418 Z`}
              fill="rgba(16, 29, 44, 0.72)"
              stroke="rgba(0, 229, 255, 0.45)"
              strokeWidth={2.5}
            />
            {/* Butterfly throttle valve tilted open only a hairline crack */}
            <g transform={`translate(${thX}, ${thY}) rotate(${(90 - throttleAngle).toFixed(2)})`}>
              <rect x={-42} y={-5} width={84} height={10} rx={5} fill="#F7C948" stroke="#FFF8DC" strokeWidth={1.5} />
              <circle cx={0} cy={0} r={9} fill="#1E293B" stroke="#F7C948" strokeWidth={2.5} />
            </g>
            <text x={thX} y={thY - 82} textAnchor="middle" fill="#00E5FF" fontSize={23} fontWeight={900} fontFamily="ui-monospace, monospace">
              GAZ KELEBEĞİ
            </text>
            <text x={thX} y={thY + 94} textAnchor="middle" fill="#F7C948" fontSize={21} fontWeight={800} fontFamily="ui-monospace, monospace">
              MİNİMUM HAVA (%4)
            </text>
          </g>

          {/* === CENTER: CYLINDER CUTAWAY & SLIDER-CRANK MECHANISM === */}
          <g>
            {/* Engine cylinder block */}
            <rect x={402} y={325} width={166} height={240} rx={12} fill="rgba(22, 27, 34, 0.94)" stroke="#484F58" strokeWidth={3} />
            <rect x={418} y={340} width={134} height={222} fill="#0A0E14" />

            {/* Combustion chamber glow at top dead center */}
            <ellipse cx={crankX} cy={386} rx={64} ry={40} fill="url(#sparkFlash)" />
            {/* Spark plug */}
            <rect x={crankX - 8} y={306} width={16} height={36} rx={3} fill="#E6EDF3" />
            <circle cx={crankX} cy={346} r={5 + tdcFlash * 6} fill="#F7C948" opacity={0.4 + 0.6 * tdcFlash} />

            {/* Crankcase circle */}
            <circle cx={crankX} cy={crankY} r={106} fill="rgba(22, 27, 34, 0.95)" stroke={stallWarning > 0.4 ? '#FF3E4D' : '#58A6FF'} strokeWidth={3} />
            <circle cx={crankX} cy={crankY} r={92} fill="#0A0E14" />

            {/* Rotating crankshaft counterweight coupled by `rad` */}
            <g transform={`translate(${crankX}, ${crankY}) rotate(${theta.toFixed(2)})`}>
              <path
                d="M -40 16 A 56 56 0 1 0 40 16 L 16 -64 L -16 -64 Z"
                fill="#30363D"
                stroke="#8B949E"
                strokeWidth={2}
              />
              <circle cx={0} cy={0} r={22} fill="#1E293B" stroke="#00E5FF" strokeWidth={3} />
              <circle cx={0} cy={-rCrank} r={11} fill="#F7C948" stroke="#0D1117" strokeWidth={2} />
            </g>

            {/* Connecting rod linking crankpin cleanly to piston wrist pin (0 px gap) */}
            <line x1={pinX} y1={pinY} x2={crankX} y2={pistonPinY} stroke="#8B949E" strokeWidth={16} strokeLinecap="round" />
            <line x1={pinX} y1={pinY} x2={crankX} y2={pistonPinY} stroke="#E6EDF3" strokeWidth={6} strokeLinecap="round" />

            {/* Piston body + rings */}
            <rect
              x={crankX - 58}
              y={pistonPinY - 34}
              width={116}
              height={pistonHeight}
              rx={8}
              fill="url(#pistonAlloy)"
              stroke="#E6EDF3"
              strokeWidth={1.8}
            />
            <line x1={crankX - 58} y1={pistonPinY - 22} x2={crankX + 58} y2={pistonPinY - 22} stroke="#F7C948" strokeWidth={3} />
            <line x1={crankX - 58} y1={pistonPinY - 12} x2={crankX + 58} y2={pistonPinY - 12} stroke="#00E5FF" strokeWidth={2.5} />
            <circle cx={crankX} cy={pistonPinY} r={10} fill="#1E293B" stroke="#E6EDF3" strokeWidth={2.5} />
            <circle cx={pinX} cy={pinY} r={8} fill="#F7C948" />

            <text x={crankX} y={290} textAnchor="middle" fill="#E6EDF3" fontSize={23} fontWeight={900} fontFamily="ui-monospace, monospace">
              KRANK & PİSTON
            </text>
            <text x={crankX} y={808} textAnchor="middle" fill={stallWarning > 0.4 ? '#FF6B6B' : '#56D364'} fontSize={23} fontWeight={900} fontFamily="ui-monospace, monospace">
              {stallWarning > 0.4 ? 'DEVİR DÜŞÜYOR!' : '13 TUR / SANİYE'}
            </text>
          </g>

          {/* === RIGHT: SERPENTINE V-BELT DRIVING ALTERNATOR & OIL PUMP === */}
          <g>
            {/* Belt loop tangent lines wrapping crank -> alternator -> oil pump */}
            <path
              d={`M ${crankX} ${crankY - 76} L ${altX} ${altY - 54} A 54 54 0 0 1 ${altX + 54} ${altY} L ${pumpX + 54} ${pumpY} A 54 54 0 0 1 ${pumpX} ${pumpY + 54} L ${crankX} ${crankY + 76} Z`}
              fill="none"
              stroke={stallWarning > 0.4 ? '#FF3E4D' : '#3FB950'}
              strokeWidth={7}
              strokeDasharray="18 12"
              strokeDashoffset={beltDashOffset}
            />

            {/* Crank drive pulley */}
            <circle cx={crankX} cy={crankY} r={74} fill="none" stroke="rgba(63, 185, 80, 0.35)" strokeWidth={3} />

            {/* Alternator pulley (rotates at 2 * theta cleanly) */}
            <g transform={`translate(${altX}, ${altY}) rotate(${(theta * 2).toFixed(2)})`}>
              <circle cx={0} cy={0} r={54} fill="#161B22" stroke={stallWarning > 0.4 ? '#FF3E4D' : '#00E5FF'} strokeWidth={3.5} />
              {[0, 60, 120, 180, 240, 300].map((a) => (
                <line
                  key={a}
                  x1={0}
                  y1={0}
                  x2={44 * Math.cos((a * Math.PI) / 180)}
                  y2={44 * Math.sin((a * Math.PI) / 180)}
                  stroke="#58A6FF"
                  strokeWidth={4}
                  strokeLinecap="round"
                />
              ))}
              <circle cx={0} cy={0} r={14} fill="#0D1117" stroke="#00E5FF" strokeWidth={2.5} />
              <circle cx={32} cy={0} r={4.5} fill="#F0F6FC" />
            </g>
            <text x={altX} y={altY - 74} textAnchor="middle" fill="#00E5FF" fontSize={22} fontWeight={900} fontFamily="ui-monospace, monospace">
              ALTERNATÖR (ŞARJ)
            </text>

            {/* Oil pump pulley (rotates at 2 * theta cleanly) */}
            <g transform={`translate(${pumpX}, ${pumpY}) rotate(${(theta * 2).toFixed(2)})`}>
              <circle cx={0} cy={0} r={54} fill="#161B22" stroke={stallWarning > 0.4 ? '#FF3E4D' : '#F7C948'} strokeWidth={3.5} />
              {[0, 72, 144, 216, 288].map((a) => (
                <line
                  key={a}
                  x1={0}
                  y1={0}
                  x2={42 * Math.cos((a * Math.PI) / 180)}
                  y2={42 * Math.sin((a * Math.PI) / 180)}
                  stroke="#F7C948"
                  strokeWidth={5}
                  strokeLinecap="round"
                />
              ))}
              <circle cx={0} cy={0} r={14} fill="#0D1117" stroke="#F7C948" strokeWidth={2.5} />
              <circle cx={32} cy={0} r={4.5} fill="#FFF8DC" />
            </g>
            <text x={pumpX} y={pumpY + 86} textAnchor="middle" fill="#F7C948" fontSize={22} fontWeight={900} fontFamily="ui-monospace, monospace">
              YAĞ POMPASI
            </text>
          </g>
        </g>

        {/* === COMPACT MOBILE TELEMETRY CARDS === */}
        <g transform="translate(0, 955)">
          <rect
            x={44}
            y={0}
            width={444}
            height={138}
            rx={20}
            fill="rgba(13, 17, 23, 0.92)"
            stroke={isRisk ? '#FF3E4D' : 'rgba(0, 229, 255, 0.45)'}
            strokeWidth={2.5}
          />
          <text x={72} y={42} fill="#8B949E" fontSize={22} fontWeight={800} fontFamily="ui-monospace, monospace">
            KRANK DEVİR HIZI
          </text>
          <text x={72} y={94} fill={isRisk ? '#FF6B6B' : '#00E5FF'} fontSize={32} fontWeight={900} fontFamily="ui-monospace, monospace">
            {rpmLabel}
          </text>

          <rect
            x={528}
            y={0}
            width={444}
            height={138}
            rx={20}
            fill="rgba(13, 17, 23, 0.92)"
            stroke={isRisk ? '#FF3E4D' : '#3FB950'}
            strokeWidth={2.5}
          />
          <text x={556} y={42} fill="#8B949E" fontSize={22} fontWeight={800} fontFamily="ui-monospace, monospace">
            YARDIMCI SİSTEMLER
          </text>
          <text x={556} y={94} fill={isRisk ? '#FF6B6B' : '#56D364'} fontSize={31} fontWeight={900} fontFamily="ui-monospace, monospace">
            {auxLabel}
          </text>
        </g>
      </svg>
    </div>
  );
};
