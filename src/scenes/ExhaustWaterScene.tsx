import React, {useMemo} from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {getLoopTailState, lerp, nearestCongruentAngle} from '../utils/loopTail';

interface ExhaustWaterSceneProps {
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

/**
 * Custom Dark Matte Studio Cutaway:
 * Combustion reaction (1L Fuel -> 1L Water Vapor) -> Cold exhaust muffler (<60C condensation)
 * -> Clear water droplets dripping from tailpipe vs Hot white coolant gasket smoke warning -> 42-frame loop return.
 */
export const ExhaustWaterScene: React.FC<ExhaustWaterSceneProps> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fChem = sceneStart(episode, 'chemical_water', 4.0, fps);
  const fCondense = sceneStart(episode, 'cold_pipe_condense', 9.0, fps);
  const fDanger = cueFrame(episode, 'white_smoke_danger', 19.5, fps);
  const fEnd = cueFrame(episode, 'exhaust_clear_end', 24.5, fps);

  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;
  const rawTheta = (sampleFrame / fps) * 320;
  const theta = loopTail.isInTail ? lerp(rawTheta, nearestCongruentAngle(rawTheta, 0, 360), loopTail.ease) : rawTheta;

  const evalStates = (f: number) => {
    const condensationIntensity = f < fChem ? 0.65 : f < fDanger ? smoothStep(f, fChem, fCondense + 25, 0.65, 1.0) : smoothStep(f, fDanger, fDanger + 25, 1.0, 0.25);
    const whiteSmokeDanger = f < fDanger ? 0.0 : smoothStep(f, fDanger, Math.min(fEnd, fDanger + 22), 0.0, 1.0);
    const camZoom =
      f < fChem
        ? 1.0
        : f < fCondense
          ? smoothStep(f, fChem, fChem + 22, 1.0, 1.05)
          : f < fDanger
            ? smoothStep(f, fCondense, fCondense + 22, 1.05, 1.02)
            : smoothStep(f, fDanger, fDanger + 20, 1.02, 1.05);
    return {condensationIntensity, whiteSmokeDanger, camZoom};
  };

  const s0 = evalStates(0);
  const sCur = evalStates(sampleFrame);

  const condensation = loopTail.isInTail ? lerp(sCur.condensationIntensity, s0.condensationIntensity, loopTail.ease) : sCur.condensationIntensity;
  const whiteSmoke = loopTail.isInTail ? lerp(sCur.whiteSmokeDanger, s0.whiteSmokeDanger, loopTail.ease) : sCur.whiteSmokeDanger;
  const camScale = loopTail.isInTail ? lerp(sCur.camZoom, s0.camZoom, loopTail.ease) : sCur.camZoom;

  const rawFlow = (sampleFrame / fps) * 1.45;
  const flowPhase = loopTail.isInTail ? lerp(rawFlow, Math.round(rawFlow), loopTail.ease) : rawFlow;

  const firePulse = Math.pow(Math.max(0, Math.cos((theta * Math.PI) / 180)), 4);

  const droplets = useMemo(
    () => [
      {offset: 0.0, x: 868},
      {offset: 0.35, x: 882},
      {offset: 0.7, x: 874},
    ],
    [],
  );

  const statusFrame = loopTail.isInTail && loopTail.ease >= 0.55 ? 0 : sampleFrame;
  const isDanger = statusFrame >= fDanger;
  const exhaustStateText = isDanger ? 'YOĞUN BEYAZ DUMAN!' : 'BERRAK SU BUHARI';
  const verdictText = isDanger ? 'CONTA SIZINTISI RİSKİ' : 'NORMAL YOĞUŞMA (1L/1L)';

