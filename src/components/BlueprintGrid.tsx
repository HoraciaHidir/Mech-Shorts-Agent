import React from 'react';
import {Easing, useCurrentFrame, useVideoConfig} from 'remotion';
import type {SceneTimelineItem} from '../types/episode';

interface BlueprintGridProps {
  currentScene?: SceneTimelineItem;
  scenes: SceneTimelineItem[];
  loopStartFrame?: number;
}

const easeInOutCubic = Easing.inOut(Easing.cubic);

/**
 * V2/V3 Mobile-First CAD Blueprint Background:
 * Zero header text clutter — only crisp #0D1117 grid, corner brackets, and thin top/bottom progress rails.
 */
export const BlueprintGrid: React.FC<BlueprintGridProps> = ({
  currentScene,
  scenes,
  loopStartFrame,
}) => {
  const frame = useCurrentFrame();
  const {durationInFrames, width, height} = useVideoConfig();
  const isLandscape = width > height;
  const insetY = isLandscape ? 22 : 38;
  const barInsetX = isLandscape ? 48 : 64;

  const contentEnd = loopStartFrame ?? Math.max(1, durationInFrames - 1);
  let progressPct: number;
  if (loopStartFrame !== undefined && frame > loopStartFrame) {
    const endFrame = Math.max(loopStartFrame + 1, durationInFrames - 1);
    const t = Math.min(1, Math.max(0, (frame - loopStartFrame) / (endFrame - loopStartFrame)));
    progressPct = (1 - easeInOutCubic(t)) * 100;
  } else {
    progressPct = Math.min(100, Math.max(0, (frame / Math.max(1, contentEnd)) * 100));
  }

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: '#0D1117',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
      }}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{position: 'absolute', inset: 0}}
      >
        <defs>
          <pattern id="minor-grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path
              d="M 40 0 L 0 0 0 40"
              fill="none"
              stroke="rgba(56, 139, 253, 0.055)"
              strokeWidth="1"
            />
          </pattern>
          <pattern id="major-grid" width="200" height="200" patternUnits="userSpaceOnUse">
            <rect width="200" height="200" fill="url(#minor-grid)" />
            <path
              d="M 200 0 L 0 0 0 200"
              fill="none"
              stroke="rgba(56, 139, 253, 0.14)"
              strokeWidth="1.2"
            />
          </pattern>
          <radialGradient id="cad-glow" cx="50%" cy="46%" r="54%">
            <stop offset="0%" stopColor="rgba(0, 229, 255, 0.08)" />
            <stop offset="65%" stopColor="rgba(13, 17, 23, 0)" />
            <stop offset="100%" stopColor="rgba(5, 8, 12, 0.78)" />
          </radialGradient>
        </defs>

        <rect width={width} height={height} fill="url(#major-grid)" />
        <rect width={width} height={height} fill="url(#cad-glow)" />

        {/* Clean minimal CAD corner brackets */}
        {[
          `M 32 ${insetY + 38} L 32 ${insetY} L 70 ${insetY}`,
          `M ${width - 70} ${insetY} L ${width - 32} ${insetY} L ${width - 32} ${insetY + 38}`,
          `M 32 ${height - insetY - 38} L 32 ${height - insetY} L 70 ${height - insetY}`,
          `M ${width - 70} ${height - insetY} L ${width - 32} ${height - insetY} L ${width - 32} ${height - insetY - 38}`,
        ].map((d, i) => (
          <path key={i} d={d} fill="none" stroke="rgba(0, 229, 255, 0.65)" strokeWidth="3" />
        ))}
      </svg>

      {/* Top Clean Segment Stepper Bar */}
      <div
        style={{
          position: 'absolute',
          top: isLandscape ? 20 : 52,
          left: barInsetX,
          right: barInsetX,
          display: 'flex',
          gap: 10,
        }}
      >
        {scenes.map((sc) => {
          const active = sc.id === currentScene?.id;
          const done = currentScene ? sc.start_ms < currentScene.start_ms : false;
          return (
            <div
              key={sc.id}
              style={{
                flex: 1,
                height: isLandscape ? 6 : 7,
                borderRadius: 4,
                backgroundColor: active
                  ? '#00E5FF'
                  : done
                    ? 'rgba(0, 229, 255, 0.45)'
                    : 'rgba(255,255,255,0.12)',
                boxShadow: active ? '0 0 12px rgba(0,229,255,0.85)' : 'none',
              }}
            />
          );
        })}
      </div>

      {/* Bottom Progress Rail */}
      <div
        style={{
          position: 'absolute',
          bottom: isLandscape ? 22 : 48,
          left: barInsetX,
          right: barInsetX,
          height: 6,
          backgroundColor: 'rgba(255,255,255,0.08)',
          borderRadius: 3,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${progressPct}%`,
            height: '100%',
            background: 'linear-gradient(90deg, #00E5FF 0%, #3FB950 60%, #FF6B35 100%)',
          }}
        />
      </div>
    </div>
  );
};
