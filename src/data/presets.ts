import catalogLiteJson from '../opus-motion/data/catalog-lite.json';
import stylesJson from '../opus-motion/data/styles.json';
import transitionsJson from '../opus-motion/data/transitions.json';
import type {
  AspectRatio,
  GenerationMode,
  MediaAsset,
  OpusCatalogItem,
  ProviderProfile,
  VfxConfig,
  VideoProject,
} from '../types/studio';

export const OPUS_CATALOG: OpusCatalogItem[] = catalogLiteJson as OpusCatalogItem[];

export const OPUS_STYLES: Array<{ id: string; title: string; category?: string }> = (
  Array.isArray(stylesJson) ? stylesJson : (stylesJson as { styles?: Array<{ id: string; title: string; category?: string }> }).styles ?? []
).map((s: any) => ({
  id: String(s.id ?? s),
  title: String(s.title ?? s.id ?? s),
  category: s.category ? String(s.category) : undefined,
}));

export const OPUS_TRANSITIONS: string[] = Array.isArray(transitionsJson)
  ? (transitionsJson as any[]).map((t) => String(t.id ?? t.type ?? t))
  : ['fade', 'slide', 'wipe', 'flip', 'iris', 'cut'];

export const ASPECT_DIMENSIONS: Record<AspectRatio, { width: number; height: number; label: string }> = {
  '16:9': { width: 1280, height: 720, label: '16:9 Landscape' },
  '9:16': { width: 720, height: 1280, label: '9:16 Vertical' },
  '1:1': { width: 1080, height: 1080, label: '1:1 Square' },
};

export const DEFAULT_VFX: VfxConfig = {
  shake: 0,
  zoomPulse: 0,
  kenBurns: 0,
  glow: 0,
  glitch: 0,
  blur: 0,
  vignette: 18,
  filmGrain: 8,
  particles: 0,
  colorLut: 'none',
  speed: 1,
};

export const VFX_PRESETS: Array<{ id: string; name: string; vfx: Partial<VfxConfig> }> = [
  {
    id: 'clean',
    name: 'Clean Studio',
    vfx: { shake: 0, zoomPulse: 10, kenBurns: 20, glow: 10, glitch: 0, blur: 0, vignette: 18, filmGrain: 8, particles: 0, colorLut: 'none' },
  },
  {
    id: 'kinetic-pop',
    name: 'Kinetic Pop',
    vfx: { shake: 12, zoomPulse: 45, kenBurns: 25, glow: 25, glitch: 8, blur: 0, vignette: 24, filmGrain: 10, particles: 35, colorLut: 'neon-contrast' },
  },
  {
    id: 'cyber-glitch',
    name: 'Cyber Glitch',
    vfx: { shake: 28, zoomPulse: 35, kenBurns: 15, glow: 40, glitch: 65, blur: 6, vignette: 40, filmGrain: 25, particles: 45, colorLut: 'emerald-matrix' },
  },
  {
    id: 'cinema-grade',
    name: 'Cinema Grade',
    vfx: { shake: 4, zoomPulse: 0, kenBurns: 45, glow: 18, glitch: 0, blur: 0, vignette: 45, filmGrain: 28, particles: 20, colorLut: 'cinema-teal-orange' },
  },
  {
    id: 'noir-editorial',
    name: 'Noir Editorial',
    vfx: { shake: 0, zoomPulse: 0, kenBurns: 30, glow: 8, glitch: 0, blur: 0, vignette: 55, filmGrain: 42, particles: 0, colorLut: 'noir-mono' },
  },
];

export const BUILTIN_MEDIA_LIBRARY: MediaAsset[] = [
  {
    id: 'media-hardware',
    name: 'Auralis Synth Hardware',
    kind: 'image',
    src: '/src/assets/images/broll_studio_hardware_1795873302443.jpg',
    sourceType: 'generated',
  },
  {
    id: 'media-tokyo',
    name: 'Tokyo Rain Night',
    kind: 'image',
    src: '/src/assets/images/broll_urban_night_1795873301890.jpg',
    sourceType: 'generated',
  },
  {
    id: 'media-alpine',
    name: 'Alpine Golden Aerial',
    kind: 'image',
    src: '/src/assets/images/broll_mountain_aerial_1795873303382.jpg',
    sourceType: 'generated',
  },
  {
    id: 'media-director',
    name: 'Cinema Rig Portrait',
    kind: 'image',
    src: '/src/assets/images/broll_creator_portrait_1795873303478.jpg',
    sourceType: 'generated',
  },
  {
    id: 'media-opus-city',
    name: 'Opus City Skyline',
    kind: 'image',
    src: '/demo/city.jpg',
    sourceType: 'opus-demo',
  },
  {
    id: 'media-opus-desert',
    name: 'Opus Desert Dunes',
    kind: 'image',
    src: '/demo/desert.jpg',
    sourceType: 'opus-demo',
  },
  {
    id: 'media-opus-jellyfish',
    name: 'Opus Bioluminescent',
    kind: 'image',
    src: '/demo/jellyfish.jpg',
    sourceType: 'opus-demo',
  },
  {
    id: 'media-opus-lighthouse',
    name: 'Opus Coastal Lighthouse',
    kind: 'image',
    src: '/demo/lighthouse.jpg',
    sourceType: 'opus-demo',
  },
];

