export type AspectRatio = '16:9' | '9:16' | '1:1';
export type StudioTab = 'studio' | 'library' | 'models' | 'guide';
export type GenerationMode = 'motion-graphics' | 'auto-vfx' | 'hybrid';

export type ColorLut =
  | 'none'
  | 'cinema-teal-orange'
  | 'noir-mono'
  | 'vintage-warm'
  | 'neon-contrast'
  | 'emerald-matrix'
  | 'bleach-bypass';

export type ClipTransitionType = 'fade' | 'slide' | 'wipe' | 'flip' | 'iris' | 'cut';

export interface VfxConfig {
  shake: number;      // 0..100
  zoomPulse: number;  // 0..100
  kenBurns: number;   // 0..100
  glow: number;       // 0..100
  glitch: number;     // 0..100
  blur: number;       // 0..100
  vignette: number;   // 0..100
  filmGrain: number;  // 0..100
  particles: number;  // 0..100
  colorLut: ColorLut;
  speed: number;      // 0.25..2.5
}

export type ClipKind = 'opus-motion' | 'image' | 'video' | 'text-overlay';

export interface TimelineClip {
  id: string;
  name: string;
  track: 0 | 1; // 0 = Main visual track, 1 = Overlay/Motion/Text track
  kind: ClipKind;
  startSec: number;
  durationSec: number;
  // Opus motion properties
  motionId?: string;
  motionProps?: Record<string, unknown>;
  // Real media properties
  mediaSrc?: string;
  mediaOffsetSec?: number;
  // Text overlay properties
  overlayText?: string;
  overlaySubtext?: string;
  textColor?: string;
  accentColor?: string;
  // Transitions & Opus StyleFrame
  transition: ClipTransitionType;
  transitionSec: number;
  opusStyleId?: string | null;
  // Auto-VFX stack
  vfx: VfxConfig;
}

export type AudioPreset =
  | 'whoosh'
  | 'impact'
  | 'riser'
  | 'glitch-zap'
  | 'ui-click'
  | 'sub-drop'
  | 'chime'
  | 'synth-pulse'
  | 'ambient-pad'
  | 'driving-beat'
  | 'custom';

export interface AudioClip {
  id: string;
  name: string;
  kind: 'sfx' | 'bgm';
  preset: AudioPreset;
  customSrc?: string;
  startSec: number;
  durationSec: number;
  volume: number; // 0..1.5
  fadeInSec: number;
  fadeOutSec: number;
  muted: boolean;
  solo: boolean;
}

export interface VideoProject {
  id: string;
  title: string;
  aspectRatio: AspectRatio;
  fps: number;
  background: string;
  globalStyleId?: string | null;
  clips: TimelineClip[];
  audioClips: AudioClip[];
}

export interface MediaAsset {
  id: string;
  name: string;
  kind: 'image' | 'video' | 'audio';
  src: string;
  sourceType: 'generated' | 'opus-demo' | 'uploaded';
  durationSec?: number;
}

export interface ReferenceLinkItem {
  id: string;
  url: string;
  label: string;
  notes: string;
}

export interface ReferenceSceneCue {
  role: string;
  durationSec: number;
  sourceRefLabel?: string;
  motionHint: string;
  vfxHint: string;
  sfxHint: string;
}

export interface VideoPlanChapter {
  title: string;
  startSec: number;
  durationSec: number;
  purpose: string;
  visualApproach: string;
  storyBeats: string[];
}

export interface VideoPlan {
  title: string;
  logline: string;
  targetDurationSec: number;
  audience: string;
  narrativeArc: string;
  visualStyle: string;
  audioDirection: string;
  chapters: VideoPlanChapter[];
}

export interface ReferenceBlueprint {
  summary: string;
  hookStyle: string;
  avgShotSec: number;
  pacingBpm: number;
  recommendedAspectRatio: AspectRatio;
  motionStyle: string;
  vfxIntensity: 'subtle' | 'medium' | 'high';
  colorMood: string;
  audioMood: string;
  scenes: ReferenceSceneCue[];
}

export interface FetchedModel {
  id: string;
  name: string;
  owned_by?: string;
}

export interface ProviderProfile {
  id: string;
  name: string;
  kind: 'gemini-default' | 'openai-compatible';
  baseUrl: string;
  apiKey: string;
  fetchedModels: FetchedModel[];
  selectedPlannerModel: string;
  selectedMediaModel: string;
  lastCheckedAt?: string;
  status: 'untested' | 'connected' | 'error';
  statusMessage?: string;
}

export interface OpusCatalogItem {
  id: string;
  title: string;
  category: string;
  description: string;
  useFor: string;
  durationInFrames: number;
  tags: string[];
  overlay: boolean;
  overlayProps: Record<string, unknown> | null;
  takesImage: boolean;
  imageProps: string[];
  takesText: boolean;
  textProps: string[];
  colorProps: string[];
  loopable: boolean;
  bestLength: number;
  mood: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  modelUsed?: string;
}
