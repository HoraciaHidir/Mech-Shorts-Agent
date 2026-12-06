import React from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {getLoopTailState, lerp, nearestCongruentAngle} from '../utils/loopTail';

interface ColdStartSceneProps {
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
const IDLE_OMEGA = 260; // deg/s
const DRIVE_OMEGA = 420; // deg/s

// Oil circuit polyline: pump outlet -> riser -> upper bearing
const OIL_PATH: Array<[number, number]> = [
  [574, 730],
  [640, 730],
  [640, 412],
];

function pointOnPath(d: number): [number, number] {
  let remaining = d;
  for (let i = 0; i < OIL_PATH.length - 1; i++) {
    const [x1, y1] = OIL_PATH[i];
    const [x2, y2] = OIL_PATH[i + 1];
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (remaining <= len) {
      const t = remaining / len;
      return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
    }
    remaining -= len;
  }
  return OIL_PATH[OIL_PATH.length - 1];
}
const OIL_LEN = 66 + 318;

/**
 * Custom Dark Matte Studio Cutaway (cold start):
 * cylinder bore with oil film on the wall -> rich cold-start fuel washes the film off ->
 * oil pump delivers oil to bearings in ~30 s while idling barely warms the engine ->
 * 30 s wait + gentle driving restores the film and heats the engine fastest.
 * 42-frame ease-in-out return to frame 0.
 */
export const ColdStartScene: React.FC<ColdStartSceneProps> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fFuel = sceneStart(episode, 'fuel_wash', 4.5, fps);
  const fPump = sceneStart(episode, 'oil_pump', 10.0, fps);
  const fWait = sceneStart(episode, 'decision', 19.0, fps);
  const fDrive = cueFrame(episode, 'gentle_drive', 24.0, fps);

  const evalStates = (f: number) => {
    const fuelFlow =
      f < fFuel ? 0 : f < fDrive ? ss(f, fFuel, fFuel + 20, 0, 1) : ss(f, fDrive, fDrive + 25, 1, 0);
    const wash = f < fDrive ? ss(f, fFuel, fPump + 60, 0, 1) : ss(f, fDrive, fDrive + 50, 1, 0);
    const film = 1 - 0.78 * wash;
    const oilFlow = f < fPump ? 0.25 : ss(f, fPump, fPump + 25, 0.25, 1);
    const timer = ss(f, fPump, fWait, 0, 1);
    const temp = f < fDrive ? 0.1 + 0.1 * ss(f, 0, fDrive, 0, 1) : ss(f, fDrive, fDrive + 150, 0.2, 0.85);
    const drive = ss(f, fDrive, fDrive + 30, 0, 1);
    const camZoom =
      f < fFuel
        ? 1.0
        : f < fPump
          ? ss(f, fFuel, fFuel + 22, 1.0, 1.04)
          : f < fWait
            ? ss(f, fPump, fPump + 22, 1.04, 1.02)
            : ss(f, fWait, fWait + 22, 1.02, 1.05);
    return {fuelFlow, wash, film, oilFlow, timer, temp, drive, camZoom};
  };

  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;

  let crankRaw = 0;
  for (let k = 0; k < sampleFrame; k++) {
    crankRaw += lerp(IDLE_OMEGA, DRIVE_OMEGA, evalStates(k).drive) / fps;
  }
  const ease = loopTail.isInTail ? loopTail.ease : 0;
  const crank = lerp(crankRaw, nearestCongruentAngle(crankRaw, 0, 360), ease);

  const s0 = evalStates(0);
  const sc = evalStates(sampleFrame);
  const mix = (a: number, b: number) => lerp(a, b, ease);
  const fuelFlow = mix(sc.fuelFlow, s0.fuelFlow);
  const wash = mix(sc.wash, s0.wash);
  const film = mix(sc.film, s0.film);
  const oilFlow = mix(sc.oilFlow, s0.oilFlow);
  const timer = mix(sc.timer, s0.timer);
  const temp = mix(sc.temp, s0.temp);
  const camScale = mix(sc.camZoom, s0.camZoom);

  const rawFlow = (sampleFrame / fps) * 1.3;
  const flowPhase = lerp(rawFlow, Math.round(rawFlow), ease);

  // Crank / piston kinematics
  const crankCx = 290;
  const crankCy = 640;
  const crankR = 36;
  const rodLen = 120;
  const rad = (crank * Math.PI) / 180;
  const pinX = crankCx + crankR * Math.sin(rad);
  const pinY = crankCy - crankR * Math.cos(rad);
  const pistonPinY = pinY - Math.sqrt(Math.max(0, rodLen * rodLen - (pinX - crankCx) ** 2));
  const pistonTop = pistonPinY - 35;

  const statusFrame = loopTail.isInTail && loopTail.ease >= 0.55 ? 0 : sampleFrame;
  const st = evalStates(statusFrame);
  const driving = statusFrame >= fDrive;
  const washed = st.film < 0.6;

