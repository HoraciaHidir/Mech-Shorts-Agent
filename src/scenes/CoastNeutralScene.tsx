import React from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {getLoopTailState, lerp, nearestCongruentAngle} from '../utils/loopTail';

interface CoastNeutralSceneProps {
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

const GEAR_TEETH = 12;
const GEAR_PITCH_DEG = 360 / GEAR_TEETH;
const GEAR_R = 50;
const TOOTH_H = 9;
const IDLE_OMEGA = 200; // deg/s — engine idles on its own fuel
const DRIVEN_OMEGA = 540; // deg/s — engine spun by the wheels (in gear)
const WHEEL_OMEGA = 300; // deg/s — road wheel

function gearPath(cx: number, cy: number, angleDeg: number): string {
  const pts: string[] = [];
  const rOut = GEAR_R + TOOTH_H;
  const rIn = GEAR_R - TOOTH_H;
  for (let i = 0; i < GEAR_TEETH; i++) {
    const base = angleDeg + i * GEAR_PITCH_DEG;
    const seq: Array<[number, number]> = [
      [base - GEAR_PITCH_DEG * 0.5, rIn],
      [base - GEAR_PITCH_DEG * 0.22, rIn],
      [base - GEAR_PITCH_DEG * 0.14, rOut],
      [base + GEAR_PITCH_DEG * 0.14, rOut],
      [base + GEAR_PITCH_DEG * 0.22, rIn],
    ];
    for (const [a, r] of seq) {
      const rad = (a * Math.PI) / 180;
      pts.push(`${(cx + r * Math.cos(rad)).toFixed(2)} ${(cy + r * Math.sin(rad)).toFixed(2)}`);
    }
  }
  return `M ${pts.join(' L ')} Z`;
}

/**
 * Custom Dark Matte Studio Cutaway:
 * Road wheel + brake disc -> sliding gearbox gear (in gear / neutral) -> engine crank, piston & injector.
 * In gear: wheels spin the engine, ECU closes the injector (0 drops, DFCO).
 * Neutral: engine idles on its own fuel (~1 L/h) and engine braking disappears -> brake pads overheat.
 * 42-frame ease-in-out loop return to frame 0.
 */
export const CoastNeutralScene: React.FC<CoastNeutralSceneProps> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fGear = sceneStart(episode, 'in_gear_cut', 3.6, fps);
  const fCut = cueFrame(episode, 'injector_cut', 6.5, fps);
  const fNeutral = sceneStart(episode, 'neutral_idle', 12.0, fps);
  const fBrake = cueFrame(episode, 'brake_overheat', 20.0, fps);
  const fStay = cueFrame(episode, 'stay_in_gear', 22.5, fps);

  const evalStates = (f: number) => {
    const engage =
      f < fNeutral
        ? smoothStep(f, fGear, fGear + 18, 0, 1)
        : f < fStay
          ? smoothStep(f, fNeutral, fNeutral + 18, 1, 0)
          : smoothStep(f, fStay, fStay + 18, 0, 1);
    const spray =
      f < fNeutral
        ? smoothStep(f, fCut, fCut + 12, 1, 0)
        : f < fStay
          ? smoothStep(f, fNeutral + 10, fNeutral + 24, 0, 1)
          : smoothStep(f, fStay, fStay + 12, 1, 0);
    const brakeHeat = f < fStay ? smoothStep(f, fBrake, fBrake + 20, 0, 1) : smoothStep(f, fStay, fStay + 40, 1, 0);
    const camZoom =
      f < fGear
        ? 1.0
        : f < fNeutral
          ? smoothStep(f, fGear, fGear + 22, 1.0, 1.04)
          : f < fBrake
            ? smoothStep(f, fNeutral, fNeutral + 22, 1.04, 1.02)
            : f < fStay
              ? smoothStep(f, fBrake, fBrake + 20, 1.02, 1.05)
              : smoothStep(f, fStay, fStay + 22, 1.05, 1.03);
    return {engage, spray, brakeHeat, camZoom};
  };

  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  // Integrate the engine angular velocity so idle <-> driven transitions stay continuous.
  let crankFreeRaw = 0;
  for (let k = 0; k < sampleFrame; k++) {
    const e = evalStates(k).engage;
    crankFreeRaw += lerp(IDLE_OMEGA, DRIVEN_OMEGA, e) / fps;
  }
  const wheelRaw = (sampleFrame / fps) * WHEEL_OMEGA;
  const wheelGearRaw = -(sampleFrame / fps) * DRIVEN_OMEGA;