  return (
    <div style={{position: 'absolute', top: 268, left: 32, width: 1016, height: 1165, pointerEvents: 'none'}}>
      <svg width={1016} height={1165} viewBox="0 0 1016 1165">
        <defs>
          <linearGradient id="pipeThermal" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FF6B35" />
            <stop offset="40%" stopColor="#58A6FF" />
            <stop offset="100%" stopColor="#00E5FF" />
          </linearGradient>
          <radialGradient id="combGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={`rgba(255, 166, 43, ${0.4 + firePulse * 0.55})`} />
            <stop offset="70%" stopColor={`rgba(255, 107, 53, ${0.15 + firePulse * 0.35})`} />
            <stop offset="100%" stopColor="rgba(255, 107, 53, 0)" />
          </radialGradient>
        </defs>

        <g transform={`translate(508, 530) scale(${camScale.toFixed(4)}) translate(-508, -530)`}>
          {/* === LEFT: COMBUSTION CHAMBER PRODUCING 1L FUEL -> 1L H2O VAPOR === */}
          <g>
            <rect x={58} y={355} width={190} height={310} rx={18} fill="rgba(22, 27, 34, 0.94)" stroke={isDanger ? '#FF3E4D' : '#FF6B35'} strokeWidth={3} />
            <rect x={76} y={374} width={154} height={240} fill="#0A0E14" rx={8} />
            <ellipse cx={153} cy={435} rx={68} ry={48} fill="url(#combGlow)" />
            {/* Oscillating schematic piston synchronized by theta */}
            {(() => {
              const pY = 490 + 36 * Math.cos((theta * Math.PI) / 180);
              return (
                <g>
                  <rect x={92} y={pY} width={122} height={58} rx={8} fill="#484F58" stroke="#E6EDF3" strokeWidth={2} />
                  <line x1={92} y1={pY + 14} x2={214} y2={pY + 14} stroke="#F7C948" strokeWidth={3} />
                </g>
              );
            })()}
            {/* Coolant leak alert line during gasket danger */}
            {whiteSmoke > 0.1 && (
              <g opacity={whiteSmoke}>
                <path d="M 80 398 Q 108 418 134 402" stroke="#E2E8F0" strokeWidth={5} fill="none" strokeDasharray="6 6" />
                <text x={165} y={336} textAnchor="middle" fill="#FF6B6B" fontSize={21} fontWeight={900} fontFamily="ui-monospace, monospace">
                  SOĞUTMA SIZINTISI!
                </text>
              </g>
            )}
            {whiteSmoke <= 0.1 && (
              <text x={153} y={336} textAnchor="middle" fill="#FF6B35" fontSize={22} fontWeight={900} fontFamily="ui-monospace, monospace">
                YANMA ODASI (H₂O)
              </text>
            )}
            <text x={153} y={698} textAnchor="middle" fill="#00E5FF" fontSize={21} fontWeight={900} fontFamily="ui-monospace, monospace">
              1L BENZİN = 1L SU
            </text>
          </g>

          {/* === CENTER: EXHAUST PIPE & COLD MUFFLER CUTAWAY === */}
          <g>
            {/* Pipe linking combustion to muffler */}
            <path d="M 248 452 L 352 452 L 352 534 L 248 534 Z" fill="#101822" stroke="url(#pipeThermal)" strokeWidth={3} />

            {/* Muffler Cutaway Drum */}
            <rect x={352} y={392} width={346} height={212} rx={28} fill="rgba(18, 25, 34, 0.94)" stroke="#00E5FF" strokeWidth={3.5} />
            <rect x={368} y={408} width={314} height={180} rx={18} fill="#0A1017" />
            {/* Internal baffles */}
            <line x1={470} y1={408} x2={470} y2={528} stroke="#484F58" strokeWidth={4} />
            <line x1={576} y1={468} x2={576} y2={588} stroke="#484F58" strokeWidth={4} />

            {/* Tailpipe snout exiting muffler right */}
            <path d="M 698 468 L 892 468 L 892 528 L 698 528 Z" fill="#0A1017" stroke="#00E5FF" strokeWidth={3.2} />

            {/* Vapor / H2O condensation particles flowing inside muffler */}
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const p = (flowPhase + i * 0.165) % 1;
              const px = 264 + p * 595;
              const py = 492 + Math.sin(p * Math.PI * 3 + i) * 24;
              const r = 6 + p * 4;
              return (
                <circle
                  key={i}
                  cx={px}
                  cy={py}
                  r={r}
                  fill={whiteSmoke > 0.35 ? '#E2E8F0' : p < 0.35 ? '#FF9F43' : '#38BDF8'}
                  opacity={whiteSmoke > 0.35 ? 0.72 : 0.45 + 0.45 * condensation}
                />
              );
            })}

            {/* Pooled condensate water stream along cold lower muffler wall */}
            {condensation > 0.1 && (
              <path
                d="M 380 578 Q 530 584 672 574"
                stroke="#00E5FF"
                strokeWidth={8 * condensation}
                strokeLinecap="round"
                fill="none"
                opacity={0.75 * condensation * (1 - whiteSmoke * 0.6)}
              />
            )}

            <text x={525} y={366} textAnchor="middle" fill="#00E5FF" fontSize={23} fontWeight={900} fontFamily="ui-monospace, monospace">
              SOĞUK SUSTURUCU (&lt;60°C)
            </text>
            <text x={525} y={638} textAnchor="middle" fill="#8B949E" fontSize={21} fontWeight={800} fontFamily="ui-monospace, monospace">
              BUHAR BORUDA SUYA DÖNÜŞÜR
            </text>
          </g>

          {/* === RIGHT: TAILPIPE DRIPPING CLEAR WATER vs HEAVY WHITE SMOKE === */}
          <g>
            {/* Clear falling water droplets */}
            {droplets.map((d, idx) => {
              const p = (flowPhase + d.offset) % 1;
              const dropY = 528 + p * 175;
              const alpha = (1 - whiteSmoke * 0.85) * Math.sin(p * Math.PI);
              return (
                <g key={idx} opacity={Math.max(0, alpha)}>
                  <path
                    d={`M ${d.x} ${dropY - 12} Q ${d.x + 10} ${dropY} ${d.x} ${dropY + 12} Q ${d.x - 10} ${dropY} ${d.x} ${dropY - 12} Z`}
                    fill="#38BDF8"
                    stroke="#BAE6FD"
                    strokeWidth={1.5}
                  />
                </g>
              );
            })}

            {/* Thick white steam/smoke plumes when gasket fails */}
            {whiteSmoke > 0.08 &&
              [0, 1, 2, 3].map((idx) => {
                const p = (flowPhase + idx * 0.25) % 1;
                const sx = 890 + p * 82;
                const sy = 492 - p * 86 + Math.sin(p * 6) * 14;
                const sr = 20 + p * 34;
                return (
                  <circle
                    key={idx}
                    cx={sx}
                    cy={sy}
                    r={sr}
                    fill="#E2E8F0"
                    opacity={whiteSmoke * (1 - p * 0.75) * 0.72}
                  />
                );
              })}

            <text x={875} y={738} textAnchor="middle" fill={isDanger ? '#FF6B6B' : '#38BDF8'} fontSize={21} fontWeight={900} fontFamily="ui-monospace, monospace">
              {isDanger ? 'BEYAZ DUMAN!' : 'TEMİZ SU DAMLASI'}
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
            stroke={isDanger ? '#FF3E4D' : 'rgba(0, 229, 255, 0.45)'}
            strokeWidth={2.5}
          />
          <text x={72} y={42} fill="#8B949E" fontSize={22} fontWeight={800} fontFamily="ui-monospace, monospace">
            EGZOZ ÇIKIŞI
          </text>
          <text x={72} y={94} fill={isDanger ? '#FF6B6B' : '#00E5FF'} fontSize={32} fontWeight={900} fontFamily="ui-monospace, monospace">
            {exhaustStateText}
          </text>

          <rect
            x={528}
            y={0}
            width={444}
            height={138}
            rx={20}
            fill="rgba(13, 17, 23, 0.92)"
            stroke={isDanger ? '#FF3E4D' : '#3FB950'}
            strokeWidth={2.5}
          />
          <text x={556} y={42} fill="#8B949E" fontSize={22} fontWeight={800} fontFamily="ui-monospace, monospace">
            TEŞHİS KARARI
          </text>
          <text x={556} y={94} fill={isDanger ? '#FF6B6B' : '#56D364'} fontSize={30} fontWeight={900} fontFamily="ui-monospace, monospace">
            {verdictText}
          </text>
        </g>
      </svg>
    </div>
  );
};
