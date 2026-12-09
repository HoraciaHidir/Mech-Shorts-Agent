import React, {useMemo} from 'react';
import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';

export interface ResolvedImpactCard {
  id: string;
  value: string;
  label: string;
  tone: 'danger' | 'amber';
  startFrame: number;
  durationFrames: number;
}

interface ImpactCalloutCardProps {
  episode: EpisodeData;
  isLandscape: boolean;
  cards?: ResolvedImpactCard[];
}

export function resolveImpactCards(episode: EpisodeData, fps = 60): ResolvedImpactCard[] {
  const defaultDuration = Math.round(1.7 * fps); // 102 frames (1.5-2s window)
  const explicit = episode.impact_cards ?? [];
  if (explicit.length > 0) {
    return explicit.map((item, idx) => {
      let startFrame = item.start_frame ?? Math.round(fps * (idx === 0 ? 10 : 15));
      if (item.trigger_phrase && episode.timeline?.tokens?.length) {
        const needle = item.trigger_phrase.toLowerCase();
        const found = episode.timeline.tokens.find((t) =>
          t.display.toLowerCase().includes(needle),
        );
        if (found) {
          startFrame = Math.max(0, Math.round((found.start_ms / 1000) * fps) - 4);
        }
      }
      return {
        id: `impact-exp-${idx}`,
        value: item.value.toUpperCase(),
        label: item.label.toUpperCase(),
        tone: item.tone ?? 'danger',
        startFrame,
        durationFrames: item.duration_frames ?? defaultDuration,
      };
    });
  }

  const tokens = episode.timeline?.tokens ?? [];
  if (tokens.length === 0) {
    return [];
  }

  const detected: ResolvedImpactCard[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const bare = tokens[i].display.replace(/[,!?;:]/g, '');
    const nextBare = tokens[i + 1]?.display.replace(/[,!?;:.]/g, '') ?? '';
    const startFrame = Math.max(0, Math.round((tokens[i].start_ms / 1000) * fps) - 4);

    if (/^\d{2,3}\.\d{3}$/.test(bare) && /^TL$/i.test(nextBare)) {
      detected.push({
        id: `impact-tl-${i}`,
        value: `${bare} TL`,
        label: 'AĞIR MOTOR FATURASI',
        tone: 'danger',
        startFrame,
        durationFrames: defaultDuration,
      });
    } else if (/^0$/.test(bare) && /^bar/i.test(nextBare)) {
      detected.push({
        id: `impact-0bar-${i}`,
        value: '0 BAR',
        label: 'YAĞ BASINCI SIFIRLANDI',
        tone: 'danger',
        startFrame,
        durationFrames: defaultDuration,
      });
    } else if (/^\d{2,3}(\.\d{3})?$/.test(bare) && /^(km|binde|bini)/i.test(nextBare) && i > 8) {
      detected.push({
        id: `impact-km-${i}`,
        value: `${bare} ${nextBare.toUpperCase()}`,
        label: 'KRİTİK RİSK EŞİĞİ',
        tone: 'amber',
        startFrame,
        durationFrames: defaultDuration,
      });
    } else if (/^-?\d+°C/i.test(bare)) {
      detected.push({
        id: `impact-temp-${i}`,
        value: bare.toUpperCase(),
        label: 'AŞIRI TERMAL YÜK',
        tone: 'amber',
        startFrame,
        durationFrames: defaultDuration,
      });
    }
  }

  // Prioritize cost & 0-bar failure cards and enforce >= 140 frame spacing (max 2 cards)
  const prioritized = [...detected].sort((a, b) => {
    const score = (c: ResolvedImpactCard) => (c.tone === 'danger' ? 0 : 1);
    return score(a) - score(b) || a.startFrame - b.startFrame;
  });

  const out: ResolvedImpactCard[] = [];
  for (const card of prioritized) {
    if (out.some((existing) => Math.abs(existing.startFrame - card.startFrame) < 140)) {
      continue;
    }
    out.push(card);
    if (out.length >= 2) break;
  }
  return out.sort((a, b) => a.startFrame - b.startFrame);
}

/**
 * 1.5-2s High-Contrast Impact Cutaway Card for major costs / numeric failures (100.000 TL, 0 BAR, 80.000 KM).
 * Placed strictly inside YouTube Shorts UI safe zone (right >= 16%, bottom >= 18%).
 */
export const ImpactCalloutCard: React.FC<ImpactCalloutCardProps> = ({
  episode,
  isLandscape,
  cards,
}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  const resolvedCards = useMemo(
    () => cards ?? resolveImpactCards(episode, fps),
    [cards, episode, fps],
  );

  if (isLandscape || resolvedCards.length === 0) {
    return null;
  }

  const active = resolvedCards.find(
    (c) => frame >= c.startFrame && frame < c.startFrame + c.durationFrames,
  );
  if (!active) {
    return null;
  }

  const localFrame = frame - active.startFrame;
  const pop = spring({
    frame: localFrame,
    fps,
    config: {damping: 13, stiffness: 240, mass: 0.7},
  });
  const fadeOut = interpolate(
    localFrame,
    [active.durationFrames - 14, active.durationFrames],
    [1, 0],
    {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'},
  );
  const scale = interpolate(pop, [0, 1], [0.82, 1.0]);
  const isDanger = active.tone === 'danger';
  const accent = isDanger ? '#FF2A2A' : '#FFB800';
  const valueColor = isDanger ? '#FFD600' : '#FFB800';
  const bg = isDanger ? 'rgba(42, 6, 10, 0.96)' : 'rgba(20, 14, 4, 0.96)';

  return (
    <div
      style={{
        position: 'absolute',
        left: 52,
        right: 184, // >= 17% right safe margin for YouTube Shorts UI
        top: 635,
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none',
        opacity: fadeOut,
        transform: `scale(${scale.toFixed(4)})`,
      }}
    >
      <div
        style={{
          width: 'fit-content',
          minWidth: 460,
          maxWidth: 820,
          backgroundColor: bg,
          border: `5px solid ${accent}`,
          borderLeftWidth: 16,
          borderRadius: 24,
          padding: '24px 36px',
          boxShadow: `0 22px 54px rgba(0, 0, 0, 0.9), 0 0 42px ${isDanger ? 'rgba(255,42,42,0.55)' : 'rgba(255,184,0,0.45)'}`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <div
          style={{
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 72,
            fontWeight: 900,
            lineHeight: 1.02,
            color: valueColor,
            letterSpacing: '-0.02em',
            textShadow: '0 4px 16px rgba(0,0,0,0.75)',
          }}
        >
          {active.value}
        </div>
        <div
          style={{
            fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
            fontSize: 30,
            fontWeight: 900,
            lineHeight: 1.15,
            color: '#FFFFFF',
            textTransform: 'uppercase',
            letterSpacing: '0.02em',
            textAlign: 'center',
          }}
        >
          {active.label}
        </div>
      </div>
    </div>
  );
};
