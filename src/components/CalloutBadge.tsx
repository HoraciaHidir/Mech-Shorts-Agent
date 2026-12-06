import React from 'react';
import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import type {CalloutItem, CalloutTone} from '../types/episode';

interface CalloutBadgeProps {
  callouts: CalloutItem[];
  loopTailStartFrame?: number;
  topPx?: number;
}

const TONE_STYLES: Record<
  CalloutTone,
  {accent: string; text: string; bg: string; glow: string}
> = {
  cyan: {
    accent: '#00E5FF',
    text: '#F0F6FC',
    bg: 'rgba(13, 17, 23, 0.94)',
    glow: 'rgba(0, 229, 255, 0.28)',
  },
  amber: {
    accent: '#F7C948',
    text: '#F7C948',
    bg: 'rgba(13, 17, 23, 0.95)',
    glow: 'rgba(247, 201, 72, 0.28)',
  },
  green: {
    accent: '#3FB950',
    text: '#56D364',
    bg: 'rgba(13, 17, 23, 0.95)',
    glow: 'rgba(63, 185, 80, 0.28)',
  },
  danger: {
    accent: '#FF3E4D',
    text: '#FF6B6B',
    bg: 'rgba(19, 12, 16, 0.96)',
    glow: 'rgba(255, 62, 77, 0.34)',
  },
};

/**
 * Giant High-Contrast Mobile Callout Badges ("Dev Vurgu Etiketleri"):
 * Displays crisp 2-3 word UPPERCASE mechanical summaries readable in <0.5s on mobile.
 */
export const CalloutBadge: React.FC<CalloutBadgeProps> = ({
  callouts,
  loopTailStartFrame,
  topPx = 88,
}) => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const isLandscape = width > height;

  const active = callouts.find(
    (c, idx) =>
      frame >= c.start_frame &&
      (frame < c.end_frame || idx === callouts.length - 1),
  );
  if (!active) {
    return null;
  }

  const loopFade =
    loopTailStartFrame !== undefined
      ? interpolate(
          frame,
          [loopTailStartFrame + 4, loopTailStartFrame + 16],
          [1, 0],
          {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
        )
      : 1;

  if (loopFade <= 0.01) {
    return null;
  }

  const elapsed = Math.max(0, frame - active.start_frame);
  const pop = spring({
    frame: elapsed,
    fps,
    config: {damping: 14, stiffness: 210, mass: 0.75},
  });
  const scale = active.start_frame === 0 ? 1 : interpolate(pop, [0, 1], [0.88, 1]);
  const translateY =
    active.start_frame === 0 ? 0 : interpolate(pop, [0, 1], [-12, 0]);

  const theme = TONE_STYLES[active.tone ?? 'cyan'];

  if (isLandscape) {
    return (
      <div
        style={{
          position: 'absolute',
          top: topPx ?? 42,
          left: 56,
          right: 56,
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 20,
          pointerEvents: 'none',
          opacity: loopFade,
          transform: `translateY(${(translateY * 0.6).toFixed(2)}px)`,
        }}
      >
        <div
          style={{
            backgroundColor: theme.bg,
            border: `2.5px solid ${theme.accent}`,
            borderRadius: 14,
            padding: '12px 24px',
            boxShadow: `0 10px 28px rgba(0, 0, 0, 0.7), 0 0 22px ${theme.glow}`,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 14,
            maxWidth: 1180,
          }}
        >
          <div
            style={{
              width: 10,
              height: 32,
              borderRadius: 5,
              backgroundColor: theme.accent,
              boxShadow: `0 0 10px ${theme.accent}`,
              flexShrink: 0,
            }}
          />
          <span
            style={{
              fontFamily: 'Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
              fontSize: 32,
              fontWeight: 900,
              lineHeight: 1.1,
              letterSpacing: '-0.015em',
              textTransform: 'uppercase',
              color: theme.text,
              whiteSpace: 'nowrap',
            }}
          >
            {active.text}
          </span>
        </div>

        {active.stat && (
          <div
            style={{
              backgroundColor: 'rgba(13, 17, 23, 0.94)',
              border: `2px solid ${theme.accent}`,
              borderRadius: 12,
              padding: '10px 22px',
              boxShadow: '0 8px 20px rgba(0, 0, 0, 0.6)',
              flexShrink: 0,
            }}
          >
            <span
              style={{
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontSize: 26,
                fontWeight: 900,
                color: '#F0F6FC',
                letterSpacing: '0.02em',
                whiteSpace: 'nowrap',
              }}
            >
              {active.stat}
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      style={{
        position: 'absolute',
        top: topPx,
        left: 40,
        right: 40,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 14,
        pointerEvents: 'none',
        opacity: loopFade,
        transform: `translateY(${translateY.toFixed(2)}px) scale(${scale.toFixed(4)})`,
      }}
    >
      <div
        style={{
          width: 'fit-content',
          maxWidth: 980,
          backgroundColor: theme.bg,
          border: `3.5px solid ${theme.accent}`,
          borderRadius: 20,
          padding: '18px 34px',
          boxShadow: `0 14px 36px rgba(0, 0, 0, 0.75), 0 0 28px ${theme.glow}`,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
        }}
      >
        <div
          style={{
            width: 14,
            height: 44,
            borderRadius: 7,
            backgroundColor: theme.accent,
            boxShadow: `0 0 12px ${theme.accent}`,
            flexShrink: 0,
          }}
        />
        <span
          style={{
            fontFamily: 'Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
            fontSize: 54,
            fontWeight: 900,
            lineHeight: 1.08,
            letterSpacing: '-0.02em',
            textTransform: 'uppercase',
            color: theme.text,
            textAlign: 'center',
          }}
        >
          {active.text}
        </span>
      </div>

      {active.stat && (
        <div
          style={{
            width: 'fit-content',
            backgroundColor: 'rgba(13, 17, 23, 0.92)',
            border: `2.5px solid ${theme.accent}`,
            borderRadius: 14,
            padding: '10px 28px',
            boxShadow: '0 8px 22px rgba(0, 0, 0, 0.6)',
          }}
        >
          <span
            style={{
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 40,
              fontWeight: 900,
              color: '#F0F6FC',
              letterSpacing: '0.01em',
            }}
          >
            {active.stat}
          </span>
        </div>
      )}
    </div>
  );
};
