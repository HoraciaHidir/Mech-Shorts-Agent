import React from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {getLoopTailState, lerp, nearestCongruentAngle} from '../utils/loopTail';

interface OilViscositySceneProps {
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
 * Custom Dark Matte Studio Dual-Chamber Cutaway:
 * Left: 5W (-30C Cold Start) gear pump delivering agile upward oil flow
 * Right: 30 (100C Operating Film) piston & cylinder wall cushioned by unbroken oil boundary film
 * Decision phase: contrasts thin torn film & sluggish thick cold pumping -> 42-frame loop return.
 */
export const OilViscosityScene: React.FC<OilViscositySceneProps> = ({episode, overrideFrame}) => {
  const currentFrame = useCurrentFrame();
  const frame = overrideFrame ?? currentFrame;
  const {fps} = useVideoConfig();

  const loopTail =
    overrideFrame !== undefined
      ? {loopTailFrames: 42, loopStartFrame: 999999, totalFrames: 999999, isInTail: false, t: 0, ease: 0}
      : getLoopTailState(episode, frame, fps);

  const fWinter = sceneStart(episode, 'winter_5w', 4.6, fps);
  const fHot30 = sceneStart(episode, 'hot_30', 10.2, fps);
  const fWrong = cueFrame(episode, 'wrong_oil_risk', 18.8, fps);
  const fEnd = cueFrame(episode, 'oil_spec_match_end', 24.5, fps);

  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;
  const rawTheta = (sampleFrame / fps) * 320;
  const theta = loopTail.isInTail ? lerp(rawTheta, nearestCongruentAngle(rawTheta, 0, 360), loopTail.ease) : rawTheta;

  const evalStates = (f: number) => {
    const focusLeft = f < fHot30 ? smoothStep(f, fWinter, fWinter + 20, 0.25, 1.0) : smoothStep(f, fHot30, fHot30 + 20, 1.0, 0.35);
    const focusRight = f < fHot30 ? 0.3 : smoothStep(f, fHot30, fHot30 + 20, 0.3, 1.0);
    const wrongRisk = f < fWrong ? 0.0 : smoothStep(f, fWrong, Math.min(fEnd, fWrong + 20), 0.0, 1.0);
    const camZoom =
      f < fWinter
        ? 1.0
        : f < fHot30
          ? smoothStep(f, fWinter, fWinter + 20, 1.0, 1.04)
          : f < fWrong
            ? smoothStep(f, fHot30, fHot30 + 20, 1.04, 1.02)
            : smoothStep(f, fWrong, fWrong + 20, 1.02, 1.05);
    return {focusLeft, focusRight, wrongRisk, camZoom};
  };

  const s0 = evalStates(0);
  const sCur = evalStates(sampleFrame);

  const focusLeft = loopTail.isInTail ? lerp(sCur.focusLeft, s0.focusLeft, loopTail.ease) : sCur.focusLeft;
  const focusRight = loopTail.isInTail ? lerp(sCur.focusRight, s0.focusRight, loopTail.ease) : sCur.focusRight;
  const wrongRisk = loopTail.isInTail ? lerp(sCur.wrongRisk, s0.wrongRisk, loopTail.ease) : sCur.wrongRisk;
  const camScale = loopTail.isInTail ? lerp(sCur.camZoom, s0.camZoom, loopTail.ease) : sCur.camZoom;

  const rawFlow = (sampleFrame / fps) * 1.5;
  const flowPhase = loopTail.isInTail ? lerp(rawFlow, Math.round(rawFlow), loopTail.ease) : rawFlow;

  // Right piston vertical oscillation locked to theta (exact cos match at frame 0 & N-1)
  const rad = (theta * Math.PI) / 180;
  const pistonY = 470 - 52 * Math.cos(rad);
  const filmGapColor = wrongRisk > 0.45 ? '#FF3E4D' : '#F7C948';

  const statusFrame = loopTail.isInTail && loopTail.ease >= 0.55 ? 0 : sampleFrame;
  const isRisk = statusFrame >= fWrong;
  const coldStatusText = isRisk ? 'YANLIŞ YAĞ = TIKANMA!' : '-30°C HIZLI POMPALAMA';
  const hotStatusText = isRisk ? 'İNCE FİLM YIRTILIR!' : '100°C SAĞLAM YAĞ FİLMİ';

  const renderPumpGear = (gx: number, gy: number, dir: number, strokeCol: string) => (
    <g transform={`translate(${gx}, ${gy}) rotate(${(theta * dir + (dir < 0 ? 30 : 0)).toFixed(2)})`}>
      <circle cx={0} cy={0} r={40} fill="#182230" stroke={strokeCol} strokeWidth={3} />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <rect
          key={a}
          x={-6.5}
          y={-50}
          width={13}
          height={18}
          rx={3}
          fill={strokeCol}
          transform={`rotate(${a})`}
        />
      ))}
      <circle cx={0} cy={0} r={14} fill="#0D1117" stroke="#E6EDF3" strokeWidth={2} />
      <circle cx={26} cy={0} r={4.5} fill="#FFF8DC" />
    </g>
  );

  return (
    <div style={{position: 'absolute', top: 268, left: 32, width: 1016, height: 1165, pointerEvents: 'none'}}>
      <svg width={1016} height={1165} viewBox="0 0 1016 1165">
        <defs>
          <linearGradient id="coldOilGrad" x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="#D29922" />
            <stop offset="60%" stopColor="#F7C948" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
          <linearGradient id="hotWallGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FF3E4D" />
            <stop offset="50%" stopColor="#FF6B35" />
            <stop offset="100%" stopColor="#D29922" />
          </linearGradient>
        </defs>

        <g transform={`translate(508, 520) scale(${camScale.toFixed(4)}) translate(-508, -520)`}>
          {/* === LEFT PANEL: 5W (-30C WINTER PUMPING GALLERY) === */}
          <g>
            <rect
              x={54}
              y={236}
              width={420}
              height={620}
              rx={24}
              fill="rgba(14, 24, 38, 0.92)"
              stroke={wrongRisk > 0.45 ? '#FF3E4D' : '#00E5FF'}
              strokeOpacity={0.5 + 0.5 * focusLeft}
              strokeWidth={3.2}
            />
            <text x={264} y={290} textAnchor="middle" fill="#00E5FF" fontSize={34} fontWeight={900} fontFamily="ui-monospace, monospace">
              5W (KIŞ)
            </text>
            <text x={264} y={328} textAnchor="middle" fill="#BAE6FD" fontSize={22} fontWeight={800} fontFamily="ui-monospace, monospace">
              -30°C SOĞUK MARŞ
            </text>

            {/* Vertical cold oil gallery leading up to cam */}
            <rect x={236} y={358} width={56} height={282} rx={12} fill="#08101A" stroke="#38BDF8" strokeWidth={2.5} />
            <rect
              x={244}
              y={364 + wrongRisk * 110}
              width={40}
              height={270 - wrongRisk * 110}
              rx={8}
              fill="url(#coldOilGrad)"
              opacity={0.85}
            />
            {[0, 1, 2, 3].map((idx) => {
              const p = (flowPhase * (wrongRisk > 0.45 ? 0.35 : 1) + idx * 0.25) % 1;
              const yPos = 615 - p * 238;
              return (
                <ellipse
                  key={idx}
                  cx={264}
                  cy={yPos}
                  rx={9}
                  ry={14}
                  fill="#FFF8DC"
                  opacity={0.75 * (1 - wrongRisk * 0.6)}
                />
              );
            })}

            {/* Meshed Gear Oil Pump at Bottom (-theta & +theta opposite mesh) */}
            {renderPumpGear(220, 725, 1, '#38BDF8')}
            {renderPumpGear(308, 725, -1, '#F7C948')}
            <text x={264} y={828} textAnchor="middle" fill={wrongRisk > 0.45 ? '#FF6B6B' : '#38BDF8'} fontSize={21} fontWeight={900} fontFamily="ui-monospace, monospace">
              {wrongRisk > 0.45 ? 'KALIN YAĞ GEÇ ÇIKAR!' : 'ANINDA YUKARI BASAR'}
            </text>
          </g>

          {/* === RIGHT PANEL: 30 (100C PISTON LINER PROTECTIVE OIL FILM) === */}
          <g>
            <rect
              x={542}
              y={236}
              width={420}
              height={620}
              rx={24}
              fill="rgba(34, 20, 16, 0.92)"
              stroke={wrongRisk > 0.45 ? '#FF3E4D' : '#3FB950'}
              strokeOpacity={0.5 + 0.5 * focusRight}
              strokeWidth={3.2}
            />
            <text x={752} y={290} textAnchor="middle" fill="#56D364" fontSize={34} fontWeight={900} fontFamily="ui-monospace, monospace">
              30 (SICAK)
            </text>
            <text x={752} y={328} textAnchor="middle" fill="#FF9F43" fontSize={22} fontWeight={800} fontFamily="ui-monospace, monospace">
              100°C ÇALIŞMA ISISI
            </text>

            {/* Cylinder sleeve walls glowing hot */}
            <rect x={636} y={365} width={232} height={415} rx={14} fill="#0A0E14" stroke="url(#hotWallGrad)" strokeWidth={4} />

            {/* Highlighted continuous hydrodynamic oil boundary film along cylinder walls */}
            <rect
              x={642}
              y={372}
              width={18}
              height={400}
              rx={4}
              fill={filmGapColor}
              opacity={wrongRisk > 0.45 ? 0.35 : 0.78}
              strokeDasharray={wrongRisk > 0.45 ? '14 14' : 'none'}
            />
            <rect
              x={844}
              y={372}
              width={18}
              height={400}
              rx={4}
              fill={filmGapColor}
              opacity={wrongRisk > 0.45 ? 0.35 : 0.78}
              strokeDasharray={wrongRisk > 0.45 ? '14 14' : 'none'}
            />

            {/* Reciprocating Piston Head + Compression Rings */}
            <g>
              <rect x={662} y={pistonY} width={180} height={106} rx={12} fill="#484F58" stroke="#E6EDF3" strokeWidth={2.5} />
              <line x1={662} y1={pistonY + 20} x2={842} y2={pistonY + 20} stroke="#F7C948" strokeWidth={4} />
              <line x1={662} y1={pistonY + 38} x2={842} y2={pistonY + 38} stroke="#00E5FF" strokeWidth={3} />
              <circle cx={752} cy={pistonY + 70} r={16} fill="#1E293B" stroke="#E6EDF3" strokeWidth={3} />
              <line x1={752} y1={pistonY + 86} x2={752} y2={780} stroke="#8B949E" strokeWidth={16} strokeLinecap="round" />

              {/* Tear sparks along piston skirt when wrong thin oil fails */}
              {wrongRisk > 0.45 && (
                <g opacity={wrongRisk}>
                  <circle cx={656} cy={pistonY + 24} r={8} fill="#FF3E4D" />
                  <circle cx={848} cy={pistonY + 34} r={8} fill="#FF3E4D" />
                </g>
              )}
            </g>

            <text x={752} y={828} textAnchor="middle" fill={wrongRisk > 0.45 ? '#FF6B6B' : '#56D364'} fontSize={21} fontWeight={900} fontFamily="ui-monospace, monospace">
              {wrongRisk > 0.45 ? 'İNCE YAĞ FİLMİ YIRTAR!' : 'SÜRTÜNMESİZ KORUMA'}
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
            KIŞ VİSKOZİTESİ (5W)
          </text>
          <text x={72} y={94} fill={isRisk ? '#FF6B6B' : '#00E5FF'} fontSize={30} fontWeight={900} fontFamily="ui-monospace, monospace">
            {coldStatusText}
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
            SICAK FİLM (30)
          </text>
          <text x={556} y={94} fill={isRisk ? '#FF6B6B' : '#56D364'} fontSize={30} fontWeight={900} fontFamily="ui-monospace, monospace">
            {hotStatusText}
          </text>
        </g>
      </svg>
    </div>
  );
};