  const filmW = 14 * film;
  const tempColor = temp < 0.35 ? '#58A6FF' : temp < 0.6 ? '#F7C948' : '#FF6B35';
  const tempLabel = temp < 0.35 ? 'SOĞUK' : temp < 0.6 ? 'ISINIYOR' : 'ISINDI';
  const timerSec = Math.round(30 * timer);
  const circ = 2 * Math.PI * 50;

  const statusLine = driving
    ? 'YAVAŞ SÜRÜŞ — HIZLI ISINMA'
    : washed
      ? 'RÖLANTİDE YAĞ FİLMİ İNCELİR'
      : 'RÖLANTİ — YAVAŞ ISINMA';
  const statusColor = driving ? '#56D364' : washed ? '#FF6B6B' : '#FF9F43';

  return (
    <div style={{position: 'absolute', top: 268, left: 32, width: 1016, height: 1165, pointerEvents: 'none'}}>
      <svg width={1016} height={1165} viewBox="0 0 1016 1165">
        <g transform={`translate(508, 540) scale(${camScale.toFixed(4)}) translate(-508, -540)`}>
          {/* === LEFT: CYLINDER, OIL FILM, PISTON, CRANK === */}
          <g>
            {/* cylinder walls + head */}
            <rect x={196} y={300} width={188} height={262} rx={10} fill="rgba(22, 27, 34, 0.94)" stroke="#8B949E" strokeWidth={3} />
            <rect x={230} y={330} width={120} height={232} fill="#0A0E14" />
            {/* combustion glow */}
            <rect x={230} y={330} width={120} height={Math.max(0, pistonTop - 330)} fill={`rgba(255, 140, 50, ${0.04 + 0.16 * st.fuelFlow})`} />
            {/* oil film on both walls */}
            <rect x={230} y={330} width={filmW} height={232} fill="#F7C948" opacity={0.9} />
            <rect x={350 - filmW} y={330} width={filmW} height={232} fill="#F7C948" opacity={0.9} />
            {/* injector */}
            <rect x={276} y={296} width={28} height={36} rx={5} fill={fuelFlow > 0.3 ? '#FF9F43' : '#6E7681'} stroke="#0D1117" strokeWidth={2} />
            {/* fuel droplets hitting walls */}
            {fuelFlow > 0.02 &&
              [0, 1, 2, 3, 4, 5].map((i) => {
                const p = (flowPhase * 1.5 + i / 6) % 1;
                const side = i % 2 === 0 ? -1 : 1;
                const x = 290 + side * (4 + p * 52);
                const y = 336 + p * 100;
                return <circle key={i} cx={x} cy={y} r={5} fill="#FF9F43" opacity={fuelFlow * (1 - p * 0.3)} />;
              })}
            {/* piston */}
            <rect x={232} y={pistonTop} width={116} height={70} rx={6} fill="#484F58" stroke="#E6EDF3" strokeWidth={2} />
            <line x1={232} y1={pistonTop + 16} x2={348} y2={pistonTop + 16} stroke="#F7C948" strokeWidth={3} />
            <line x1={232} y1={pistonTop + 28} x2={348} y2={pistonTop + 28} stroke="#F7C948" strokeWidth={3} />
            {/* crankcase + sump */}
            <rect x={140} y={562} width={300} height={198} rx={16} fill="rgba(22, 27, 34, 0.94)" stroke="#8B949E" strokeWidth={3} />
            <rect x={156} y={716} width={268} height={30} rx={8} fill="#F7C948" opacity={0.75} />
            <line x1={crankCx} y1={pistonPinY} x2={pinX} y2={pinY} stroke="#C9D1D9" strokeWidth={10} strokeLinecap="round" />
            <circle cx={crankCx} cy={crankCy} r={crankR + 10} fill="none" stroke="#484F58" strokeWidth={4} />
            <circle cx={pinX} cy={pinY} r={9} fill="#F7C948" />
            <circle cx={crankCx} cy={crankCy} r={8} fill="#E6EDF3" />

            <text x={300} y={272} textAnchor="middle" fill={washed ? '#FF6B6B' : '#F7C948'} fontSize={22} fontWeight={900} fontFamily={MONO}>
              {washed ? 'BENZİN YAĞI YIKAR!' : 'YAĞ FİLMİ KORUNUYOR'}
            </text>
            <text x={84} y={470} fill="#F7C948" fontSize={19} fontWeight={900} fontFamily={MONO}>
              YAĞ FİLMİ
            </text>
            <line x1={196} y1={464} x2={226} y2={464} stroke="#F7C948" strokeWidth={3} />
            <text x={290} y={790} textAnchor="middle" fill="#8B949E" fontSize={20} fontWeight={800} fontFamily={MONO}>
              YAĞ KARTERİ
            </text>
          </g>

          {/* === CENTER: PUMP, OIL CIRCUIT, TIMER === */}
          <g>
            <line x1={440} y1={730} x2={506} y2={730} stroke="#6E7681" strokeWidth={8} strokeLinecap="round" />
            <polyline points={OIL_PATH.map((p) => p.join(',')).join(' ')} fill="none" stroke="#6E7681" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" opacity={0.7} />
            {/* oil particles */}
            {[0, 1, 2, 3, 4, 5, 6].map((i) => {
              const d = ((flowPhase + i / 7) % 1) * OIL_LEN;
              const [x, y] = pointOnPath(d);
              return <circle key={i} cx={x} cy={y} r={6} fill="#F7C948" opacity={0.25 + 0.7 * oilFlow} />;
            })}
            {/* pump gear */}
            <circle cx={540} cy={730} r={36} fill="#22303C" stroke="#58A6FF" strokeWidth={3} />
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const a = ((crank + i * 60) * Math.PI) / 180;
              return (
                <line key={i} x1={540 + 12 * Math.cos(a)} y1={730 + 12 * Math.sin(a)} x2={540 + 34 * Math.cos(a)} y2={730 + 34 * Math.sin(a)} stroke="#58A6FF" strokeWidth={5} strokeLinecap="round" />
              );
            })}
            <circle cx={540} cy={730} r={7} fill="#0D1117" />
            <text x={540} y={792} textAnchor="middle" fill="#58A6FF" fontSize={20} fontWeight={900} fontFamily={MONO}>
              YAĞ POMPASI
            </text>
            {/* upper bearing */}
            <circle cx={640} cy={382} r={32} fill="#0D1117" stroke={oilFlow > 0.6 ? '#F7C948' : '#6E7681'} strokeWidth={4} />
            {[0, 1, 2].map((i) => {
              const a = ((crank + i * 120) * Math.PI) / 180;
              return (
                <line key={i} x1={640} y1={382} x2={640 + 24 * Math.cos(a)} y2={382 + 24 * Math.sin(a)} stroke="#C9D1D9" strokeWidth={6} strokeLinecap="round" />
              );
            })}
            <text x={640} y={336} textAnchor="middle" fill="#C9D1D9" fontSize={20} fontWeight={900} fontFamily={MONO}>
              YATAKLAR
            </text>
            {/* circulation timer ring */}
            <circle cx={530} cy={450} r={50} fill="rgba(13, 17, 23, 0.9)" stroke="#30363D" strokeWidth={9} />
            <circle
              cx={530}
              cy={480}
              r={50}
              fill="none"
              stroke="#56D364"
              strokeWidth={9}
              strokeLinecap="round"
              strokeDasharray={`${(circ * timer).toFixed(2)} ${circ.toFixed(2)}`}
              transform="rotate(-90 530 450)"
            />
            <text x={530} y={460} textAnchor="middle" fill="#E6EDF3" fontSize={32} fontWeight={900} fontFamily={MONO}>
              {timerSec}
            </text>
            <text x={530} y={534} textAnchor="middle" fill="#56D364" fontSize={19} fontWeight={900} fontFamily={MONO}>
              YAĞ DOLAŞIMI (SN)
            </text>
          </g>

          {/* === RIGHT: THERMOMETER === */}
          <g>
            <rect x={790} y={330} width={60} height={320} rx={30} fill="#0A0E14" stroke="#8B949E" strokeWidth={3} />
            <rect x={802} y={638 - 296 * temp} width={36} height={296 * temp + 0} rx={18} fill={tempColor} />
            <circle cx={820} cy={676} r={38} fill={tempColor} stroke="#0D1117" strokeWidth={3} />
            <text x={820} y={304} textAnchor="middle" fill="#C9D1D9" fontSize={21} fontWeight={900} fontFamily={MONO}>
              MOTOR ISISI
            </text>
            <text x={820} y={744} textAnchor="middle" fill={tempColor} fontSize={22} fontWeight={900} fontFamily={MONO}>
              {tempLabel}
            </text>
          </g>

          <text x={508} y={860} textAnchor="middle" fill={statusColor} fontSize={30} fontWeight={900} fontFamily={MONO}>
            {statusLine}
          </text>
        </g>

        {/* === COMPACT MOBILE TELEMETRY CARDS === */}
        <g transform="translate(0, 955)">
          <rect x={44} y={0} width={444} height={138} rx={20} fill="rgba(13, 17, 23, 0.92)" stroke={washed ? '#FF3E4D' : '#3FB950'} strokeWidth={2.5} />
          <text x={72} y={42} fill="#8B949E" fontSize={22} fontWeight={800} fontFamily={MONO}>
            SİLİNDİR YAĞ FİLMİ
          </text>
          <text x={72} y={96} fill={washed ? '#FF6B6B' : '#56D364'} fontSize={36} fontWeight={900} fontFamily={MONO}>
            {washed ? 'İNCELİYOR!' : 'KORUNUYOR'}
          </text>

          <rect x={528} y={0} width={444} height={138} rx={20} fill="rgba(13, 17, 23, 0.92)" stroke={driving ? '#3FB950' : '#FF9F43'} strokeWidth={2.5} />
          <text x={556} y={42} fill="#8B949E" fontSize={22} fontWeight={800} fontFamily={MONO}>
            ISINMA YÖNTEMİ
          </text>
          <text x={556} y={94} fill={driving ? '#56D364' : '#FF9F43'} fontSize={28} fontWeight={900} fontFamily={MONO}>
            {driving ? 'YAVAŞ SÜRÜŞ' : 'RÖLANTİ (YAVAŞ)'}
          </text>
        </g>
      </svg>
    </div>
  );
};