export const DEFAULT_PROVIDER_PROFILES: ProviderProfile[] = [
  {
    id: 'gemini-default',
    name: 'Gemini Server Default',
    kind: 'gemini-default',
    baseUrl: '/api/ai/plan',
    apiKey: '',
    fetchedModels: [{ id: 'gemini-4-hydrogen', name: 'Gemini server runtime', owned_by: 'google' }],
    selectedPlannerModel: 'gemini-4-hydrogen',
    selectedMediaModel: 'gemini-4-hydrogen',
    status: 'untested',
    statusMessage: 'Uses the server runtime secret; verify before use',
  },
  {
    id: 'openrouter', name: 'OpenRouter', kind: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1', apiKey: '',
    fetchedModels: [], selectedPlannerModel: '', selectedMediaModel: '', status: 'untested', statusMessage: 'Add API key, then fetch models',
  },
  {
    id: 'groq', name: 'Groq', kind: 'openai-compatible', baseUrl: 'https://api.groq.com/openai/v1', apiKey: '',
    fetchedModels: [], selectedPlannerModel: '', selectedMediaModel: '', status: 'untested', statusMessage: 'Add API key, then fetch models',
  },
  {
    id: 'gemini-byo', name: 'Gemini API (BYOK)', kind: 'openai-compatible', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', apiKey: '',
    fetchedModels: [], selectedPlannerModel: '', selectedMediaModel: '', status: 'untested', statusMessage: 'Add Google AI API key, then fetch models',
  },
  {
    id: 'apiqik', name: 'APIQik', kind: 'openai-compatible', baseUrl: 'https://api.apiqik.com/v1', apiKey: '',
    fetchedModels: [], selectedPlannerModel: '', selectedMediaModel: '', status: 'untested', statusMessage: 'Add API key, then fetch models',
  },
  {
    id: 'tokenharbor', name: 'TokenHarbor', kind: 'openai-compatible', baseUrl: 'https://tokenharbor.ai/v1', apiKey: '',
    fetchedModels: [], selectedPlannerModel: '', selectedMediaModel: '', status: 'untested', statusMessage: 'Add API key, then fetch models',
  },
];

