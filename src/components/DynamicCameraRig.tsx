import React from 'react';
import {Easing, interpolate, useCurrentFrame, useVideoConfig} from 'remotion';
import type {EpisodeData} from '../types/episode';

interface DynamicCameraRigProps {
  episode: EpisodeData;
  isLandscape: boolean;
  children: React.ReactNode;
}

const easeInOutSine = Easing.inOut(Easing.sin);

/**
 * Reusable V5.1 phase-based Dynamic Camera Rig for 9:16 Shorts:
 * - 0:00-0:03 Hook Zoom: brisk inward focus (1.0 -> 1.14) toward the failure source.
 * - Mechanism Phase (0:03-Fault): fluid push (1.14 -> 1.20) keeping 0:00-0:14 dynamic.
 * - Fault Impact Phase: smooth focus zoom (1.25..1.38 + target pan) + 0.25s damped micro-shake.
 * - Closing State Lock: stays on sharp fault framing rather than zooming back out to healthy baseline.
 */
export const DynamicCameraRig: React.FC<DynamicCameraRigProps> = ({
  episode,
  isLandscape,
  children,
}) => {
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();

  if (isLandscape) {
    return <>{children}</>;
  }

  const scenes = episode.timeline?.scenes ?? [];
  const hookEnd = Math.min(Math.round(3.0 * fps), Math.max(90, Math.round(durationInFrames * 0.18)));

  const faultSceneId = episode.camera_rig?.fault_scene_id;
  const faultScene =
    (faultSceneId ? scenes.find((s) => s.id === faultSceneId) : undefined) ??
    scenes.find((s, idx) => idx > 0 && s.callout_tone === 'danger') ??
    scenes[2] ??
    scenes[1];

  const closingScene = scenes.length > 2 ? scenes[scenes.length - 1] : undefined;

  const rawFaultStart = faultScene?.start_frame ?? Math.round(durationInFrames * 0.45);
  const fFaultStart = Math.max(hookEnd + 36, Math.min(rawFaultStart, durationInFrames - 60));
  const fFaultSettled = Math.min(fFaultStart + 42, durationInFrames - 30);

  const rawClosingStart = closingScene?.start_frame ?? Math.round(durationInFrames * 0.78);
  const fClosingStart = Math.max(fFaultSettled + 24, Math.min(rawClosingStart, durationInFrames - 20));
  const fClosingSettled = Math.min(fClosingStart + 36, Math.max(fClosingStart + 2, durationInFrames - 1));

  const faultScale = Math.min(1.38, Math.max(1.25, episode.camera_rig?.fault_scale ?? 1.28));
  const faultTx = episode.camera_rig?.fault_translate_x ?? 0;
  const faultTy = episode.camera_rig?.fault_translate_y ?? -90;

  const inputStops = [
    0,
    hookEnd,
    fFaultStart - 12,
    fFaultSettled,
    fClosingStart,
    fClosingSettled,
  ];
  // Guarantee strictly monotonic input stops even on very short preview clips
  for (let i = 1; i < inputStops.length; i++) {
    if (inputStops[i] <= inputStops[i - 1]) {
      inputStops[i] = inputStops[i - 1] + 1;
    }
  }

  const scale = interpolate(
    frame,
    inputStops,
    [1.0, 1.14, 1.2, faultScale, faultScale * 0.97, 1.14],
    {
      easing: easeInOutSine,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  );

  const txBase = interpolate(
    frame,
    inputStops,
    [0, 0, faultTx * 0.25, faultTx, faultTx * 0.85, faultTx * 0.4],
    {
      easing: easeInOutSine,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  );

  const tyBase = interpolate(
    frame,
    inputStops,
    [0, -24, -46, faultTy, faultTy * 0.85, -42],
    {
      easing: easeInOutSine,
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    },
  );

  // 0.25s (15 frames @ 60fps) damped micro-shake right as fault impact lands
  const shakeFrames = Math.round(0.25 * fps);
  let shakeX = 0;
  let shakeY = 0;
  if (frame >= fFaultStart && frame < fFaultStart + shakeFrames) {
    const u = (frame - fFaultStart) / Math.max(1, shakeFrames);
    const decay = (1 - u) * (1 - u);
    shakeX = Math.sin((frame - fFaultStart) * 2.4) * 6.0 * decay;
    shakeY = Math.cos((frame - fFaultStart) * 3.1) * 4.5 * decay;
  }

  const finalTx = txBase + shakeX;
  const finalTy = tyBase + shakeY;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        transform: `translate(${finalTx.toFixed(2)}px, ${finalTy.toFixed(2)}px) scale(${scale.toFixed(4)})`,
        transformOrigin: '50% 48%',
        pointerEvents: 'none',
      }}
    >
      {children}
    </div>
  );
};
