export interface TokenTiming {
  index: number;
  display: string;
  core: string;
  tts_words: string[];
  tts_word_range: [number, number];
  start_ms?: number;
  end_ms?: number;
  start_frame?: number;
  end_frame?: number;
}

export type CalloutTone = 'cyan' | 'amber' | 'green' | 'danger';

export interface SceneCue {
  cue: string;
  phrase: string;
  token_index: number;
  word_index: number;
  start_ms?: number;
  start_frame?: number;
  sfx?: string;
  callout?: string;
  callout_tone?: CalloutTone;
}

export interface SfxEvent {
  sfx: string;
  file: string;
  start_frame: number;
  volume: number;
}

export interface CalloutItem {
  text: string;
  tone: CalloutTone;
  stat?: string;
  start_ms: number;
  end_ms: number;
  start_frame: number;
  end_frame: number;
}

export interface EpisodeSegment {
  id: string;
  phase: 'hook' | 'mechanism' | 'decision' | 'tradeoff' | string;
  hud_label: string;
  callout?: string;
  callout_tone?: CalloutTone;
  stat_badge?: string;
  display_text: string;
  tts_text: string;
  word_range: [number, number];
  tokens: TokenTiming[];
  cues: SceneCue[];
  sfx?: string;
  part?: number | string;
  chapter?: string;
  subscene?: string;
  start_ms?: number;
  speech_start_ms?: number;
  speech_end_ms?: number;
  end_ms?: number;
}

export interface SceneTimelineItem {
  id: string;
  phase: string;
  hud_label: string;
  callout?: string;
  callout_tone?: CalloutTone;
  stat_badge?: string;
  start_ms: number;
  speech_start_ms: number;
  speech_end_ms: number;
  end_ms: number;
  start_frame: number;
  end_frame: number;
}

export interface TimelineToken {
  segment_id: string;
  display: string;
  start_ms: number;
  end_ms: number;
}

export interface EpisodeData {
  generated_at: string;
  date_prefix: string;
  slug: string;
  output_basename: string;
  youtube_title?: string;
  title: string;
  category: string;
  format?: '16:9' | '9:16' | string;
  pipeline_version?: 'v4' | 'v5' | 'v5.1' | string;
  state_lock?: boolean;
  camera_rig?: {
    fault_scene_id?: string;
    fault_scale?: number;
    fault_translate_x?: number;
    fault_translate_y?: number;
  };
  impact_cards?: Array<{
    value: string;
    label: string;
    tone?: 'danger' | 'amber';
    start_frame?: number;
    duration_frames?: number;
    trigger_phrase?: string;
  }>;
  disable_burned_subtitles?: boolean;
  scene_component: string;
  specs: Record<string, string | number>;
  thumbnail?: {
    frame: number;
    headline: string;
    badge?: string;
  };
  video: {
    width: number;
    height: number;
    fps: number;
  };
  display_text: string;
  tts_text: string;
  total_tts_words: number;
  segments: EpisodeSegment[];
  publish: {
    titles?: string[];
    description?: string;
    tags?: string[];
  };
  audio: {
    engine: string;
    voice: string;
    file: string;
    speech_duration_sec: number;
    speech_end_frame?: number;
    loop_tail_frames?: number;
    loop_tail_start_frame?: number;
    total_duration_sec: number;
    duration_in_frames: number;
    voice_settings?: {
      stability: number;
      similarity_boost: number;
      style: number;
      use_speaker_boost: boolean;
      speed: number;
    };
  } | null;
  timeline: {
    fps: number;
    duration_in_frames: number;
    total_duration_sec: number;
    speech_end_frame?: number;
    loop_tail_frames?: number;
    loop_tail_start_frame?: number;
    scenes: SceneTimelineItem[];
    cues: Record<string, {segment_id: string; start_ms: number; start_frame: number}>;
    tokens: TimelineToken[];
    sfx_events?: SfxEvent[];
    callouts?: CalloutItem[];
  } | null;
}