export const INITIAL_PROJECT: VideoProject = {
  id: 'proj-auralis-launch',
  title: 'Auralis Synth Launch Reel',
  aspectRatio: '16:9',
  fps: 30,
  background: '#0B0D11',
  globalStyleId: null,
  clips: [
    {
      id: 'clip-1',
      name: 'Hook: Kinetic Intro',
      track: 0,
      kind: 'opus-motion',
      startSec: 0,
      durationSec: 3.5,
      motionId: 'blur-in-title',
      motionProps: {
        title: 'AURALIS MK II',
        subtitle: 'TACTILE ANALOG SYNTHESIS',
        accent: '#3B82F6',
      },
      transition: 'fade',
      transitionSec: 0.4,
      vfx: {
        ...DEFAULT_VFX,
        zoomPulse: 22,
        glow: 20,
        vignette: 25,
        particles: 25,
      },
    },
    {
      id: 'clip-2',
      name: 'B-Roll: Hardware Macro',
      track: 0,
      kind: 'image',
      startSec: 3.5,
      durationSec: 4.0,
      mediaSrc: '/src/assets/images/broll_studio_hardware_1795873302443.jpg',
      transition: 'slide',
      transitionSec: 0.45,
      vfx: {
        ...DEFAULT_VFX,
        kenBurns: 55,
        shake: 8,
        glow: 18,
        vignette: 38,
        filmGrain: 22,
        colorLut: 'cinema-teal-orange',
      },
    },
    {
      id: 'clip-3',
      name: 'Telemetry Counter',
      track: 0,
      kind: 'opus-motion',
      startSec: 7.5,
      durationSec: 3.5,
      motionId: 'number-counter',
      motionProps: {
        label: 'PRESETS INCLUDED',
        unit: '+',
        keyframes: [
          [0, 0],
          [75, 1240],
        ],
      },
      transition: 'wipe',
      transitionSec: 0.35,
      vfx: {
        ...DEFAULT_VFX,
        zoomPulse: 15,
        glow: 15,
        particles: 15,
      },
    },
    {
      id: 'clip-4',
      name: 'Atmosphere & Finale',
      track: 0,
      kind: 'image',
      startSec: 11.0,
      durationSec: 3.5,
      mediaSrc: '/src/assets/images/broll_urban_night_1795873301890.jpg',
      transition: 'fade',
      transitionSec: 0.4,
      vfx: {
        ...DEFAULT_VFX,
        kenBurns: 40,
        glitch: 18,
        glow: 25,
        vignette: 42,
        colorLut: 'neon-contrast',
      },
    },
    {
      id: 'clip-ov-1',
      name: 'Lower-Third Callout',
      track: 1,
      kind: 'text-overlay',
      startSec: 3.8,
      durationSec: 3.4,
      overlayText: 'ANODIZED CHASSIS · ZERO LATENCY DSP',
      overlaySubtext: '16-STEP HARDWARE SEQUENCER',
      textColor: '#F8FAFC',
      accentColor: '#3B82F6',
      transition: 'fade',
      transitionSec: 0.3,
      vfx: { ...DEFAULT_VFX, vignette: 0, filmGrain: 0 },
    },
    {
      id: 'clip-ov-2',
      name: 'Finale Title Overlay',
      track: 1,
      kind: 'text-overlay',
      startSec: 11.3,
      durationSec: 3.0,
      overlayText: 'AVAILABLE NOVEMBER 2026',
      overlaySubtext: 'KINEO HARDWARE EDITION',
      textColor: '#F8FAFC',
      accentColor: '#F59E0B',
      transition: 'fade',
      transitionSec: 0.3,
      vfx: { ...DEFAULT_VFX, vignette: 0, filmGrain: 0 },
    },
  ],
  audioClips: [
    {
      id: 'aud-bgm-1',
      name: 'Synth Pulse Bed',
      kind: 'bgm',
      preset: 'synth-pulse',
      startSec: 0,
      durationSec: 14.5,
      volume: 0.38,
      fadeInSec: 0.6,
      fadeOutSec: 1.4,
      muted: false,
      solo: false,
    },
    {
      id: 'aud-sfx-1',
      name: 'Intro Impact',
      kind: 'sfx',
      preset: 'impact',
      startSec: 0.1,
      durationSec: 1.1,
      volume: 0.72,
      fadeInSec: 0.02,
      fadeOutSec: 0.4,
      muted: false,
      solo: false,
    },
    {
      id: 'aud-sfx-2',
      name: 'Hardware Cut Whoosh',
      kind: 'sfx',
      preset: 'whoosh',
      startSec: 3.3,
      durationSec: 0.85,
      volume: 0.68,
      fadeInSec: 0.05,
      fadeOutSec: 0.25,
      muted: false,
      solo: false,
    },
    {
      id: 'aud-sfx-3',
      name: 'Riser into Finale',
      kind: 'sfx',
      preset: 'riser',
      startSec: 9.8,
      durationSec: 1.4,
      volume: 0.65,
      fadeInSec: 0.1,
      fadeOutSec: 0.15,
      muted: false,
      solo: false,
    },
  ],
};

/**
 * Picks up to ~45 best-matching motions from all 617 opus-motion-library entries
 * so the LLM planner always has exact, valid motion IDs & prop keys within context budget.
 */
export function selectRelevantCatalogItems(prompt: string, mode: GenerationMode, limit = 48): OpusCatalogItem[] {
  const words = prompt
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  const preferredCategories =
    mode === 'motion-graphics'
      ? new Set(['text', 'ui', 'data', 'hud', 'shape', 'transition', 'product', '3d'])
      : mode === 'auto-vfx'
        ? new Set(['fx', 'camera', 'texture', 'text', 'transition'])
        : new Set(['text', 'fx', 'ui', 'data', 'hud', 'camera', 'texture', 'product']);

  const scored = OPUS_CATALOG.map((item) => {
    let score = preferredCategories.has(item.category) ? 4 : 0;
    if (item.takesText) score += 2;
    if (item.overlay) score += 1.5;
    const hay = `${item.id} ${item.title} ${item.category} ${item.description} ${item.tags.join(' ')} ${item.mood.join(' ')}`.toLowerCase();
    for (const w of words) {
      if (hay.includes(w)) score += 6;
    }
    return { item, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, limit).map((s) => s.item);

  // Always ensure staple kinetic titles & overlays are present
  const staples = ['blur-in-title', 'aurora', 'number-counter', 'film-look', 'kinetic-captions', 'typewriter-code', 'glitch-rgb', 'confetti-burst'];
  for (const id of staples) {
    if (!top.some((m) => m.id === id)) {
      const found = OPUS_CATALOG.find((m) => m.id === id);
      if (found) top.push(found);
    }
  }
  return top.slice(0, limit + 4);
}
