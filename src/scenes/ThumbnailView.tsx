import React from 'react';
import type {EpisodeData} from '../types/episode';
import {BlueprintGrid} from '../components/BlueprintGrid';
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

interface ThumbnailViewProps {
  episode?: EpisodeData;
}

const SCENE_REGISTRY: Record<string, React.FC<{episode: EpisodeData; overrideFrame?: number}>> = {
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

export const ThumbnailView: React.FC<ThumbnailViewProps> = ({
  episode = EPISODE_DATA,
}) => {
  const scenes = episode.timeline?.scenes ?? [];
  const heroFrame =
    episode.thumbnail?.frame ??
    Math.round((episode.audio?.duration_in_frames ?? 1800) * 0.45);
  const heroMs = (heroFrame / (episode.video?.fps ?? 60)) * 1000;
  const currentScene =
    scenes.find((s) => heroMs >= s.start_ms && heroMs < s.end_ms) ?? scenes[1] ?? scenes[0];

  const SceneComponent = SCENE_REGISTRY[episode.scene_component] ?? GenericMechScene;
  const headline = episode.thumbnail?.headline ?? episode.youtube_title ?? episode.title;
  const badge = episode.thumbnail?.badge ?? episode.category.toUpperCase();
  const isLandscape =
    episode.format === '16:9' ||
    (episode.video?.width ?? 1080) > (episode.video?.height ?? 1920);

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        backgroundColor: '#0D1117',
        overflow: 'hidden',
        fontFamily: 'Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
      }}
    >
      <BlueprintGrid currentScene={currentScene} scenes={scenes} />

      <SceneComponent episode={episode} overrideFrame={heroFrame} />

      {/* High-Contrast YouTube Cover Hook Banner (Scaled for 16:9 Landscape vs 9:16 Portrait) */}
      <div
        style={
          isLandscape
            ? {
                position: 'absolute',
                left: 56,
                right: 56,
                top: 820,
                bottom: 40,
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 28,
                backgroundColor: 'rgba(13, 17, 23, 0.96)',
                border: '3px solid #F7C948',
                borderRadius: 22,
                padding: '18px 36px',
                boxShadow: '0 20px 55px rgba(0, 0, 0, 0.85), 0 0 36px rgba(247, 201, 72, 0.22)',
              }
            : {
                position: 'absolute',
                left: 52,
                right: 52,
                top: 1455,
                bottom: 84,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 18,
                backgroundColor: 'rgba(13, 17, 23, 0.94)',
                border: '3px solid #F7C948',
                borderRadius: 28,
                padding: '28px 36px',
                boxShadow: '0 20px 55px rgba(0, 0, 0, 0.85), 0 0 36px rgba(247, 201, 72, 0.18)',
              }
        }
      >
        <div
          style={{
            padding: isLandscape ? '10px 24px' : '8px 24px',
            borderRadius: 999,
            backgroundColor: '#F7C948',
            color: '#0D1117',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: isLandscape ? 24 : 28,
            fontWeight: 900,
            letterSpacing: '0.04em',
            flexShrink: 0,
          }}
        >
          {badge}
        </div>
        <div
          style={{
            color: '#F0F6FC',
            fontSize: isLandscape ? 42 : 58,
            fontWeight: 900,
            lineHeight: 1.12,
            textAlign: isLandscape ? 'right' : 'center',
            letterSpacing: '-0.02em',
          }}
        >
          {headline}
        </div>
      </div>
    </div>
  );
};
