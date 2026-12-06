import React, {useMemo} from 'react';
import {Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import type {CalloutItem, CalloutTone, EpisodeData, SfxEvent} from '../types/episode';
import {BlueprintGrid} from '../components/BlueprintGrid';
import {CalloutBadge} from '../components/CalloutBadge';
import {DynamicSubtitles} from '../components/DynamicSubtitles';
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
};

const LEGACY_TOP_HEADER_SCENES = new Set([
  'DesmodromicScene',
  'PlanetaryScene',
  'WankelScene',
]);

const SFX_VOLUME_MINUS_22_DB = 0.08;
const LOCK_CUE_PATTERN = /(lock|clamp|brake|clash|impact|snap|latch|danger|service|warn)/i;

function defaultToneForPhase(phase: string): CalloutTone {
  if (phase === 'hook') return 'cyan';
  if (phase === 'decision' || phase === 'tradeoff') return 'amber';
  return 'green';
}

export const EpisodeComposition: React.FC<EpisodeCompositionProps> = ({
  episode = EPISODE_DATA,
}) => {
  const frame = useCurrentFrame();
  const {fps, width, height} = useVideoConfig();
  const currentMs = (frame / fps) * 1000;
  const isLandscape = episode.format === '16:9' || width > height;
  const showBurnedSubtitles = !episode.disable_burned_subtitles && !isLandscape;

  const loopTail = getLoopTailState(episode, frame, fps);
  const scenes = episode.timeline?.scenes ?? [];
  const activeSceneRaw =
    scenes.find((s) => currentMs >= s.start_ms && currentMs < s.end_ms) ?? scenes[scenes.length - 1];
  const currentScene =
    !isLandscape && loopTail.isInTail && loopTail.ease >= 0.5 && scenes.length > 0
      ? scenes[0]
      : activeSceneRaw;

  const SceneComponent = SCENE_REGISTRY[episode.scene_component] ?? GenericMechScene;
  const tokens = episode.timeline?.tokens ?? [];
  const hasBuiltInTopHeader = LEGACY_TOP_HEADER_SCENES.has(episode.scene_component);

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

  // Automatic, missing-file-safe mechanical SFX schedule strictly mixed at -22 dB (volume=0.08)
  const resolvedSfxEvents = useMemo<SfxEvent[]>(() => {
    const out: SfxEvent[] = [];
    const pushDedup = (sfx: string, file: string, startFrame: number) => {
      const sf = Math.max(0, Math.round(startFrame));
      if (out.some((item) => Math.abs(item.start_frame - sf) <= 3)) {
        return;
      }
      out.push({sfx, file, start_frame: sf, volume: SFX_VOLUME_MINUS_22_DB});
    };

    // 1. Every new scene transition gets soft whoosh_mech.wav
    for (let i = 1; i < scenes.length; i++) {
      if (scenes[i].start_frame > 0) {
        pushDedup('whoosh_mech', 'sfx/whoosh_mech.wav', scenes[i].start_frame);
      }
    }

    // 2. Every Callout Badge entry gets mechanical lock/click (or whoosh if aligned with scene start)
    for (let i = 1; i < resolvedCallouts.length; i++) {
      const c = resolvedCallouts[i];
      if (c.start_frame > 0) {
        pushDedup('lock', 'sfx/lock.wav', c.start_frame);
      }
    }

    // 3. Every locking / braking / clamping / decision warning cue gets lock.wav
    for (const [cueName, cueInfo] of Object.entries(episode.timeline?.cues ?? {})) {
      if (LOCK_CUE_PATTERN.test(cueName)) {
        pushDedup('lock', 'sfx/lock.wav', cueInfo.start_frame);
      }
    }

    // 4. Respect explicit timeline sfx_events (capped strictly at 0.08 = -22 dB)
    for (const ev of episode.timeline?.sfx_events ?? []) {
      const normalizedFile =
        ev.sfx === 'mech_click'
          ? 'sfx/lock.wav'
          : ev.file || `sfx/${ev.sfx}.wav`;
      pushDedup(ev.sfx, normalizedFile, ev.start_frame);
    }

    return out.sort((a, b) => a.start_frame - b.start_frame);
  }, [episode.timeline?.cues, episode.timeline?.sfx_events, resolvedCallouts, scenes]);

  return (
    <div style={{position: 'relative', width: '100%', height: '100%', backgroundColor: '#0D1117'}}>
      {episode.audio?.file && <Audio src={staticFile(episode.audio.file)} />}

      {resolvedSfxEvents.map((ev, idx) => (
        <Sequence
          key={`${ev.sfx}-${ev.start_frame}-${idx}`}
          from={ev.start_frame}
          durationInFrames={ev.sfx === 'whoosh_mech' ? 26 : 16}
        >
          <Audio src={staticFile(ev.file)} volume={SFX_VOLUME_MINUS_22_DB} />
        </Sequence>
      ))}

      <BlueprintGrid
        currentScene={currentScene}
        scenes={scenes}
        loopStartFrame={loopTail.loopStartFrame}
      />

      <SceneComponent episode={episode} />

      <CalloutBadge
        callouts={resolvedCallouts}
        loopTailStartFrame={isLandscape ? undefined : loopTail.loopStartFrame}
        topPx={isLandscape ? 42 : hasBuiltInTopHeader ? 1270 : 88}
      />

      {showBurnedSubtitles && (
        <DynamicSubtitles
          tokens={tokens}
          minWordsPerPage={2}
          maxWordsPerPage={3}
          loopTailStartFrame={loopTail.loopStartFrame}
        />
      )}
    </div>
  );
};
