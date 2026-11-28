import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import { sfxEngine } from './audio/sfxEngine';
import { AiDirectorPanel } from './components/AiDirectorPanel';
import { ApiModelsManager } from './components/ApiModelsManager';
import { ExportModal } from './components/ExportModal';
import { InspectorPanel } from './components/InspectorPanel';
import { IntegrationGuideView } from './components/IntegrationGuideView';
import { OpusLibraryBrowser } from './components/OpusLibraryBrowser';
import { StudioComposition, useOpusMotions } from './components/StudioComposition';
import { TimelineEditor } from './components/TimelineEditor';
import { TopBar } from './components/TopBar';
import {
  ASPECT_DIMENSIONS,
  BUILTIN_MEDIA_LIBRARY,
  DEFAULT_PROVIDER_PROFILES,
  DEFAULT_VFX,
  INITIAL_PROJECT,
  OPUS_CATALOG,
  OPUS_STYLES,
  selectRelevantCatalogItems,
} from './data/presets';
import type {
  AspectRatio,
  AudioClip,
  ChatMessage,
  GenerationMode,
  MediaAsset,
  OpusCatalogItem,
  ProviderProfile,
  ReferenceBlueprint,
  ReferenceLinkItem,
  StudioTab,
  TimelineClip,
  VideoPlan,
  VideoProject,
} from './types/studio';

const STORAGE_PROFILES_KEY = 'kineo_provider_profiles_v1';
const STORAGE_ACTIVE_PROFILE_KEY = 'kineo_active_profile_v1';
const STORAGE_PROJECT_KEY = 'kineo_project_v1';

function loadStoredProfiles(): ProviderProfile[] {
  try {
    const raw = localStorage.getItem(STORAGE_PROFILES_KEY);
    if (!raw) return DEFAULT_PROVIDER_PROFILES;
    const parsed = JSON.parse(raw) as ProviderProfile[];
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_PROVIDER_PROFILES;
    // Merge new built-in provider slots into older saved profiles without overwriting user keys/settings.
    const merged = new Map(DEFAULT_PROVIDER_PROFILES.map((profile) => [profile.id, profile]));
    parsed.forEach((profile) => merged.set(profile.id, profile));
    return Array.from(merged.values());
  } catch {
    return DEFAULT_PROVIDER_PROFILES;
  }
}

function loadStoredProject(): VideoProject {
  try {
    const raw = localStorage.getItem(STORAGE_PROJECT_KEY);
    if (!raw) return INITIAL_PROJECT;
    const parsed = JSON.parse(raw) as VideoProject;
    if (!parsed || !Array.isArray(parsed.clips) || parsed.clips.length === 0) return INITIAL_PROJECT;
    return parsed;
  } catch {
    return INITIAL_PROJECT;
  }
}

