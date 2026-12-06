import React from 'react';
import {interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';
import {SpurGear} from '../components/MechanicalPrimitives';
import {ForceVector} from '../components/ForceVector';
import {getLoopTailState, lerp, nearestCongruentAngle} from '../utils/loopTail';

interface GenericMechSceneProps {
  episode: EpisodeData;
  overrideFrame?: number;
}

/**
 * Reusable fallback parametric mechanism template for new topics until a dedicated
 * custom CAD scene module is added to the registry.
 */
export const GenericMechScene: React.FC<GenericMechSceneProps> = ({episode, overrideFrame}) => {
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

  const sampleFrame = loopTail.isInTail ? loopTail.loopStartFrame : frame;
  const currentMs = (sampleFrame / fps) * 1000;

  const activeScene =
    loopTail.isInTail && loopTail.ease >= 0.55
      ? episode.timeline?.scenes[0]
      : episode.timeline?.scenes.find((s) => currentMs >= s.start_ms && currentMs < s.end_ms) ??
        episode.timeline?.scenes[0];

  const baseTheta = (sampleFrame / fps) * 72;
  // 16:24 = 2:3 ratio -> 1080 deg returns BOTH gears + keyways identically to frame 0!
  const theta = loopTail.isInTail
    ? lerp(baseTheta, nearestCongruentAngle(baseTheta, 0, 1080), loopTail.ease)
    : baseTheta;

  const pulse = loopTail.isInTail
    ? lerp(0.75 + 0.25 * Math.sin((sampleFrame / fps) * 6), 0.75, loopTail.ease)
    : 0.75 + 0.25 * Math.sin((frame / fps) * 6);
  const fadeIn = interpolate(frame, [0, 20], [0, 1], {extrapolateRight: 'clamp'});
  const camScale = loopTail.isInTail ? lerp(1.04, 1.0, loopTail.ease) : 1.0 + 0.04 * Math.sin((frame / fps) * 0.4);

  return (
    <div
      style={{
        position: 'absolute',
        top: 260,
        left: 44,
        width: 992,
        height: 1140,
        opacity: fadeIn,
      }}
    >
      <svg width={992} height={1140} viewBox="0 0 992 1140">
        <g transform={`translate(496, 520) scale(${(camScale * 1.28).toFixed(4)})`}>
          <circle
            cx={-12}
            cy={0}
            r={300}
            fill="rgba(22, 27, 34, 0.45)"
            stroke="rgba(88, 166, 255, 0.22)"
            strokeWidth={2}
            strokeDasharray="10 8"
          />
          <SpurGear cx={-120} cy={0} teeth={16} modulePx={10} angleDeg={theta} accentColor="#00E5FF" boreRadius={24} />
          <SpurGear cx={96} cy={0} teeth={24} modulePx={10} angleDeg={-theta * (16 / 24) + 7.5} accentColor="#3FB950" boreRadius={28} />
          <ForceVector x1={-250} y1={-175} x2={-110} y2={-175} color="#00E5FF" strokeWidth={6} label="GİRİŞ" pulse={pulse} />
          <ForceVector x1={110} y1={185} x2={270} y2={185} color="#3FB950" strokeWidth={7} label="ÇIKIŞ" pulse={pulse} />
          <circle
            cx={0}
            cy={0}
            r={8}
            fill={activeScene?.phase === 'decision' ? '#3FB950' : '#F7C948'}
            opacity={0.75}
          />
        </g>
      </svg>
    </div>
  );
};