  const ease = loopTail.isInTail ? loopTail.ease : 0;
  const crankFree = lerp(crankFreeRaw, nearestCongruentAngle(crankFreeRaw, 0, 360), ease);
  const wheelTheta = lerp(wheelRaw, nearestCongruentAngle(wheelRaw, 0, 360), ease);
  const wheelGearAngle = lerp(wheelGearRaw, nearestCongruentAngle(wheelGearRaw, 0, 360), ease);

  const s0 = evalStates(0);
  const sCur = evalStates(sampleFrame);
  const engage = lerp(sCur.engage, s0.engage, ease);
  const spray = lerp(sCur.spray, s0.spray, ease);
  const brakeHeat = lerp(sCur.brakeHeat, s0.brakeHeat, ease);
  const camScale = lerp(sCur.camZoom, s0.camZoom, ease);

  // Synchroniser: when engaged, engine gear teeth lock into the wheel gear's tooth gaps.
  const meshTarget = -wheelGearAngle + GEAR_PITCH_DEG / 2;
  const crank = lerp(crankFree, nearestCongruentAngle(crankFree, meshTarget, GEAR_PITCH_DEG), engage);

  const rawFlow = (sampleFrame / fps) * 1.6;
  const flowPhase = lerp(rawFlow, Math.round(rawFlow), ease);

  // Geometry
  const engineGearCx = 505;
  const engineGearCy = 500;
  const wheelGearCy = engineGearCy + GEAR_R * 2 + (1 - engage) * 44;
  const wheelCx = 200;
  const wheelCy = 600;
  const crankCx = 770;
  const crankCy = 500;
  const crankR = 30;
  const rad = (crank * Math.PI) / 180;
  const pinX = crankCx + crankR * Math.sin(rad);
  const pinY = crankCy - crankR * Math.cos(rad);
  const rodLen = 120;
  const pistonPinY = pinY - Math.sqrt(Math.max(0, rodLen * rodLen - (pinX - crankCx) ** 2));
  const pistonTop = pistonPinY - 28;

  const statusFrame = loopTail.isInTail && loopTail.ease >= 0.55 ? 0 : sampleFrame;
  const st = evalStates(statusFrame);
  const inGear = st.engage > 0.5;
  const fuelOff = st.spray < 0.5;
  const brakeHot = st.brakeHeat > 0.4;

  const fuelText = fuelOff ? '0 DAMLA' : '~1 LİTRE/SAAT';
  const brakeText = inGear ? 'MOTOR FRENİ AKTİF' : brakeHot ? 'YOK — BALATA ISINIR' : 'MOTOR FRENİ YOK';
  const statusLine = inGear
    ? fuelOff
      ? 'TEKER MOTORU ÇEVİRİR → 0 YAKIT'
      : 'VİTESE GEÇİLİYOR'
    : 'MOTOR KENDİ YAKITIYLA DÖNER';
  const statusColor = inGear && fuelOff ? '#56D364' : '#FF6B6B';

  const heatColor = `rgb(${Math.round(72 + 183 * brakeHeat)}, ${Math.round(79 - 17 * brakeHeat)}, ${Math.round(88 - 26 * brakeHeat)})`;

