import React, {useMemo} from 'react';
import {Audio, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import type {CalloutItem, CalloutTone, EpisodeData, SfxEvent} from '../types/episode';
import {BlueprintGrid} from '../components/BlueprintGrid';
import {CalloutBadge} from '../components/CalloutBadge';
import {DynamicCameraRig} from '../components/DynamicCameraRig';
import {DynamicSubtitles} from '../components/DynamicSubtitles';
import {ImpactCalloutCard, resolveImpactCards} from '../components/ImpactCalloutCard';
import {TorsenScene} from './TorsenScene';
import {DesmodromicScene} from './DesmodromicScene';
import {PlanetaryScene} from './PlanetaryScene';
import {WankelScene} from './WankelScene';
import {GenericMechScene} from './GenericMechScene';
import {TurboStopScene} from './TurboStopScene';
import {IdleRpmScene} from './IdleRpmScene';
import {ExhaustWaterScene} from './ExhaustWaterScene';
import {OilViscosityScene} from './OilViscosityScene';
import {CoastNeutralScene} from './CoastNeutralScene';
import {ColdStartScene} from './ColdStartScene';
import {SynchromeshScene} from './SynchromeshScene';
import {AbsBrakeScene} from './AbsBrakeScene';
import {ClutchSlipScene} from './ClutchSlipScene';
import {PowerSteeringScene} from './PowerSteeringScene';
import {StopStartScene} from './StopStartScene';
import {AcCompressorScene} from './AcCompressorScene';
import {FuelPumpScene} from './FuelPumpScene';
import {DctClutchScene} from './DctClutchScene';
import {TirePressureScene} from './TirePressureScene';
import {ParkPawlScene} from './ParkPawlScene';
import {BrakeFluidBoilScene} from './BrakeFluidBoilScene';
import {EngineOverheatScene} from './EngineOverheatScene';
import {GlowPlugScene} from './GlowPlugScene';
import {EspTractionScene} from './EspTractionScene';
import {DpfRegenScene} from './DpfRegenScene';
import {ValveSeatRecessionScene} from './ValveSeatRecessionScene';
import {EngineLuggingScene} from './EngineLuggingScene';
import {ShockAbsorberScene} from './ShockAbsorberScene';
import {TimingBeltClashScene} from './TimingBeltClashScene';
import {WheelBalanceScene} from './WheelBalanceScene';
import {HandbrakeFreezeScene} from './HandbrakeFreezeScene';
import {OilSludgeScene} from './OilSludgeScene';
import {AlternatorChargeScene} from './AlternatorChargeScene';
import {TireWearProfileScene} from './TireWearProfileScene';
import {EgrValveScene} from './EgrValveScene';
import {BrakeDiscWarpScene} from './BrakeDiscWarpScene';
import {SparkPlugGapScene} from './SparkPlugGapScene';
import {AirFilterFlowScene} from './AirFilterFlowScene';
import {LugNutTorqueScene} from './LugNutTorqueScene';
import {WasherPumpFreezeScene} from './WasherPumpFreezeScene';
import {AtfOilWearScene} from './AtfOilWearScene';
import {InjectorSprayScene} from './InjectorSprayScene';
import {CvJointBootScene} from './CvJointBootScene';
import {RadiatorFanThermostatScene} from './RadiatorFanThermostatScene';
import {LongDocMechanicalAnatomyScene} from './LongDocMechanicalAnatomyScene';
import {OverfillOilFoamScene} from './OverfillOilFoamScene';
import {DualMassFlywheelScene} from './DualMassFlywheelScene';
import {PureTechWetBeltScene} from './PureTechWetBeltScene';
import {DsgDq200MechatronicScene} from './DsgDq200MechatronicScene';
import {BmwN47RearChainScene} from './BmwN47RearChainScene';
import {DciInjectorRailScene} from './DciInjectorRailScene';
import {EPISODE_DATA} from '../generated/episodeData';
import {getLoopTailState} from '../utils/loopTail';

interface EpisodeCompositionProps {
  episode?: EpisodeData;
}

const SCENE_REGISTRY: Record<string, React.FC<{episode: EpisodeData}>> = {
  TorsenScene,
  DesmodromicScene,
  PlanetaryScene,
  WankelScene,
  GenericMechScene,
  TurboStopScene,
  IdleRpmScene,
  ExhaustWaterScene,
  OilViscosityScene,
  CoastNeutralScene,
  ColdStartScene,
  SynchromeshScene,
  AbsBrakeScene,
  ClutchSlipScene,
  PowerSteeringScene,
  StopStartScene,
  AcCompressorScene,
  FuelPumpScene,
  DctClutchScene,
  TirePressureScene,
  ParkPawlScene,
  BrakeFluidBoilScene,
  EngineOverheatScene,
  GlowPlugScene,
  EspTractionScene,
  DpfRegenScene,
  ValveSeatRecessionScene,
  EngineLuggingScene,
  ShockAbsorberScene,
  TimingBeltClashScene,
  WheelBalanceScene,
  HandbrakeFreezeScene,
  OilSludgeScene,
  AlternatorChargeScene,
  TireWearProfileScene,
  EgrValveScene,
  BrakeDiscWarpScene,
  SparkPlugGapScene,
  AirFilterFlowScene,
  LugNutTorqueScene,
  WasherPumpFreezeScene,
  AtfOilWearScene,
  InjectorSprayScene,
  CvJointBootScene,
  RadiatorFanThermostatScene,
  LongDocMechanicalAnatomyScene,
  OverfillOilFoamScene,
  DualMassFlywheelScene,
  PureTechWetBeltScene,
  DsgDq200MechatronicScene,
  BmwN47RearChainScene,
  DciInjectorRailScene,
};

const LEGACY_TOP_HEADER_SCENES = new Set([
  'DesmodromicScene',
  'PlanetaryScene',
  'WankelScene',
]);

const SFX_VOLUME_MINUS_22_DB = 0.08;
const BG_LOOP_VOLUME = 0.08; // -22 dB to -24 dB bed under 0 dB narrator
const SFX_V51_WHOOSH_VOLUME = 0.22; // ~ -13.2 dB
const SFX_V51_ALERT_VOLUME = 0.24; // ~ -12.4 dB
const SFX_V51_TICK_VOLUME = 0.18; // ~ -14.9 dB
const LOCK_CUE_PATTERN = /(lock|clamp|brake|clash|impact|snap|latch|danger|service|warn|clog|0bar|cost)/i;

function defaultToneForPhase(phase: string): CalloutTone {
  if (phase === 'hook') return 'cyan';
  if (phase === 'decision' || phase === 'tradeoff') return 'amber';
  return 'green';
}

export const EpisodeComposition: React.FC<EpisodeCompositionProps> = ({
  episode = EPISODE_DATA,
}) => {
  const frame = useCurrentFrame();
  const {fps, width, height, durationInFrames} = useVideoConfig();
  const currentMs = (frame / fps) * 1000;
  const isLandscape = episode.format === '16:9' || width > height;
  const showBurnedSubtitles = !episode.disable_burned_subtitles && !isLandscape;

  const loopTail = getLoopTailState(episode, frame, fps);
  const scenes = episode.timeline?.scenes ?? [];
  const activeSceneRaw =
    scenes.find((s) => currentMs >= s.start_ms && currentMs < s.end_ms) ?? scenes[scenes.length - 1];
  const isStateLocked =
    !isLandscape &&
    (episode.pipeline_version === 'v5' ||
      episode.pipeline_version === 'v5.1' ||
      episode.state_lock === true);
  const currentScene =
    !isLandscape && !isStateLocked && loopTail.isInTail && loopTail.ease >= 0.5 && scenes.length > 0
      ? scenes[0]
      : activeSceneRaw;

  const SceneComponent = SCENE_REGISTRY[episode.scene_component] ?? GenericMechScene;
  const tokens = episode.timeline?.tokens ?? [];
  const hasBuiltInTopHeader = LEGACY_TOP_HEADER_SCENES.has(episode.scene_component);
  const impactCards = useMemo(() => resolveImpactCards(episode, fps), [episode, fps]);

  // Resolve Giant Callout Badges ("Dev Vurgu Etiketleri") every 3-5s
  const resolvedCallouts = useMemo<CalloutItem[]>(() => {
    if (episode.timeline?.callouts && episode.timeline.callouts.length > 0) {
      return episode.timeline.callouts;
    }
    return scenes.map((sc) => ({
      text: (
        sc.callout ||
        sc.hud_label.replace(/^\d+\s*\/\/\s*/, '').trim()
      ).toUpperCase(),
      tone: sc.callout_tone ?? defaultToneForPhase(sc.phase),
      stat: sc.stat_badge,
      start_ms: sc.start_ms,
      end_ms: sc.end_ms,
      start_frame: sc.start_frame,
      end_frame: sc.end_frame,
    }));
  }, [episode.timeline?.callouts, scenes]);

  // Mechanical SFX schedule:
  // - 9:16 V5.1: uses audio/sfx_*.wav at -12 dB to -15 dB only on phase changes, hook tick, and fault impacts.
  // - 16:9 Landscape: preserves -22 dB sfx/whoosh_mech.wav & sfx/lock.wav.
  const resolvedSfxEvents = useMemo<SfxEvent[]>(() => {
    if (!isLandscape) {
      const out: SfxEvent[] = [];
      const priorityOf = (sfx: string) =>
        sfx === 'sfx_alert_hit' ? 3 : sfx === 'sfx_whoosh' ? 2 : 1;

      const pushV51 = (sfx: string, file: string, startFrame: number, volume: number) => {
        const sf = Math.max(0, Math.round(startFrame));
        const clashIdx = out.findIndex((item) => Math.abs(item.start_frame - sf) <= 4);
        if (clashIdx >= 0) {
          if (priorityOf(sfx) > priorityOf(out[clashIdx].sfx)) {
            out[clashIdx] = {sfx, file, start_frame: sf, volume};
          }
          return;
        }
        out.push({sfx, file, start_frame: sf, volume});
      };

      // 1. Subtle mechanical detent tick on initial 0..2s hook
      pushV51('sfx_tick_mech', 'audio/sfx_tick_mech.wav', 0, SFX_V51_TICK_VOLUME);

      // 2. Scene phase transitions & danger fault impact hits
      for (let i = 1; i < scenes.length; i++) {
        const sc = scenes[i];
        if (sc.start_frame > 0) {
          if (sc.callout_tone === 'danger') {
            pushV51('sfx_alert_hit', 'audio/sfx_alert_hit.wav', sc.start_frame, SFX_V51_ALERT_VOLUME);
          } else {
            pushV51('sfx_whoosh', 'audio/sfx_whoosh.wav', sc.start_frame, SFX_V51_WHOOSH_VOLUME);
          }
        }
      }

      // 3. Impact Callout Cards trigger punchy alert hit
      for (const card of impactCards) {
        if (card.startFrame > 0) {
          pushV51('sfx_alert_hit', 'audio/sfx_alert_hit.wav', card.startFrame, SFX_V51_ALERT_VOLUME);
        }
      }

      // 4. Locking / clogging / cost cues
      for (const [cueName, cueInfo] of Object.entries(episode.timeline?.cues ?? {})) {
        if (LOCK_CUE_PATTERN.test(cueName)) {
          pushV51('sfx_alert_hit', 'audio/sfx_alert_hit.wav', cueInfo.start_frame, SFX_V51_ALERT_VOLUME);
        }
      }

      return out.sort((a, b) => a.start_frame - b.start_frame);
    }

    const out: SfxEvent[] = [];
    const pushDedup = (sfx: string, file: string, startFrame: number) => {
      const sf = Math.max(0, Math.round(startFrame));
      if (out.some((item) => Math.abs(item.start_frame - sf) <= 3)) {
        return;
      }
      out.push({sfx, file, start_frame: sf, volume: SFX_VOLUME_MINUS_22_DB});
    };

    for (let i = 1; i < scenes.length; i++) {
      if (scenes[i].start_frame > 0) {
        pushDedup('whoosh_mech', 'sfx/whoosh_mech.wav', scenes[i].start_frame);
      }
    }

    for (let i = 1; i < resolvedCallouts.length; i++) {
      const c = resolvedCallouts[i];
      if (c.start_frame > 0) {
        pushDedup('lock', 'sfx/lock.wav', c.start_frame);
      }
    }

    for (const [cueName, cueInfo] of Object.entries(episode.timeline?.cues ?? {})) {
      if (LOCK_CUE_PATTERN.test(cueName)) {
        pushDedup('lock', 'sfx/lock.wav', cueInfo.start_frame);
      }
    }

    for (const ev of episode.timeline?.sfx_events ?? []) {
      const normalizedFile =
        ev.sfx === 'mech_click'
          ? 'sfx/lock.wav'
          : ev.file || `sfx/${ev.sfx}.wav`;
      pushDedup(ev.sfx, normalizedFile, ev.start_frame);
    }

    return out.sort((a, b) => a.start_frame - b.start_frame);
  }, [episode.timeline?.cues, episode.timeline?.sfx_events, impactCards, isLandscape, resolvedCallouts, scenes]);

  const fadeInFrames = Math.round(0.3 * fps);
  const fadeOutFrames = Math.round(0.5 * fps);
  const fadeOutStart = Math.max(fadeInFrames + 1, durationInFrames - fadeOutFrames);
  const bgTensionVolume = (f: number) => {
    const fadeIn = interpolate(f, [0, fadeInFrames], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const fadeOut = interpolate(f, [fadeOutStart, Math.max(fadeOutStart + 1, durationInFrames - 1)], [1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    return BG_LOOP_VOLUME * fadeIn * fadeOut;
  };

  const alertBorderOpacity =
    !isLandscape && (frame < 120 || currentScene?.callout_tone === 'danger')
      ? 0.35 + 0.25 * (0.5 + 0.5 * Math.cos(frame * 0.28))
      : 0;

  const narratorEndFadeStart = Math.max(1, durationInFrames - 6);
  const narratorVolume = (f: number) =>
    interpolate(f, [narratorEndFadeStart, Math.max(narratorEndFadeStart + 1, durationInFrames - 1)], [1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });

  return (
    <div style={{position: 'relative', width: '100%', height: '100%', backgroundColor: isLandscape ? '#0D1117' : '#070A0F', overflow: 'hidden'}}>
      {/* Main narrator voiceover kept cleanly at 0 dB reference with micro end-clip fade */}
      {episode.audio?.file && <Audio src={staticFile(episode.audio.file)} volume={narratorVolume} />}

      {/* V5.1 low-level dark tension bed (-22 to -24 dB under narrator, 0.3s fade-in / 0.5s fade-out) */}
      {!isLandscape && (
        <Audio loop src={staticFile('audio/bg_tension_loop.wav')} volume={bgTensionVolume} />
      )}

      {resolvedSfxEvents.map((ev, idx) => (
        <Sequence
          key={`${ev.sfx}-${ev.start_frame}-${idx}`}
          from={ev.start_frame}
          durationInFrames={
            ev.sfx === 'sfx_alert_hit'
              ? 42
              : ev.sfx === 'sfx_whoosh' || ev.sfx === 'whoosh_mech'
                ? 26
                : 16
          }
        >
          <Audio src={staticFile(ev.file)} volume={ev.volume} />
        </Sequence>
      ))}

      <BlueprintGrid
        currentScene={currentScene}
        scenes={scenes}
        loopStartFrame={isStateLocked ? undefined : loopTail.loopStartFrame}
      />

      <DynamicCameraRig episode={episode} isLandscape={isLandscape}>
        <SceneComponent episode={episode} />
      </DynamicCameraRig>

      {alertBorderOpacity > 0 && (
        <div
          style={{
            position: 'absolute',
            inset: 14,
            borderRadius: 26,
            border: `4px solid rgba(255, 42, 42, ${alertBorderOpacity.toFixed(3)})`,
            boxShadow: `inset 0 0 48px rgba(255, 42, 42, ${(alertBorderOpacity * 0.45).toFixed(3)})`,
            pointerEvents: 'none',
          }}
        />
      )}

      <CalloutBadge
        callouts={resolvedCallouts}
        loopTailStartFrame={isLandscape || isStateLocked ? undefined : loopTail.loopStartFrame}
        topPx={isLandscape ? 42 : hasBuiltInTopHeader ? 1270 : 132}
        showStat={isLandscape}
      />

      <ImpactCalloutCard episode={episode} isLandscape={isLandscape} cards={impactCards} />

      {showBurnedSubtitles && (
        <DynamicSubtitles
          tokens={tokens}
          minWordsPerPage={2}
          maxWordsPerPage={3}
          loopTailStartFrame={isStateLocked ? undefined : loopTail.loopStartFrame}
        />
      )}
    </div>
  );
};
