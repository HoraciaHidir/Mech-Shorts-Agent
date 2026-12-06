import React from 'react';
import {Composition, Still} from 'remotion';
import {EpisodeComposition} from './scenes/EpisodeComposition';
import {ThumbnailView} from './scenes/ThumbnailView';
import {EPISODE_DATA} from './generated/episodeData';
import {resolveLoopDurationFrames} from './utils/loopTail';

export const RemotionRoot: React.FC = () => {
  const {fps, totalFrames: durationInFrames} = resolveLoopDurationFrames(EPISODE_DATA);
  const width = EPISODE_DATA.video?.width ?? 1080;
  const height = EPISODE_DATA.video?.height ?? 1920;

  return (
    <>
      <Composition
        id="MechShorts"
        component={EpisodeComposition}
        durationInFrames={durationInFrames}
        fps={fps}
        width={width}
        height={height}
        defaultProps={{
          episode: EPISODE_DATA,
        }}
      />
      <Composition
        id="MechLongDoc"
        component={EpisodeComposition}
        durationInFrames={durationInFrames}
        fps={fps}
        width={1920}
        height={1080}
        defaultProps={{
          episode: EPISODE_DATA,
        }}
      />
      <Still
        id="MechThumbnail"
        component={ThumbnailView}
        width={width}
        height={height}
        defaultProps={{
          episode: EPISODE_DATA,
        }}
      />
    </>
  );
};