function normalizeAiProject(raw: any, fallbackProject: VideoProject, mediaAssets: MediaAsset[]): VideoProject {
  const validMotionIds = new Set(OPUS_CATALOG.map((m) => m.id));
  const validMediaSrcs = mediaAssets.filter((m) => m.kind !== 'audio').map((m) => m.src);

  const rawClips: any[] = Array.isArray(raw?.clips) ? raw.clips : fallbackProject.clips;
  let cursor0 = 0;

  const clips: TimelineClip[] = rawClips.map((c, idx) => {
    const track: 0 | 1 = c.track === 1 ? 1 : 0;
    const dur = Math.max(0.5, Number(c.durationSec) || 3);
    const startSec =
      typeof c.startSec === 'number' && Number.isFinite(c.startSec)
        ? Math.max(0, c.startSec)
        : track === 0
          ? cursor0
          : 0.5;
    if (track === 0) {
      cursor0 = Math.max(cursor0, startSec + dur);
    }

    let kind: TimelineClip['kind'] =
      c.kind === 'image' || c.kind === 'video' || c.kind === 'text-overlay' || c.kind === 'opus-motion'
        ? c.kind
        : 'opus-motion';

    let motionId = typeof c.motionId === 'string' && validMotionIds.has(c.motionId) ? c.motionId : undefined;
    if (kind === 'opus-motion' && !motionId) {
      motionId = track === 1 ? 'kinetic-captions' : 'blur-in-title';
    }

    let mediaSrc = typeof c.mediaSrc === 'string' ? c.mediaSrc : undefined;
    if ((kind === 'image' || kind === 'video') && !mediaSrc) {
      mediaSrc = validMediaSrcs[idx % validMediaSrcs.length];
      kind = 'image';
    }

    return {
      id: String(c.id || `clip-${Date.now()}-${idx}`),
      name: String(c.name || `Scene ${idx + 1}`),
      track,
      kind,
      startSec: Number(startSec.toFixed(2)),
      durationSec: Number(dur.toFixed(2)),
      motionId,
      motionProps: typeof c.motionProps === 'object' && c.motionProps ? c.motionProps : undefined,
      mediaSrc,
      mediaOffsetSec: typeof c.mediaOffsetSec === 'number' ? c.mediaOffsetSec : 0,
      overlayText: typeof c.overlayText === 'string' ? c.overlayText : undefined,
      overlaySubtext: typeof c.overlaySubtext === 'string' ? c.overlaySubtext : undefined,
      textColor: typeof c.textColor === 'string' ? c.textColor : '#F8FAFC',
      accentColor: typeof c.accentColor === 'string' ? c.accentColor : '#3B82F6',
      transition: ['fade', 'slide', 'wipe', 'flip', 'iris', 'cut'].includes(c.transition) ? c.transition : 'fade',
      transitionSec: Math.max(0.1, Number(c.transitionSec) || 0.35),
      opusStyleId: typeof c.opusStyleId === 'string' ? c.opusStyleId : null,
      vfx: {
        ...DEFAULT_VFX,
        ...(typeof c.vfx === 'object' && c.vfx ? c.vfx : {}),
      },
    };
  });

  const rawAudio: any[] = Array.isArray(raw?.audioClips) ? raw.audioClips : fallbackProject.audioClips;
  const audioClips: AudioClip[] = rawAudio.map((a, idx) => ({
    id: String(a.id || `aud-${Date.now()}-${idx}`),
    name: String(a.name || `Audio ${idx + 1}`),
    kind: a.kind === 'bgm' ? 'bgm' : 'sfx',
    preset: a.preset || (a.kind === 'bgm' ? 'synth-pulse' : 'whoosh'),
    customSrc: typeof a.customSrc === 'string' ? a.customSrc : undefined,
    startSec: Math.max(0, Number(a.startSec) || 0),
    durationSec: Math.max(0.3, Number(a.durationSec) || 1.2),
    volume: Math.min(1.5, Math.max(0, Number(a.volume) ?? 0.7)),
    fadeInSec: Math.max(0, Number(a.fadeInSec) ?? 0.05),
    fadeOutSec: Math.max(0, Number(a.fadeOutSec) ?? 0.25),
    muted: Boolean(a.muted),
    solo: Boolean(a.solo),
  }));

  const ratio: AspectRatio =
    raw?.aspectRatio === '9:16' || raw?.aspectRatio === '1:1' || raw?.aspectRatio === '16:9'
      ? raw.aspectRatio
      : fallbackProject.aspectRatio;

  return {
    id: fallbackProject.id,
    title: typeof raw?.title === 'string' && raw.title.trim() ? raw.title.trim() : fallbackProject.title,
    aspectRatio: ratio,
    fps: 30,
    background: typeof raw?.background === 'string' ? raw.background : fallbackProject.background,
    globalStyleId: typeof raw?.globalStyleId === 'string' ? raw.globalStyleId : null,
    clips,
    audioClips,
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('studio');
  const [project, setProject] = useState<VideoProject>(() => loadStoredProject());
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>(BUILTIN_MEDIA_LIBRARY);

  // Selection & Playback
  const [selectedClipId, setSelectedClipId] = useState<string | null>(() => loadStoredProject().clips[0]?.id || null);
  const [selectedAudioId, setSelectedAudioId] = useState<string | null>(null);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  // AI Director & References
  const [mode, setMode] = useState<GenerationMode>('hybrid');
  const [editMode, setEditMode] = useState<'auto' | 'new' | 'refine'>('auto');
  const [isGenerating, setIsGenerating] = useState(false);
  const [targetDurationMinutes, setTargetDurationMinutes] = useState(5);
  const [pendingPlan, setPendingPlan] = useState<VideoPlan | null>(null);
  const [pendingPrompt, setPendingPrompt] = useState('');
  const [planProgress, setPlanProgress] = useState<{ progress: number; message: string } | null>(null);
  const pendingAutoPlayRef = useRef<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-1',
      role: 'assistant',
      content:
        'Loaded starter Auralis Synth sequence with Opus Motion presets, generated B-roll, Auto-VFX, and WebAudio SFX. Describe a new video, paste reference URLs in Refs, or ask for targeted edits on the timeline.',
      timestamp: 'Ready',
    },
  ]);

  const [references, setReferences] = useState<ReferenceLinkItem[]>([]);
  const [blueprint, setBlueprint] = useState<ReferenceBlueprint | null>(null);
  const [isAnalyzingRefs, setIsAnalyzingRefs] = useState(false);
  const [refError, setRefError] = useState<string | null>(null);

  // BYOK / Provider Profiles
  const [profiles, setProfiles] = useState<ProviderProfile[]>(() => loadStoredProfiles());
  const [activeProfileId, setActiveProfileId] = useState<string>(
    () => localStorage.getItem(STORAGE_ACTIVE_PROFILE_KEY) || 'gemini-default',
  );

  // Export Modal
  const [exportOpen, setExportOpen] = useState(false);

  const playerRef = useRef<PlayerRef | null>(null);
  const stageCaptureRef = useRef<HTMLDivElement | null>(null);

  // Persist profiles & project
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROFILES_KEY, JSON.stringify(profiles));
      localStorage.setItem(STORAGE_ACTIVE_PROFILE_KEY, activeProfileId);
    } catch {
      // ignore storage quota errors
    }
  }, [profiles, activeProfileId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROJECT_KEY, JSON.stringify(project));
    } catch {
      // ignore storage quota errors
    }
  }, [project]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) || profiles[0],
    [profiles, activeProfileId],
  );

  const activeModelLabel = useMemo(() => {
    if (!activeProfile) return 'Gemini 4 Hydrogen';
    if (activeProfile.kind === 'gemini-default') return 'Gemini 4 Hydrogen';
    return `${activeProfile.name}: ${activeProfile.selectedPlannerModel || 'No model'}`;
  }, [activeProfile]);

  const fps = project.fps || 30;
  const totalSec = useMemo(() => {
    const maxVisual = project.clips.reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 4);
    return Math.max(4, maxVisual);
  }, [project.clips]);
  const totalFrames = Math.max(30, Math.round(totalSec * fps));

  // Lazy load all Opus Motion modules currently used in the timeline
  const activeMotionIds = useMemo(
    () =>
      Array.from(
        new Set(
          project.clips
            .filter((c) => c.kind === 'opus-motion' && c.motionId)
            .map((c) => c.motionId as string),
        ),
      ),
    [project.clips],
  );
  const loadedMotions = useOpusMotions(activeMotionIds);

  // Sync Remotion Player events -> currentFrame & WebAudio SFX
  useEffect(() => {
    const p = playerRef.current;
    if (!p) return;

    const onFrameUpdate = (e: { detail: { frame: number } }) => {
      setCurrentFrame(e.detail.frame);
    };
    const onPlay = () => {
      setIsPlaying(true);
      const sec = p.getCurrentFrame() / fps;
      sfxEngine.playFrom(sec, project.audioClips);
    };
    const onPause = () => {
      setIsPlaying(false);
      sfxEngine.stopAll();
    };
    const onEnded = () => {
      setIsPlaying(false);
      sfxEngine.stopAll();
    };

    p.addEventListener('frameupdate', onFrameUpdate);
    p.addEventListener('play', onPlay);
    p.addEventListener('pause', onPause);
    p.addEventListener('ended', onEnded);

    return () => {
      p.removeEventListener('frameupdate', onFrameUpdate);
      p.removeEventListener('play', onPlay);
      p.removeEventListener('pause', onPause);
      p.removeEventListener('ended', onEnded);
    };
  }, [fps, project.audioClips, activeTab]);

  // Actually start the Remotion player after the newly generated project has committed to the tree.
  useEffect(() => {
    if (pendingAutoPlayRef.current === null || activeTab !== 'studio') return;
    const startFrame = pendingAutoPlayRef.current;
    pendingAutoPlayRef.current = null;
    requestAnimationFrame(() => {
      const player = playerRef.current;
      if (!player) return;
      player.seekTo(Math.max(0, Math.min(totalFrames - 1, startFrame)));
      try { player.play(); } catch { setIsPlaying(false); }
    });
  }, [project, activeTab, totalFrames]);

  const handleTogglePlay = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    if (p.isPlaying()) {
      p.pause();
    } else {
      if (p.getCurrentFrame() >= totalFrames - 2) {
        p.seekTo(0);
      }
      p.play();
    }
  }, [totalFrames]);

  const handleSeekFrame = useCallback(
    (frame: number) => {
      const clamped = Math.max(0, Math.min(totalFrames - 1, frame));
      setCurrentFrame(clamped);
      const p = playerRef.current;
      if (p) {
        if (p.isPlaying()) p.pause();
        p.seekTo(clamped);
      }
    },
    [totalFrames],
  );

  const seekForExport = useCallback(
    async (frame: number) => {
      const p = playerRef.current;
      if (p) {
        if (p.isPlaying()) p.pause();
        p.seekTo(frame);
      }
      setCurrentFrame(frame);
    },
    [],
  );

  // Try any saved DeepSeek V4.1 Flash / Flash model first, even if another model is currently selected.
  const getProviderCandidates = useCallback(() => {
    const usable = profiles.filter((profile) => profile.kind === 'openai-compatible' && profile.baseUrl && profile.apiKey.trim());
    const rankModel = (model: string) => /deepseek.*v4[.-]?1.*flash/i.test(model) ? 0 : /deepseek.*flash/i.test(model) ? 1 : 3;
    const candidates = usable.flatMap((profile) => {
      const savedDeepSeek = profile.fetchedModels.find((model) => /deepseek.*v4[.-]?1.*flash/i.test(`${model.id} ${model.name || ''}`))
        || profile.fetchedModels.find((model) => /deepseek.*flash/i.test(`${model.id} ${model.name || ''}`));
      const models = [savedDeepSeek?.id, profile.selectedPlannerModel].filter((model): model is string => Boolean(model));
      return Array.from(new Set(models)).map((model) => ({
        id: profile.id, name: profile.name, baseUrl: profile.baseUrl, apiKey: profile.apiKey, model,
        rank: rankModel(model) + (profile.id === activeProfileId && rankModel(model) > 1 ? -0.25 : 0),
      }));
    });
    const unique = new Set<string>();
    return candidates
      .sort((a, b) => a.rank - b.rank)
      .filter((candidate) => {
        const key = `${candidate.baseUrl}|${candidate.model}`;
        if (unique.has(key)) return false;
        unique.add(key);
        return true;
      })
      .slice(0, 8)
      .map(({ rank: _rank, ...candidate }) => candidate);
  }, [profiles, activeProfileId]);

  // Legacy one-provider payload remains available for reference analysis integrations.
  const getCustomProviderPayload = useCallback(() => {
    if (!activeProfile || activeProfile.kind === 'gemini-default') return null;
    if (!activeProfile.baseUrl || !activeProfile.selectedPlannerModel) return null;
    return { baseUrl: activeProfile.baseUrl, apiKey: activeProfile.apiKey, model: activeProfile.selectedPlannerModel };
  }, [activeProfile]);

  const handleAnalyzeReferences = async () => {
    if (references.length === 0) return;
    setIsAnalyzingRefs(true);
    setRefError(null);
    try {
      const res = await fetch('/api/reference/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          references,
          customProvider: getCustomProviderPayload(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reference analysis failed');
      setBlueprint(data.blueprint);
    } catch (err) {
      setRefError(err instanceof Error ? err.message : 'Reference analysis failed.');
    } finally {
      setIsAnalyzingRefs(false);
    }
  };

  const formatTimecode = (seconds: number) => {
    const safe = Math.max(0, seconds);
    const hours = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = Math.floor(safe % 60);
    return hours > 0
      ? `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const addAssistantMessage = (content: string, modelUsed?: string) => {
    setMessages((prev) => [...prev, {
      id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      role: 'assistant', content,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      modelUsed,
    }]);
  };

  const isEditInstruction = (text: string) => {
    const hasTimecode = /\b\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?\b/.test(text);
    const hasTargetReference = /\b(this part|this scene|this clip|here|at the playhead|selected clip|current video|existing video|scene\s*#?\d+|clip\s*#?\d+|first\s+(?:\d+\s+)?(?:seconds?|scenes?|clips?)|last\s+(?:\d+\s+)?(?:seconds?|scenes?|clips?)|intro|outro|opening|ending|from\s+\d{1,2}:\d{2}|between\s+\d{1,2}:\d{2})\b/i.test(text);
    const directEditVerb = /\b(trim|split|replace|swap|remove|delete|retime|shorten|extend|speed up|slow down|change the transition|apply (?:a |the )?(?:effect|lut|grade|vfx)|update the (?:title|caption|audio|color|colour)|(?:change|update|adjust|edit)\b.*\b(title|caption|subtitle|font|color|colour|audio|music|scene|clip|transition|effect|vfx|speed|duration)|add\b.*\b(subtitle|caption|text overlay|sfx|whoosh|music|transition|vfx|overlay))\b/i.test(text);
    const banglaTarget = /(এখানে|এই অংশ|এই সিন|এই দৃশ্য|এখান থেকে|এই সময়|এই সময়ে|এই টাইমে|প্লেহেডে|এই ক্লিপ|সিলেক্ট করা|বর্তমান ভিডিও|পরিবর্তন কর|কেটে দাও|মুছে দাও|সরিয়ে দাও|দ্রুত কর|ধীরে কর|কালার ঠিক কর|ট্রানজিশন বদলাও)/.test(text);
    return editMode === 'refine' || (editMode === 'auto' && (hasTimecode || hasTargetReference || directEditVerb || banglaTarget));
  };

  const inferPromptDurationMinutes = (text: string): number | null => {
    const compact = text.match(/\b(\d+(?:\.\d+)?)\s*h(?:ours?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:utes?)?)?)?\b/i);
    if (compact) {
      const total = Number(compact[1]) * 60 + Number(compact[2] || 0);
      return Math.round(Math.max(5, Math.min(120, total)));
    }
    const hourMatch = text.match(/(\d+(?:\.\d+)?)[\s-]*(hours?|hrs?|hr)\b/i);
    const minuteMatch = text.match(/(\d+(?:\.\d+)?)[\s-]*(minutes?|mins?|min)\b/i);
    if (!hourMatch && !minuteMatch) return null;
    const minutes = (hourMatch ? Number(hourMatch[1]) * 60 : 0) + (minuteMatch ? Number(minuteMatch[1]) : 0);
    return Math.round(Math.max(5, Math.min(120, minutes)));
  };

  const applyGeneratedProject = (rawProject: any, successMessage?: string, providerId?: string, previewFrame = 0) => {
    const nextProject = normalizeAiProject(rawProject, project, mediaAssets);
    setProject(nextProject);
    setSelectedClipId(nextProject.clips[0]?.id || null);
    setSelectedAudioId(null);
    setCurrentFrame(previewFrame);
    setPendingPlan(null);
    setPendingPrompt('');
    pendingAutoPlayRef.current = previewFrame;
    if (providerId && profiles.some((profile) => profile.id === providerId)) {
      setActiveProfileId(providerId);
      if (typeof rawProject.modelUsed === 'string' && rawProject.modelUsed) {
        setProfiles((previous) => previous.map((profile) => profile.id === providerId
          ? { ...profile, selectedPlannerModel: rawProject.modelUsed, status: 'connected', statusMessage: `Last successful route: ${rawProject.modelUsed}` }
          : profile));
      }
    }
    addAssistantMessage(successMessage || rawProject.assistantMessage || `Updated “${nextProject.title}” with ${nextProject.clips.length} visual clips and ${nextProject.audioClips.length} audio clips.`, rawProject.modelUsed || providerId || activeModelLabel);
  };

  const handleSendPrompt = async (promptText: string) => {
    const prompt = promptText.trim();
    if (!prompt || isGenerating) return;
    const nowLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', content: prompt, timestamp: nowLabel }]);
    setIsGenerating(true);
    setPendingPlan(null);
    setPlanProgress(null);

    try {
      const playheadSec = currentFrame / fps;
      const selectedById = project.clips.find((clip) => clip.id === selectedClipId) || null;
      const clipAtPlayhead = [...project.clips]
        .filter((clip) => playheadSec >= clip.startSec && playheadSec < clip.startSec + clip.durationSec)
        .sort((a, b) => a.track - b.track)[0] || null;
      // A time-ruler scrub takes priority over an older selection; selecting a clip snaps the playhead to it.
      const selectedClip = selectedById && playheadSec >= selectedById.startSec && playheadSec < selectedById.startSec + selectedById.durationSec
        ? selectedById : clipAtPlayhead || selectedById;
      const inferredMinutes = inferPromptDurationMinutes(prompt);
      const targetMinutes = inferredMinutes ?? targetDurationMinutes;
      if (inferredMinutes !== null) setTargetDurationMinutes(inferredMinutes);
      const explicitNewProjectIntent = /\b(create|generate|make|build|plan|start)\b.{0,60}\b(video|film|documentary|explainer|reel|short|story|animation)\b/i.test(prompt)
        || /\bnew\s+(video|project|film)\b/i.test(prompt)
        || /(নতুন|একটা)\s*(ভিডিও|ফিল্ম|ডকুমেন্টারি)/i.test(prompt);
      const contextualEditLanguage = /\b(it|this|that|here|selected|current|faster|slower|brighter|darker|warmer|cooler|longer|shorter|more cinematic|smoother)\b/i.test(prompt);
      const selectedContextEdit = !explicitNewProjectIntent && Boolean(selectedClip && contextualEditLanguage);
      const playheadContextEdit = !explicitNewProjectIntent && playheadSec > 0 && contextualEditLanguage;
      const editRequest = project.clips.length > 0 && (editMode === 'refine' || (editMode === 'auto' && !explicitNewProjectIntent && (isEditInstruction(prompt) || selectedContextEdit || playheadContextEdit)));

      if (editRequest) {
        const contextualPrompt = `${prompt}\n\nEDITOR CONTEXT: Current playhead ${formatTimecode(playheadSec)} (${playheadSec.toFixed(2)} seconds). Selected clip: ${selectedClip ? `${selectedClip.name} [${selectedClip.id}]` : 'none'}. Apply the request to the selected clip or clip(s) intersecting the playhead/time range. Preserve every unrelated clip, its ID, timing, transitions, VFX and audio settings. This is a targeted edit, not a request to regenerate the full video.`;
        const catalogOptions = selectRelevantCatalogItems(prompt, mode, 45).map((m) => ({
          id: m.id, title: m.title, category: m.category, textProps: m.textProps, colorProps: m.colorProps,
          imageProps: m.imageProps, overlay: m.overlay, durationInFrames: m.durationInFrames,
        }));
        const res = await fetch('/api/ai/plan', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: contextualPrompt, editInstruction: prompt, mode, aspectRatio: project.aspectRatio, currentProject: project,
            playheadSec, selectedClip, blueprint, catalogOptions,
            availableStyles: OPUS_STYLES.map((style) => style.id),
            availableMedia: mediaAssets.filter((asset) => asset.kind !== 'audio').map((asset) => ({ id: asset.id, name: asset.name, kind: asset.kind, src: asset.src })),
            providerCandidates: getProviderCandidates(), customProvider: getCustomProviderPayload(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'The targeted edit failed.');
        applyGeneratedProject(data, data.assistantMessage || `Applied the edit near ${formatTimecode(playheadSec)} without rebuilding the whole project.`, data.providerId, Math.round(playheadSec * fps));
        return;
      }

      const res = await fetch('/api/ai/brief', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt, mode, aspectRatio: project.aspectRatio, targetDurationSec: targetMinutes * 60,
          providerCandidates: getProviderCandidates(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not prepare a video plan.');
      setPendingPlan(data.plan as VideoPlan);
      setPendingPrompt(prompt);
      if (data.providerId && profiles.some((profile) => profile.id === data.providerId)) {
        setActiveProfileId(data.providerId);
        if (typeof data.model === 'string' && data.model) setProfiles((previous) => previous.map((profile) => profile.id === data.providerId
          ? { ...profile, selectedPlannerModel: data.model, status: 'connected', statusMessage: `Last successful route: ${data.model}` }
          : profile));
      }
      addAssistantMessage(`Plan prepared: “${data.plan.title}” · ${Math.round(data.plan.targetDurationSec / 60)} minutes · ${data.plan.chapters.length} chapters. Review the story structure below, then generate the timeline when it looks right.`, data.model || activeModelLabel);
    } catch (err) {
      addAssistantMessage(`Unable to prepare the request: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateFromPlan = async () => {
    if (!pendingPlan || isGenerating) return;
    setIsGenerating(true);
    setPlanProgress({ progress: 0, message: 'Starting chapter generation…' });
    try {
      const catalogOptions = selectRelevantCatalogItems(pendingPrompt, mode, 45).map((m) => ({
        id: m.id, title: m.title, category: m.category, textProps: m.textProps, colorProps: m.colorProps,
        imageProps: m.imageProps, overlay: m.overlay, durationInFrames: m.durationInFrames,
      }));
      const startRes = await fetch('/api/ai/plan/start', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: pendingPrompt, mode, aspectRatio: project.aspectRatio,
          targetDurationSec: pendingPlan.targetDurationSec, videoPlan: pendingPlan,
          providerCandidates: getProviderCandidates(), catalogOptions,
          availableStyles: OPUS_STYLES.map((style) => style.id),
          availableMedia: mediaAssets.filter((asset) => asset.kind !== 'audio').map((asset) => ({ id: asset.id, name: asset.name, kind: asset.kind, src: asset.src })),
        }),
      });
      const startData = await startRes.json();
      if (!startRes.ok) throw new Error(startData.error || 'Could not start video generation.');

      let job: any;
      do {
        await new Promise((resolve) => window.setTimeout(resolve, 1200));
        const statusRes = await fetch(`/api/ai/plan/jobs/${encodeURIComponent(startData.jobId)}`);
        job = await statusRes.json();
        if (!statusRes.ok) throw new Error(job.error || 'The generation job could not be found.');
        setPlanProgress({ progress: Number(job.progress) || 0, message: String(job.message || 'Building video chapters…') });
        if (job.status === 'error') throw new Error(job.error || 'Long-form generation failed.');
      } while (job.status !== 'done');

      if (!job.result) throw new Error('The planner finished without returning a project.');
      const providerUsage = job.result.providerUsage as Record<string, number> | undefined;
      const modelUsage = job.result.modelUsage as Record<string, number> | undefined;
      const providerId = providerUsage ? Object.entries(providerUsage).sort((a, b) => b[1] - a[1])[0]?.[0] : undefined;
      const modelUsed = modelUsage ? Object.entries(modelUsage).sort((a, b) => b[1] - a[1])[0]?.[0] : undefined;
      applyGeneratedProject({ ...job.result, modelUsed }, job.result.assistantMessage, providerId);
      setActiveTab('studio');
    } catch (err) {
      addAssistantMessage(`Generation stopped: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setIsGenerating(false);
      setPlanProgress(null);
    }
  };

  const handleDiscardPlan = () => {
    setPendingPlan(null);
    setPendingPrompt('');
    setPlanProgress(null);
  };

  const handleGenerateFromBlueprint = () => {
    if (!blueprint) return;
    setActiveTab('studio');
    handleSendPrompt(
      `Generate a complete new video sequence strictly modeled on the active Reference Blueprint (${blueprint.summary}) using matching shot durations, hook pacing, Auto-VFX intensity, and SFX cues.`,
    );
  };

  // Clip & Audio CRUD
  const updateClip = (clipId: string, patch: Partial<TimelineClip>) => {
    setProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
    }));
  };

  const updateAudio = (audioId: string, patch: Partial<AudioClip>) => {
    setProject((prev) => ({
      ...prev,
      audioClips: prev.audioClips.map((a) => (a.id === audioId ? { ...a, ...patch } : a)),
    }));
  };

  const handleSplitAtPlayhead = () => {
    if (!selectedClipId) return;
    const playSec = currentFrame / fps;
    setProject((prev) => {
      const target = prev.clips.find((c) => c.id === selectedClipId);
      if (!target) return prev;
      if (playSec <= target.startSec + 0.25 || playSec >= target.startSec + target.durationSec - 0.25) {
        return prev;
      }
      const firstDur = Number((playSec - target.startSec).toFixed(2));
      const secondDur = Number((target.durationSec - firstDur).toFixed(2));
      const first: TimelineClip = { ...target, durationSec: firstDur };
      const second: TimelineClip = {
        ...target,
        id: `clip-${Date.now()}`,
        name: `${target.name} (Part 2)`,
        startSec: Number(playSec.toFixed(2)),
        durationSec: secondDur,
        mediaOffsetSec: (target.mediaOffsetSec || 0) + firstDur,
      };
      return {
        ...prev,
        clips: prev.clips.flatMap((c) => (c.id === target.id ? [first, second] : [c])),
      };
    });
  };

  const handleDuplicateSelected = () => {
    if (selectedClipId) {
      const target = project.clips.find((c) => c.id === selectedClipId);
      if (!target) return;
      const copy: TimelineClip = {
        ...target,
        id: `clip-${Date.now()}`,
        name: `${target.name} Copy`,
        startSec: Number((target.startSec + target.durationSec).toFixed(2)),
      };
      setProject((prev) => ({ ...prev, clips: [...prev.clips, copy] }));
      setSelectedClipId(copy.id);
    } else if (selectedAudioId) {
      const target = project.audioClips.find((a) => a.id === selectedAudioId);
      if (!target) return;
      const copy: AudioClip = {
        ...target,
        id: `aud-${Date.now()}`,
        name: `${target.name} Copy`,
        startSec: Number((target.startSec + 0.5).toFixed(2)),
      };
      setProject((prev) => ({ ...prev, audioClips: [...prev.audioClips, copy] }));
      setSelectedAudioId(copy.id);
    }
  };

  const handleDeleteSelected = () => {
    if (selectedClipId) {
      setProject((prev) => ({ ...prev, clips: prev.clips.filter((c) => c.id !== selectedClipId) }));
      setSelectedClipId(null);
    } else if (selectedAudioId) {
      setProject((prev) => ({
        ...prev,
        audioClips: prev.audioClips.filter((a) => a.id !== selectedAudioId),
      }));
      setSelectedAudioId(null);
    }
  };

  const handleReorderTrack0 = (draggedId: string, targetId: string) => {
    setProject((prev) => {
      const track0 = prev.clips.filter((c) => c.track === 0).sort((a, b) => a.startSec - b.startSec);
      const others = prev.clips.filter((c) => c.track !== 0);
      const fromIdx = track0.findIndex((c) => c.id === draggedId);
      const toIdx = track0.findIndex((c) => c.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const reordered = [...track0];
      const [moved] = reordered.splice(fromIdx, 1);
      reordered.splice(toIdx, 0, moved);
      let cursor = 0;
      const packed = reordered.map((c) => {
        const next = { ...c, startSec: Number(cursor.toFixed(2)) };
        cursor += c.durationSec;
        return next;
      });
      return { ...prev, clips: [...packed, ...others] };
    });
  };

  const appendNewClip = (partial: Omit<TimelineClip, 'id' | 'startSec'>) => {
    const track0End = project.clips
      .filter((c) => c.track === partial.track)
      .reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0);
    const id = `clip-${Date.now()}`;
    const newClip: TimelineClip = {
      ...partial,
      id,
      startSec: Number((partial.track === 0 ? track0End : currentFrame / fps).toFixed(2)),
    };
    setProject((prev) => ({ ...prev, clips: [...prev.clips, newClip] }));
    setSelectedAudioId(null);
    setSelectedClipId(id);
  };

  const handleUploadFiles = (files: FileList) => {
    Array.from(files).forEach((file) => {
      const url = URL.createObjectURL(file);
      const kind: MediaAsset['kind'] = file.type.startsWith('video/')
        ? 'video'
        : file.type.startsWith('audio/')
          ? 'audio'
          : 'image';
      const asset: MediaAsset = {
        id: `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        kind,
        src: url,
        sourceType: 'uploaded',
      };
      setMediaAssets((prev) => [asset, ...prev]);
    });
  };

  const handleAddMediaToTimeline = (asset: MediaAsset) => {
    if (asset.kind === 'audio') {
      const id = `aud-${Date.now()}`;
      const newAudio: AudioClip = {
        id,
        name: asset.name,
        kind: 'bgm',
        preset: 'custom',
        customSrc: asset.src,
        startSec: Number((currentFrame / fps).toFixed(2)),
        durationSec: 6,
        volume: 0.75,
        fadeInSec: 0.3,
        fadeOutSec: 0.5,
        muted: false,
        solo: false,
      };
      setProject((prev) => ({ ...prev, audioClips: [...prev.audioClips, newAudio] }));
      setSelectedClipId(null);
      setSelectedAudioId(id);
      return;
    }

    appendNewClip({
      name: asset.name,
      track: 0,
      kind: asset.kind === 'video' ? 'video' : 'image',
      durationSec: 3.5,
      mediaSrc: asset.src,
      transition: 'fade',
      transitionSec: 0.35,
      vfx: { ...DEFAULT_VFX, kenBurns: asset.kind === 'image' ? 35 : 0 },
    });
  };

  const handleReplaceSelectedWithMedia = (asset: MediaAsset) => {
    if (!selectedClipId || asset.kind === 'audio') return;
    updateClip(selectedClipId, {
      name: asset.name,
      kind: asset.kind === 'video' ? 'video' : 'image',
      mediaSrc: asset.src,
      motionId: undefined,
    });
  };

  const handleUploadReplacementMedia = (file: File, target: 'visual' | 'audio') => {
    const url = URL.createObjectURL(file);
    const kind: MediaAsset['kind'] = file.type.startsWith('video/')
      ? 'video'
      : file.type.startsWith('audio/')
        ? 'audio'
        : 'image';
    const asset: MediaAsset = {
      id: `up-${Date.now()}`,
      name: file.name,
      kind,
      src: url,
      sourceType: 'uploaded',
    };
    setMediaAssets((prev) => [asset, ...prev]);

    if (target === 'visual' && selectedClipId && kind !== 'audio') {
      updateClip(selectedClipId, {
        name: file.name,
        kind: kind === 'video' ? 'video' : 'image',
        mediaSrc: url,
        motionId: undefined,
      });
    } else if (target === 'audio' && selectedAudioId && kind === 'audio') {
      updateAudio(selectedAudioId, {
        name: file.name,
        preset: 'custom',
        customSrc: url,
      });
    }
  };

  const handleAddOpusMotion = (item: OpusCatalogItem, track: 0 | 1) => {
    appendNewClip({
      name: item.title,
      track,
      kind: 'opus-motion',
      durationSec: Number((item.durationInFrames / fps).toFixed(2)),
      motionId: item.id,
      motionProps: track === 1 && item.overlayProps ? item.overlayProps : undefined,
      transition: 'fade',
      transitionSec: 0.35,
      vfx: { ...DEFAULT_VFX },
    });
    setActiveTab('studio');
  };

  const handleReplaceSelectedWithMotion = (item: OpusCatalogItem) => {
    if (!selectedClipId) return;
    updateClip(selectedClipId, {
      name: item.title,
      kind: 'opus-motion',
      motionId: item.id,
      motionProps: undefined,
      mediaSrc: undefined,
    });
    setActiveTab('studio');
  };

  const handleImportProjectJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const next = normalizeAiProject(parsed, project, mediaAssets);
      setProject(next);
      setSelectedClipId(next.clips[0]?.id || null);
      setSelectedAudioId(null);
      handleSeekFrame(0);
    } catch {
      // ignore invalid json
    }
  };

  const selectedClip = useMemo(
    () => project.clips.find((c) => c.id === selectedClipId) || null,
    [project.clips, selectedClipId],
  );
  const selectedAudio = useMemo(
    () => project.audioClips.find((a) => a.id === selectedAudioId) || null,
    [project.audioClips, selectedAudioId],
  );

  const dims = ASPECT_DIMENSIONS[project.aspectRatio];
  const compositionInputProps = useMemo(
    () => ({ project, loadedMotions }),
    [project, loadedMotions],
  );

  return (
    <div className="studio-app h-screen w-screen overflow-hidden flex flex-col bg-[#0B0D11] text-slate-100">
      <TopBar
        projectTitle={project.title}
        onRenameProject={(title) => setProject((p) => ({ ...p, title }))}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        opusCount={OPUS_CATALOG.length}
        activeModelLabel={activeModelLabel}
        onOpenExport={() => {
          if (playerRef.current?.isPlaying()) playerRef.current.pause();
          setExportOpen(true);
        }}
        onResetProject={() => {
          setProject(INITIAL_PROJECT);
          setSelectedClipId(INITIAL_PROJECT.clips[0]?.id || null);
          setSelectedAudioId(null);
          handleSeekFrame(0);
        }}
        onImportProjectJson={handleImportProjectJson}
      />

      {activeTab === 'studio' && (
        <div className="studio-workspace flex-1 flex flex-col min-h-0">
          {/* Upper Workspace: AI Left Drawer + Live Canvas Stage + Right Inspector */}
          <div className="studio-upper flex-1 flex min-h-0">
            <AiDirectorPanel
              mode={mode}
              onChangeMode={setMode}
              editMode={editMode}
              onChangeEditMode={setEditMode}
              messages={messages}
              isGenerating={isGenerating}
              onSendPrompt={handleSendPrompt}
              profiles={profiles}
              activeProfileId={activeProfileId}
              onSelectActiveProfile={setActiveProfileId}
              onUpdateProfile={(id, patch) => setProfiles((prev) => prev.map((profile) => profile.id === id ? { ...profile, ...patch } : profile))}
              targetDurationMinutes={targetDurationMinutes}
              onChangeTargetDurationMinutes={setTargetDurationMinutes}
              pendingPlan={pendingPlan}
              onGenerateFromPlan={handleGenerateFromPlan}
              onDiscardPlan={handleDiscardPlan}
              planProgress={planProgress}
              playheadSec={currentFrame / fps}
              selectedClipLabel={selectedClip?.name || null}
              references={references}
              onChangeReferences={setReferences}
              blueprint={blueprint}
              isAnalyzingRefs={isAnalyzingRefs}
              refError={refError}
              onAnalyzeReferences={handleAnalyzeReferences}
              onGenerateFromBlueprint={handleGenerateFromBlueprint}
              mediaAssets={mediaAssets}
              onUploadFiles={handleUploadFiles}
              onAddMediaToTimeline={handleAddMediaToTimeline}
              onReplaceSelectedWithMedia={handleReplaceSelectedWithMedia}
              hasSelectedVisualClip={Boolean(selectedClip)}
              onApplyColorLut={(lut) => setProject((prev) => ({ ...prev, clips: prev.clips.map((clip) => ({ ...clip, vfx: { ...clip.vfx, colorLut: lut } })) }))}
              projectClips={project.clips}
            />

            {/* Center Canvas Preview Viewport */}
            <main className="studio-preview flex-1 min-w-0 min-h-0 bg-[#08090C] flex flex-col items-center justify-center p-5 relative overflow-hidden">
              <div
                ref={stageCaptureRef}
                style={{
                  aspectRatio: `${dims.width} / ${dims.height}`,
                }}
                className={`relative max-w-full max-h-full rounded-lg overflow-hidden border border-white/[0.1] bg-black shadow-2xl ${
                  project.aspectRatio === '9:16'
                    ? 'h-full w-auto'
                    : project.aspectRatio === '1:1'
                      ? 'h-full w-auto'
                      : 'w-full max-w-[920px]'
                }`}
              >
                <Player
                  ref={playerRef}
                  component={StudioComposition}
                  inputProps={compositionInputProps}
                  compositionWidth={dims.width}
                  compositionHeight={dims.height}
                  fps={fps}
                  durationInFrames={totalFrames}
                  clickToPlay
                  spaceKeyToPlayOrPause
                  acknowledgeRemotionLicense
                  style={{ width: '100%', height: '100%' }}
                />
              </div>
            </main>

            <InspectorPanel
              project={project}
              selectedClip={selectedClip}
              selectedAudio={selectedAudio}
              loadedMotions={loadedMotions}
              mediaAssets={mediaAssets}
              onUpdateProject={(patch) => setProject((p) => ({ ...p, ...patch }))}
              onUpdateClip={updateClip}
              onUpdateAudio={updateAudio}
              onBrowseOpusForReplace={() => setActiveTab('library')}
              onUploadReplacementMedia={handleUploadReplacementMedia}
            />
          </div>

          {/* Bottom Multi-Track Timeline */}
          <TimelineEditor
            project={project}
            currentFrame={currentFrame}
            totalFrames={totalFrames}
            isPlaying={isPlaying}
            selectedClipId={selectedClipId}
            selectedAudioId={selectedAudioId}
            onTogglePlay={handleTogglePlay}
            onSeekFrame={handleSeekFrame}
            onChangeAspectRatio={(aspectRatio) => setProject((p) => ({ ...p, aspectRatio }))}
            onSelectClip={setSelectedClipId}
            onSelectAudio={setSelectedAudioId}
            onUpdateClip={updateClip}
            onUpdateAudio={updateAudio}
            onSplitAtPlayhead={handleSplitAtPlayhead}
            onDuplicateSelected={handleDuplicateSelected}
            onDeleteSelected={handleDeleteSelected}
            onReorderClip={handleReorderTrack0}
            onAddMotionScene={() =>
              appendNewClip({
                name: 'Kinetic Title Scene',
                track: 0,
                kind: 'opus-motion',
                durationSec: 3.0,
                motionId: 'blur-in-title',
                motionProps: { title: 'NEW SCENE', subtitle: 'CUSTOMIZE IN INSPECTOR' },
                transition: 'fade',
                transitionSec: 0.35,
                vfx: { ...DEFAULT_VFX },
              })
            }
            onAddTextOverlay={() =>
              appendNewClip({
                name: 'Callout Overlay',
                track: 1,
                kind: 'text-overlay',
                durationSec: 2.8,
                overlayText: 'KEY FEATURE HIGHLIGHT',
                overlaySubtext: 'SUBTEXT CALLOUT',
                textColor: '#F8FAFC',
                accentColor: '#3B82F6',
                transition: 'fade',
                transitionSec: 0.3,
                vfx: { ...DEFAULT_VFX, vignette: 0, filmGrain: 0 },
              })
            }
            onAddSfxClip={() => {
              const id = `aud-${Date.now()}`;
              const clip: AudioClip = {
                id,
                name: 'Cinematic Whoosh',
                kind: 'sfx',
                preset: 'whoosh',
                startSec: Number((currentFrame / fps).toFixed(2)),
                durationSec: 0.9,
                volume: 0.75,
                fadeInSec: 0.04,
                fadeOutSec: 0.25,
                muted: false,
                solo: false,
              };
              setProject((p) => ({ ...p, audioClips: [...p.audioClips, clip] }));
              setSelectedClipId(null);
              setSelectedAudioId(id);
            }}
            onAddBgmClip={() => {
              const id = `aud-${Date.now()}`;
              const clip: AudioClip = {
                id,
                name: 'Analog Synth Pulse',
                kind: 'bgm',
                preset: 'synth-pulse',
                startSec: 0,
                durationSec: Number(totalSec.toFixed(2)),
                volume: 0.4,
                fadeInSec: 0.6,
                fadeOutSec: 1.2,
                muted: false,
                solo: false,
              };
              setProject((p) => ({ ...p, audioClips: [...p.audioClips, clip] }));
              setSelectedClipId(null);
              setSelectedAudioId(id);
            }}
          />
        </div>
      )}

      {activeTab === 'library' && (
        <OpusLibraryBrowser
          hasSelectedClip={Boolean(selectedClipId)}
          onAddMotionToTimeline={handleAddOpusMotion}
          onReplaceSelectedWithMotion={handleReplaceSelectedWithMotion}
        />
      )}

      {activeTab === 'models' && (
        <ApiModelsManager
          profiles={profiles}
          activeProfileId={activeProfileId}
          onSelectActiveProfile={setActiveProfileId}
          onUpdateProfile={(id, patch) =>
            setProfiles((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)))
          }
          onAddProfile={(profile) => setProfiles((prev) => [...prev, profile])}
          onDeleteProfile={(id) => {
            setProfiles((prev) => prev.filter((p) => p.id !== id));
            if (activeProfileId === id) setActiveProfileId('gemini-default');
          }}
        />
      )}

      {activeTab === 'guide' && <IntegrationGuideView />}

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        project={project}
        totalFrames={totalFrames}
        getStageElement={() => stageCaptureRef.current}
        seekToFrame={seekForExport}
      />
    </div>
  );
}
