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
import {PureTechWetBeltScene} from './PureTechWetBeltScene';
import {DsgDq200MechatronicScene} from './DsgDq200MechatronicScene';
import {BmwN47RearChainScene} from './BmwN47RearChainScene';
import {DciInjectorRailScene} from './DciInjectorRailScene';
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
  PureTechWetBeltScene,
  DsgDq200MechatronicScene,
  BmwN47RearChainScene,
  DciInjectorRailScene,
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
  const rawHeadline = episode.thumbnail?.headline ?? episode.youtube_title ?? episode.title;
  const headlineWords = rawHeadline.trim().split(/\s+/);
  const portraitHeadline = headlineWords.slice(0, 3).join(' ');
  const badge = episode.thumbnail?.badge ?? episode.category.toUpperCase();
  const isLandscape =
    episode.format === '16:9' ||
    (episode.video?.width ?? 1080) > (episode.video?.height ?? 1920);

  if (!isLandscape) {
    return (
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          backgroundColor: '#070A0F',
          overflow: 'hidden',
          fontFamily: 'Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
        }}
      >
        <BlueprintGrid currentScene={currentScene} scenes={scenes} hideHud />

        {/* Close-up high-contrast mechanical detail */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            transform: 'scale(1.24)',
            transformOrigin: '50% 48%',
          }}
        >
          <SceneComponent episode={episode} overrideFrame={heroFrame} />
        </div>

        {/* High-contrast top/bottom vignette scrim */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(180deg, rgba(7,10,15,0.68) 0%, rgba(7,10,15,0) 24%, rgba(7,10,15,0) 56%, rgba(7,10,15,0.95) 80%, #070A0F 100%)',
            pointerEvents: 'none',
          }}
        />

        {/* Giant 3-word max cover headline (zero small badges/subtitles) */}
        <div
          style={{
            position: 'absolute',
            left: 48,
            right: 48,
            bottom: 105,
            backgroundColor: 'rgba(12, 8, 10, 0.94)',
            border: '4px solid #FF2A2A',
            borderLeftWidth: 16,
            borderRadius: 24,
            padding: '28px 34px',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.92), 0 0 42px rgba(255, 42, 42, 0.38)',
          }}
        >
          <div
            style={{
              color: '#FFFFFF',
              fontSize: 90,
              fontWeight: 900,
              lineHeight: 1.15,
              textAlign: 'center',
              letterSpacing: '-0.025em',
              textTransform: 'uppercase',
              textShadow: '0 6px 24px rgba(0, 0, 0, 0.85)',
            }}
          >
            {portraitHeadline}
          </div>
        </div>
      </div>
    );
  }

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

      {/* High-Contrast 16:9 Landscape YouTube Cover Hook Banner */}
      <div
        style={{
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
        }}
      >
        <div
          style={{
            padding: '10px 24px',
            borderRadius: 999,
            backgroundColor: '#F7C948',
            color: '#0D1117',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 24,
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
            fontSize: 42,
            fontWeight: 900,
            lineHeight: 1.12,
            textAlign: 'right',
            letterSpacing: '-0.02em',
          }}
        >
          {rawHeadline}
        </div>
      </div>
    </div>
  );
};
