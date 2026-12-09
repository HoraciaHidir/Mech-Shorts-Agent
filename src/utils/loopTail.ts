import {Easing} from 'remotion';
import type {EpisodeData} from '../types/episode';

export const LOOP_TAIL_SECONDS = 0.35;

export interface LoopTailState {
  loopTailFrames: number;
  loopStartFrame: number;
  totalFrames: number;
  isInTail: boolean;
  /** Linear normalized progress in [0, 1] across the final loop tail */
  t: number;
  /** Smooth cubic ease-in-out progress in [0, 1] returning mechanisms/camera to frame 0 */
  ease: number;
}

const easeInOutCubic = Easing.inOut(Easing.cubic);

export function resolveLoopDurationFrames(episode: EpisodeData, fallbackFps = 60): {
  fps: number;
  loopTailFrames: number;
  loopStartFrame: number;
  totalFrames: number;
} {
  const fps = episode.video?.fps ?? fallbackFps;
  const defaultTailFrames = Math.round(LOOP_TAIL_SECONDS * fps);
  const rawTailFrames =
    episode.audio?.loop_tail_frames ??
    episode.timeline?.loop_tail_frames ??
    defaultTailFrames;
  const isLandscape =
    episode.format === '16:9' ||
    (episode.video?.width ?? 1080) > (episode.video?.height ?? 1920);
  const loopTailFrames = isLandscape
    ? rawTailFrames
    : Math.min(rawTailFrames, defaultTailFrames);

  const speechEndFrame =
    episode.audio?.loop_tail_start_frame ??
    episode.audio?.speech_end_frame ??
    episode.timeline?.loop_tail_start_frame ??
    (episode.audio?.speech_duration_sec !== undefined
      ? Math.round(episode.audio.speech_duration_sec * fps)
      : Math.max(
          1,
          (episode.audio?.duration_in_frames ??
            episode.timeline?.duration_in_frames ??
            2700) - loopTailFrames,
        ));

  const totalFrames =
    episode.audio?.loop_tail_frames !== undefined
      ? (episode.audio?.duration_in_frames ?? speechEndFrame + loopTailFrames)
      : speechEndFrame + loopTailFrames;

  return {
    fps,
    loopTailFrames,
    loopStartFrame: Math.max(1, speechEndFrame),
    totalFrames: Math.max(loopTailFrames + 2, totalFrames),
  };
}

export function getLoopTailState(
  episode: EpisodeData,
  frame: number,
  fps = 60,
): LoopTailState {
  const {loopTailFrames, loopStartFrame, totalFrames} = resolveLoopDurationFrames(
    episode,
    fps,
  );

  if (frame <= loopStartFrame) {
    return {
      loopTailFrames,
      loopStartFrame,
      totalFrames,
      isInTail: false,
      t: 0,
      ease: 0,
    };
  }

  const endFrame = Math.max(loopStartFrame + 1, totalFrames - 1);
  const t = Math.min(1, Math.max(0, (frame - loopStartFrame) / (endFrame - loopStartFrame)));
  return {
    loopTailFrames,
    loopStartFrame,
    totalFrames,
    isInTail: true,
    t,
    ease: easeInOutCubic(t),
  };
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Finds the nearest congruent angle (targetMod + k * period) to `current`.
 */
export function nearestCongruentAngle(
  current: number,
  targetMod: number,
  period: number,
): number {
  const k = Math.round((current - targetMod) / period);
  return targetMod + k * period;
}

/**
 * Computes exact congruent (thetaSunTarget, thetaCarrierTarget) multiples of 360 deg
 * satisfying (kS - kC) % 14 === 0 so Sun (18T), 3 Planets (12T), Carrier (3-arm), and
 * Ring (42T) ALL obey the Willis epicyclic law continuously AND arrive pixel-identically
 * at frame 0 orientation when ease === 1.
 */
export function solveWillisLoopTargetDeg(
  sunStartDeg: number,
  carrierStartDeg: number,
): {sunTargetDeg: number; carrierTargetDeg: number} {
  const kCRound = Math.round(carrierStartDeg / 360);
  const kSRound = Math.round(sunStartDeg / 360);

  let bestCost = Infinity;
  let bestKC = kCRound;
  let bestKS = kSRound;

  for (let dc = -3; dc <= 3; dc++) {
    const kC = kCRound + dc;
    const baseKS = kC + 14 * Math.round((kSRound - kC) / 14);
    for (const step of [-14, 0, 14]) {
      const kS = baseKS + step;
      const dSun = kS * 360 - sunStartDeg;
      const dCarrier = kC * 360 - carrierStartDeg;
      // Gently prefer slight forward completion over sudden reversal
      const reversePenalty = dSun < -90 ? 180 : 0;
      const cost = Math.abs(dSun) + Math.abs(dCarrier) * 2 + reversePenalty;
      if (cost < bestCost) {
        bestCost = cost;
        bestKC = kC;
        bestKS = kS;
      }
    }
  }

  return {
    sunTargetDeg: bestKS * 360,
    carrierTargetDeg: bestKC * 360,
  };
}