  return (
    <div style={{position: 'absolute', top: 268, left: 32, width: 1016, height: 1165, pointerEvents: 'none'}}>
      <svg width={1016} height={1165} viewBox="0 0 1016 1165">
        <defs>
          <radialGradient id="brakeGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={`rgba(255, 90, 40, ${0.75 * brakeHeat})`} />
            <stop offset="100%" stopColor="rgba(255, 60, 40, 0)" />
          </radialGradient>
          <linearGradient id="sprayGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(247, 201, 72, 0.95)" />
            <stop offset="100%" stopColor="rgba(247, 201, 72, 0)" />
          </linearGradient>
        </defs>

        <g transform={`translate(508, 520) scale(${camScale.toFixed(4)}) translate(-508, -520)`}>
          {/* === LEFT: ROAD WHEEL + BRAKE DISC === */}
          <g>
            <circle cx={wheelCx} cy={wheelCy} r={150} fill="url(#brakeGlow)" />
            <circle cx={wheelCx} cy={wheelCy} r={118} fill="#11161D" stroke="#30363D" strokeWidth={22} />
            <circle cx={wheelCx} cy={wheelCy} r={92} fill="none" stroke="#8B949E" strokeWidth={3} />
            {/* Brake disc */}
            <circle cx={wheelCx} cy={wheelCy} r={68} fill={heatColor} opacity={0.9} stroke="#E6EDF3" strokeWidth={2} />
            {[0, 1, 2, 3, 4].map((i) => {
              const a = ((wheelTheta + i * 72) * Math.PI) / 180;
              return (
                <line
                  key={i}
                  x1={wheelCx + 22 * Math.cos(a)}
                  y1={wheelCy + 22 * Math.sin(a)}
                  x2={wheelCx + 90 * Math.cos(a)}
                  y2={wheelCy + 90 * Math.sin(a)}
                  stroke="#C9D1D9"
                  strokeWidth={9}
                  strokeLinecap="round"
                />
              );
            })}
            <circle cx={wheelCx} cy={wheelCy} r={20} fill="#0D1117" stroke="#E6EDF3" strokeWidth={3} />
            {/* Caliper */}
            <rect
              x={wheelCx - 26}
              y={wheelCy - 84}
              width={52}
              height={34}
              rx={8}
              fill={brakeHeat > 0.3 ? '#FF3E4D' : '#F7C948'}
              stroke="#0D1117"
              strokeWidth={2}
            />
            <text x={wheelCx} y={448} textAnchor="middle" fill="#C9D1D9" fontSize={22} fontWeight={900} fontFamily="ui-monospace, monospace">
              TEKERLEK
            </text>
            <text
              x={wheelCx}
              y={766}
              textAnchor="middle"
              fill={brakeHeat > 0.3 ? '#FF6B6B' : '#8B949E'}
              fontSize={21}
              fontWeight={900}
              fontFamily="ui-monospace, monospace"
            >
              {brakeHeat > 0.3 ? 'BALATA ISINIR!' : 'FREN DİSKİ'}
            </text>
          </g>

          {/* Drive shaft wheel -> sliding gearbox gear */}
          <line x1={wheelCx} y1={wheelCy} x2={engineGearCx} y2={wheelGearCy} stroke="#484F58" strokeWidth={14} strokeLinecap="round" />

          {/* === CENTER: GEARBOX (IN GEAR vs NEUTRAL) === */}
          <g>
            <rect x={418} y={428} width={174} height={292} rx={18} fill="rgba(22, 27, 34, 0.55)" stroke={inGear ? '#3FB950' : '#FF6B35'} strokeWidth={3} strokeDasharray="10 6" />
            <path d={gearPath(engineGearCx, engineGearCy, crank)} fill="#2D333B" stroke="#E6EDF3" strokeWidth={2.5} />
            <circle cx={engineGearCx} cy={engineGearCy} r={12} fill="#0D1117" stroke="#F7C948" strokeWidth={3} />
            <path d={gearPath(engineGearCx, wheelGearCy, wheelGearAngle)} fill="#22303C" stroke="#58A6FF" strokeWidth={2.5} />
            <circle cx={engineGearCx} cy={wheelGearCy} r={12} fill="#0D1117" stroke="#58A6FF" strokeWidth={3} />
            <text x={engineGearCx} y={406} textAnchor="middle" fill={inGear ? '#56D364' : '#FF9F43'} fontSize={24} fontWeight={900} fontFamily="ui-monospace, monospace">
              {inGear ? 'VİTESTE' : 'BOŞTA (N)'}
            </text>
            <text x={engineGearCx} y={754} textAnchor="middle" fill="#8B949E" fontSize={20} fontWeight={800} fontFamily="ui-monospace, monospace">
              {inGear ? 'DİŞLİLER KAVRADI' : 'BAĞLANTI KOPUK'}
            </text>
          </g>

          {/* Engine shaft gear -> crank */}
          <line x1={engineGearCx} y1={engineGearCy} x2={crankCx} y2={crankCy} stroke="#6E7681" strokeWidth={12} strokeLinecap="round" />

          {/* === RIGHT: ENGINE CYLINDER, PISTON, INJECTOR === */}
          <g>
            {/* Crankcase */}
            <rect x={680} y={445} width={180} height={115} rx={16} fill="rgba(22, 27, 34, 0.94)" stroke="#8B949E" strokeWidth={3} />
            {/* Cylinder bore */}
            <rect x={712} y={282} width={116} height={190} fill="#0A0E14" stroke="#8B949E" strokeWidth={3} />
            {/* Combustion glow only while fuel is injected */}
            <rect x={715} y={285} width={110} height={Math.max(0, pistonTop - 285)} fill={`rgba(255, 140, 50, ${0.08 + 0.35 * spray})`} />
            {/* Piston */}
            <rect x={718} y={pistonTop} width={104} height={56} rx={6} fill="#484F58" stroke="#E6EDF3" strokeWidth={2} />
            <line x1={718} y1={pistonTop + 14} x2={822} y2={pistonTop + 14} stroke="#F7C948" strokeWidth={3} />
            {/* Connecting rod + crank */}
            <line x1={crankCx} y1={pistonPinY} x2={pinX} y2={pinY} stroke="#C9D1D9" strokeWidth={10} strokeLinecap="round" />
            <circle cx={crankCx} cy={crankCy} r={crankR + 10} fill="none" stroke="#484F58" strokeWidth={4} />
            <circle cx={pinX} cy={pinY} r={9} fill="#F7C948" />
            <circle cx={crankCx} cy={crankCy} r={8} fill="#E6EDF3" />

            {/* Injector body */}
            <rect x={756} y={238} width={28} height={50} rx={5} fill={spray > 0.5 ? '#F7C948' : '#3FB950'} stroke="#0D1117" strokeWidth={2} />
            {/* Fuel feed line */}
            <path d="M 784 252 L 905 252 L 905 200" stroke="#F7C948" strokeWidth={6} fill="none" opacity={0.35 + 0.65 * spray} />
            {spray > 0.05 &&
              [0, 1, 2, 3].map((i) => {
                const p = (flowPhase + i * 0.25) % 1;
                const y = 200 + p * 52;
                const onRiser = y <= 252;
                return onRiser ? <circle key={`f${i}`} cx={905} cy={y} r={5} fill="#FFD866" opacity={spray} /> : null;
              })}
            {/* Spray cone */}
            {spray > 0.02 && (
              <g opacity={spray}>
                <path d="M 770 290 L 742 350 L 798 350 Z" fill="url(#sprayGrad)" />
                {[0, 1, 2, 3, 4, 5].map((i) => {
                  const p = (flowPhase * 2 + i / 6) % 1;
                  const spread = (i % 3) - 1;
                  return <circle key={i} cx={770 + spread * p * 26} cy={292 + p * 52} r={3.5} fill="#FFD866" opacity={1 - p * 0.6} />;
                })}
              </g>
            )}
            {spray <= 0.02 && (
              <g>
                <line x1={738} y1={300} x2={802} y2={336} stroke="#56D364" strokeWidth={5} strokeLinecap="round" />
                <line x1={802} y1={300} x2={738} y2={336} stroke="#56D364" strokeWidth={5} strokeLinecap="round" />
              </g>
            )}
            <text x={770} y={216} textAnchor="middle" fill={spray > 0.5 ? '#F7C948' : '#56D364'} fontSize={22} fontWeight={900} fontFamily="ui-monospace, monospace">
              {spray > 0.5 ? 'ENJEKTÖR AÇIK' : 'ENJEKTÖR KAPALI'}
            </text>
            <text x={770} y={600} textAnchor="middle" fill="#C9D1D9" fontSize={22} fontWeight={900} fontFamily="ui-monospace, monospace">
              MOTOR
            </text>
          </g>

          {/* Status line */}
          <text x={508} y={840} textAnchor="middle" fill={statusColor} fontSize={30} fontWeight={900} fontFamily="ui-monospace, monospace">
            {statusLine}
          </text>
        </g>

        {/* === COMPACT MOBILE TELEMETRY CARDS === */}
        <g transform="translate(0, 955)">
          <rect x={44} y={0} width={444} height={138} rx={20} fill="rgba(13, 17, 23, 0.92)" stroke={fuelOff ? '#3FB950' : '#FF3E4D'} strokeWidth={2.5} />
          <text x={72} y={42} fill="#8B949E" fontSize={22} fontWeight={800} fontFamily="ui-monospace, monospace">
            YAKIT TÜKETİMİ
          </text>
          <text x={72} y={96} fill={fuelOff ? '#56D364' : '#FF6B6B'} fontSize={36} fontWeight={900} fontFamily="ui-monospace, monospace">
            {fuelText}
          </text>

          <rect x={528} y={0} width={444} height={138} rx={20} fill="rgba(13, 17, 23, 0.92)" stroke={inGear ? '#3FB950' : '#FF3E4D'} strokeWidth={2.5} />
          <text x={556} y={42} fill="#8B949E" fontSize={22} fontWeight={800} fontFamily="ui-monospace, monospace">
            MOTOR FRENİ
          </text>
          <text x={556} y={94} fill={inGear ? '#56D364' : '#FF6B6B'} fontSize={28} fontWeight={900} fontFamily="ui-monospace, monospace">
            {brakeText}
          </text>
        </g>
      </svg>
    </div>
  );
};
