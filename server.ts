import 'dotenv/config';
import express from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isPrivateIp(ip: string): boolean {
  const normalized = ip.replace(/^::ffff:/i, '');
  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  if (net.isIPv6(normalized)) {
    const lower = normalized.toLowerCase();
    return (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80')
    );
  }
  return true;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('A valid URL string is required.');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error(`Invalid URL format: ${rawUrl}`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http and https URLs are permitted.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Access to local or internal hosts is not permitted.');
  }
  if (net.isIP(hostname)) {
    if (isPrivateIp(hostname)) {
      throw new Error('Access to private IP ranges is not permitted.');
    }
    return parsed;
  }
  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records.length || records.some((r) => isPrivateIp(r.address))) {
      throw new Error('Resolved host address is not permitted.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('not permitted')) {
      throw err;
    }
    // Allow if DNS lookup transiently failed only for known public hosts? No, fail safe.
    throw new Error(`Unable to verify host reachability for ${hostname}.`);
  }
  return parsed;
}

function sanitizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

async function callOpenAICompatibleChat(opts: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  jsonMode?: boolean;
  maxTokens?: number;
}): Promise<string> {
  const safeBase = await assertSafeExternalUrl(sanitizeBaseUrl(opts.baseUrl));
  const endpoint = `${safeBase.toString().replace(/\/+$/, '')}/chat/completions`;

  const body: Record<string, unknown> = {
    model: opts.model,
    messages: opts.messages,
    temperature: 0.55,
    ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
  };
  if (opts.jsonMode) {
    body.response_format = { type: 'json_object' };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (opts.apiKey?.trim()) {
    headers['Authorization'] = `Bearer ${opts.apiKey.trim()}`;
  }

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  });

  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`Provider returned HTTP ${resp.status}: ${text.slice(0, 300)}`);
  }

  const data = JSON.parse(text);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Provider response did not include message content.');
  }
  return content;
}

function extractJsonBlock(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

type ProviderCandidate = { id: string; name?: string; baseUrl: string; apiKey?: string; model: string };
type PlannerMessage = { role: 'system' | 'user' | 'assistant'; content: string };

async function callPlannerWithFallback(
  candidates: ProviderCandidate[],
  messages: PlannerMessage[],
): Promise<{ text: string; providerId: string; model: string }> {
  const errors: string[] = [];
  const unique = new Set<string>();
  for (const candidate of candidates.slice(0, 8)) {
    if (!candidate?.baseUrl || !candidate?.model) continue;
    const uniqueKey = `${candidate.baseUrl}|${candidate.model}`;
    if (unique.has(uniqueKey)) continue;
    unique.add(uniqueKey);
    try {
      const text = await callOpenAICompatibleChat({
        baseUrl: candidate.baseUrl,
        apiKey: candidate.apiKey || '',
        model: candidate.model,
        messages,
        jsonMode: true,
        maxTokens: 10000,
      });
      return { text, providerId: candidate.id || 'custom', model: candidate.model };
    } catch (error) {
      errors.push(`${candidate.name || candidate.id || candidate.model}: ${error instanceof Error ? error.message : 'provider failed'}`);
    }
  }

  // The server Gemini runtime is the final fallback, never silently reported as a BYOK model.
  if (process.env.GEMINI_API_KEY) {
    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: DEFAULT_GEMINI_MODEL,
        contents: messages.filter((m) => m.role !== 'system').map((m) => `${m.role.toUpperCase()}:\n${m.content}`).join('\n\n'),
        config: { systemInstruction: messages.find((m) => m.role === 'system')?.content || '', responseMimeType: 'application/json' },
      });
      const text = response.text || '{}';
      return { text, providerId: 'gemini-default', model: DEFAULT_GEMINI_MODEL };
    } catch (error) {
      errors.push(`Gemini server fallback: ${error instanceof Error ? error.message : 'request failed'}`);
    }
  }

  throw new Error(errors.length ? `All configured AI routes failed. ${errors.slice(0, 4).join(' | ')}` : 'No usable AI provider is configured. Add a provider API key and select a working model.');
}

function parseProviderCandidates(raw: unknown): ProviderCandidate[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 8).map((item: any) => ({
    id: String(item?.id || 'provider'),
    name: typeof item?.name === 'string' ? item.name.slice(0, 80) : undefined,
    baseUrl: typeof item?.baseUrl === 'string' ? item.baseUrl.slice(0, 500) : '',
    apiKey: typeof item?.apiKey === 'string' ? item.apiKey.slice(0, 1000) : '',
    model: typeof item?.model === 'string' ? item.model.slice(0, 200) : '',
  })).filter((p) => p.baseUrl && p.model);
}

function parseAndClampDuration(raw: unknown): number {
  const value = Number(raw);
  if (!Number.isFinite(value)) return 300;
  return Math.max(300, Math.min(7200, Math.round(value)));
}

function parseTimecodeSeconds(value: string): number | null {
  const parts = value.split(':').map(Number);
  if (parts.some((part) => !Number.isFinite(part))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return null;
}

// Protects unrelated timeline data when a model returns only the edited section.
function preserveUntargetedProjectData(
  parsed: any,
  currentProject: any,
  originalInstruction: string,
  playheadSec?: number,
  selectedClip?: any,
) {
  if (!currentProject || !Array.isArray(currentProject.clips) || !Array.isArray(parsed?.clips)) return parsed;
  const prompt = String(originalInstruction || '');
  const allVisualsTargeted = /\b(all clips|all scenes|entire timeline|entire video|whole video|throughout the video|every scene)\b/i.test(prompt)
    || /(সব ক্লিপ|সব সিন|পুরো ভিডিও|সম্পূর্ণ টাইমলাইন|প্রতিটি দৃশ্য)/.test(prompt);
  const tcMatches = [...prompt.matchAll(/\b(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d{1,2})?\b/g)]
    .map((match) => parseTimecodeSeconds(match[0].split('.')[0]))
    .filter((value): value is number => value !== null);
  let rangeStart: number | null = null;
  let rangeEnd: number | null = null;
  if (tcMatches.length >= 2) {
    rangeStart = Math.min(tcMatches[0], tcMatches[1]);
    rangeEnd = Math.max(tcMatches[0], tcMatches[1]);
  }
  const explicitSceneNumbers = [...prompt.matchAll(/\b(?:scene|clip)\s*#?\s*(\d+)\b/gi)].map((match) => Number(match[1])).filter((n) => n > 0);
  const firstSecondsMatch = prompt.match(/\bfirst\s+(\d+(?:\.\d+)?)\s+seconds?\b/i);
  const lastSecondsMatch = prompt.match(/\blast\s+(\d+(?:\.\d+)?)\s+seconds?\b/i);
  const firstClipsMatch = prompt.match(/\bfirst\s+(\d+)\s+(?:scenes?|clips?)\b/i);
  const lastClipsMatch = prompt.match(/\blast\s+(\d+)\s+(?:scenes?|clips?)\b/i);
  const explicitEdgeTarget = /\b(intro|outro|opening|ending|first scene|last scene)\b/i.test(prompt);
  const hasExplicitSceneTarget = explicitSceneNumbers.length > 0 || Boolean(firstSecondsMatch || lastSecondsMatch || firstClipsMatch || lastClipsMatch || explicitEdgeTarget);
  const selectedId = typeof selectedClip?.id === 'string' ? selectedClip.id : null;
  const videoClips = [...currentProject.clips].filter((clip: any) => clip?.track !== 1).sort((a: any, b: any) => (Number(a.startSec) || 0) - (Number(b.startSec) || 0));
  const projectEndSec = videoClips.reduce((max: number, clip: any) => Math.max(max, (Number(clip.startSec) || 0) + (Number(clip.durationSec) || 0)), 0);
  if (rangeStart === null && firstSecondsMatch) { rangeStart = 0; rangeEnd = Math.min(projectEndSec, Number(firstSecondsMatch[1])); }
  if (rangeStart === null && lastSecondsMatch) { rangeStart = Math.max(0, projectEndSec - Number(lastSecondsMatch[1])); rangeEnd = projectEndSec; }
  const point = tcMatches.length === 1 ? tcMatches[0] : (!hasExplicitSceneTarget && typeof playheadSec === 'number' ? playheadSec : undefined);
  const selectedStart = Number(selectedClip?.startSec) || 0;
  const selectedEnd = selectedStart + (Number(selectedClip?.durationSec) || 0);
  const selectedMatchesScope = !hasExplicitSceneTarget && (rangeStart !== null && rangeEnd !== null
    ? selectedStart < rangeEnd && selectedEnd > rangeStart
    : point !== undefined ? point >= selectedStart && point < selectedEnd : Boolean(selectedId));
  const targetedVisualIds = new Set<string>();
  if (!allVisualsTargeted) {
    for (const clip of currentProject.clips) {
      const id = String(clip?.id || '');
      const start = Number(clip?.startSec) || 0;
      const end = start + (Number(clip?.durationSec) || 0);
      if (selectedId && id === selectedId && selectedMatchesScope) targetedVisualIds.add(id);
      if (rangeStart !== null && rangeEnd !== null && start < rangeEnd && end > rangeStart) targetedVisualIds.add(id);
      else if (rangeStart === null && point !== undefined && point >= start && point < end) targetedVisualIds.add(id);
    }
    for (const sceneNumber of explicitSceneNumbers) {
      const target = videoClips[sceneNumber - 1];
      if (target?.id) targetedVisualIds.add(String(target.id));
    }
    if (firstClipsMatch) videoClips.slice(0, Number(firstClipsMatch[1])).forEach((clip: any) => targetedVisualIds.add(String(clip.id)));
    if (lastClipsMatch) videoClips.slice(-Number(lastClipsMatch[1])).forEach((clip: any) => targetedVisualIds.add(String(clip.id)));
    if (explicitEdgeTarget && videoClips.length) {
      if (/\b(intro|opening|first scene)\b/i.test(prompt)) targetedVisualIds.add(String(videoClips[0].id));
      if (/\b(outro|ending|last scene)\b/i.test(prompt)) targetedVisualIds.add(String(videoClips[videoClips.length - 1].id));
    }
  }
  const returnedClips: any[] = parsed.clips;
  const returnedIds = new Set(returnedClips.map((clip) => String(clip?.id || '')).filter(Boolean));
  const additiveEdit = /\b(add|insert|include|attach|place|put)\b/i.test(prompt) || /(যোগ কর|যুক্ত কর|নতুন করে বসাও)/.test(prompt);
  const destructiveEdit = /\b(remove|delete|replace|swap|cut out|take out)\b/i.test(prompt) || /(মুছে দাও|বাদ দাও|বদলে দাও|প্রতিস্থাপন কর)/.test(prompt);
  const keepOriginalTarget = additiveEdit && !destructiveEdit;
  const preservedClips = currentProject.clips.filter((clip: any) => {
    const id = String(clip?.id || '');
    return id && !returnedIds.has(id) && (keepOriginalTarget || allVisualsTargeted && returnedClips.length < currentProject.clips.length || !targetedVisualIds.has(id));
  });
  parsed.clips = [...returnedClips, ...preservedClips].sort((a, b) => (Number(a.track) || 0) - (Number(b.track) || 0) || (Number(a.startSec) || 0) - (Number(b.startSec) || 0));

  const oldAudio = Array.isArray(currentProject.audioClips) ? currentProject.audioClips : [];
  if (Array.isArray(parsed.audioClips)) {
    const audioIntent = /\b(audio|music|sound|sfx|bgm|volume|mix|mute|unmute)\b/i.test(prompt)
      || /(অডিও|মিউজিক|গান|সাউন্ড|ভলিউম|মিউট)/.test(prompt);
    const allAudioTargeted = audioIntent && /\b(all audio|all tracks|entire soundtrack|whole soundtrack)\b/i.test(prompt);
    const returnedAudioIds = new Set(parsed.audioClips.map((clip: any) => String(clip?.id || '')).filter(Boolean));
    const preservedAudio = oldAudio.filter((clip: any) => {
      const id = String(clip?.id || '');
      if (!id || returnedAudioIds.has(id)) return false;
      if (!audioIntent) return true;
      if (allAudioTargeted) return false;
      const start = Number(clip?.startSec) || 0;
      const end = start + (Number(clip?.durationSec) || 0);
      if (rangeStart !== null && rangeEnd !== null) return !(start < rangeEnd && end > rangeStart);
      if (point !== undefined) return !(point >= start && point <= end);
      return true;
    });
    parsed.audioClips = [...parsed.audioClips, ...preservedAudio];
  } else if (oldAudio.length) {
    parsed.audioClips = oldAudio;
  }
  return parsed;
}

type PlanningJob = {
  id: string;
  status: 'running' | 'done' | 'error';
  progress: number;
  total: number;
  message: string;
  result?: Record<string, unknown>;
  error?: string;
  updatedAt: number;
};

const planningJobs = new Map<string, PlanningJob>();

function trimPlanningJobs() {
  const expiry = Date.now() - 30 * 60 * 1000;
  for (const [id, job] of planningJobs) {
    if (job.updatedAt < expiry) planningJobs.delete(id);
  }
  while (planningJobs.size > 40) {
    const first = planningJobs.keys().next().value;
    if (!first) break;
    planningJobs.delete(first);
  }
}

async function createVideoBrief(input: {
  prompt: string;
  targetDurationSec: number;
  mode: string;
  aspectRatio: string;
  providerCandidates: ProviderCandidate[];
}) {
  const duration = parseAndClampDuration(input.targetDurationSec);
  const chapterCount = Math.ceil(duration / 300);
  const system = `You are a senior documentary, educational and commercial video showrunner. You ONLY create a pre-production plan, never timeline clips or rendered assets. Return valid JSON only with this schema: {"title":"...","logline":"...","targetDurationSec":300,"audience":"...","narrativeArc":"...","visualStyle":"...","audioDirection":"...","chapters":[{"title":"...","startSec":0,"durationSec":300,"purpose":"...","visualApproach":"...","storyBeats":["..."]}]}. The target runtime is exact. Make chapter intervals continuous, non-overlapping and sum exactly to targetDurationSec. Use 5-minute chapters (last may be shorter), with a clear narrative progression, varied visual language, and no repeated filler. Derive the plan from the user's prompt, not a generic template. Consider the chosen mode and aspect ratio. For long videos, include an opening hook, clear acts/chapters, resets that maintain attention, evidence/examples, transitions between ideas, and a satisfying conclusion. Never claim to have created a video.`;
  const context = {
    prompt: input.prompt,
    targetDurationSec: duration,
    approximateChapterCount: chapterCount,
    mode: input.mode,
    aspectRatio: input.aspectRatio,
    planningOnly: true,
  };
  const response = await callPlannerWithFallback(input.providerCandidates, [
    { role: 'system', content: system },
    { role: 'user', content: JSON.stringify(context) },
  ]);
  const parsed = JSON.parse(extractJsonBlock(response.text));
  const chaptersRaw = Array.isArray(parsed.chapters) ? parsed.chapters : [];
  const chapters = chaptersRaw.slice(0, 24).map((chapter: any, index: number) => ({
    title: String(chapter.title || `Chapter ${index + 1}`).slice(0, 120),
    startSec: Math.max(0, Number(chapter.startSec) || index * 300),
    durationSec: Math.max(1, Number(chapter.durationSec) || Math.min(300, duration - index * 300)),
    purpose: String(chapter.purpose || '').slice(0, 500),
    visualApproach: String(chapter.visualApproach || '').slice(0, 500),
    storyBeats: Array.isArray(chapter.storyBeats) ? chapter.storyBeats.slice(0, 8).map((beat: unknown) => String(beat).slice(0, 240)) : [],
  }));
  // Keep a useful chapter skeleton even if a provider returns fewer chapters than requested.
  let cursor = 0;
  const normalized = Array.from({ length: chapterCount }, (_, index) => {
    const chapter: any = chapters[index] || {};
    const chapterDuration = Math.min(300, duration - cursor);
    const next = {
      title: String(chapter.title || `Chapter ${index + 1}`), startSec: cursor, durationSec: chapterDuration,
      purpose: String(chapter.purpose || 'Advance the core story with a distinct new idea'),
      visualApproach: String(chapter.visualApproach || input.mode),
      storyBeats: Array.isArray(chapter.storyBeats) ? chapter.storyBeats : [],
    };
    cursor += chapterDuration;
    return next;
  }).filter((chapter: any) => chapter.durationSec > 0);
  return {
    plan: {
      title: String(parsed.title || 'Untitled Video Plan').slice(0, 140),
      logline: String(parsed.logline || input.prompt).slice(0, 800),
      targetDurationSec: duration,
      audience: String(parsed.audience || 'General audience').slice(0, 240),
      narrativeArc: String(parsed.narrativeArc || 'Hook → development → payoff').slice(0, 800),
      visualStyle: String(parsed.visualStyle || 'Cinematic, coherent visual direction').slice(0, 500),
      audioDirection: String(parsed.audioDirection || 'Music and sound design support the story').slice(0, 500),
      chapters: normalized,
    },
    providerId: response.providerId,
    model: response.model,
  };
}

async function createTimelineSegment(input: {
  prompt: string;
  mode: string;
  aspectRatio: string;
  segmentStartSec: number;
  segmentDurationSec: number;
  chapter: Record<string, unknown>;
  videoPlan: Record<string, unknown>;
  catalogOptions: unknown[];
  availableStyles: string[];
  availableMedia: unknown[];
  providerCandidates: ProviderCandidate[];
  includeAudio: boolean;
  firstSegment: boolean;
}) {
  const start = input.segmentStartSec;
  const end = start + input.segmentDurationSec;
  const system = `You are a professional timeline editor and motion-graphics director. Create ONE contiguous chapter segment of a longer video from the brief. Return JSON only: {"assistantMessage":"...","clips":[{ "id":"unique", "name":"...", "track":0, "kind":"opus-motion|image|video|text-overlay", "startSec":0, "durationSec":12, "motionId":"catalog id", "motionProps":{}, "mediaSrc":"available source only", "overlayText":"", "overlaySubtext":"", "textColor":"#F8FAFC", "accentColor":"#3B82F6", "transition":"fade|slide|wipe|flip|iris|cut", "transitionSec":0.4, "opusStyleId":null, "vfx":{"shake":0,"zoomPulse":15,"kenBurns":20,"glow":10,"glitch":0,"blur":0,"vignette":20,"filmGrain":10,"particles":0,"colorLut":"cinema-teal-orange","speed":1}}], "audioClips":[]}. You are making a long-form video, not a short reel. The visual scene track MUST cover the requested segment from its start through its end, with sequential non-overlapping scene clips. Use purposeful average shot lengths (usually 8–25 seconds, longer for interviews/explanations, shorter for high-energy sequences) and enough distinct scenes to cover the entire chapter. Do not reuse the same motion repeatedly; vary wide/medium/detail, charts, typography, B-roll, diagrams and transitions. Do not invent asset URLs: use only the supplied availableMedia src values or catalog motion IDs. Track 0 is sequential visuals; track 1 is overlays. All startSec values MUST be absolute video timecodes in seconds within [${start}, ${end}]. Clip durations must not cross the segment end. For each chapter, preserve the main film's visual identity while varying composition. Include audioClips only when includeAudio is true; BGM should span the whole video, otherwise add only relevant localized SFX. This is one chapter in a bigger plan: do not add a new opening or final conclusion unless this is the first or last chapter. If includeAudio is true, create a few chapter-specific SFX; only create a full-length BGM bed when firstSegment is true. For later chapters, do not restart or duplicate the background music. Use the exact textProps/colorProps from catalog options when setting motionProps.`;
  const context = {
    userPrompt: input.prompt,
    mode: input.mode,
    aspectRatio: input.aspectRatio,
    videoPlan: input.videoPlan,
    chapter: input.chapter,
    segmentStartSec: start,
    segmentEndSec: end,
    segmentDurationSec: input.segmentDurationSec,
    includeAudio: input.includeAudio,
    firstSegment: input.firstSegment,
    availableMedia: input.availableMedia,
    availableStyles: input.availableStyles.slice(0, 60),
    catalogOptions: input.catalogOptions,
  };
  const response = await callPlannerWithFallback(input.providerCandidates, [
    { role: 'system', content: system },
    { role: 'user', content: JSON.stringify(context) },
  ]);
  const parsed = JSON.parse(extractJsonBlock(response.text));
  const rawClips = Array.isArray(parsed.clips) ? parsed.clips : [];
  const visualClips = rawClips.filter((clip: any) => clip?.track !== 1);
  const overlays = rawClips.filter((clip: any) => clip?.track === 1);
  if (!visualClips.length) throw new Error(`The planner returned no scene clips for ${start}-${end}s.`);

  // Enforce continuous scene coverage even if the model returns approximate local timecodes.
  let cursor = start;
  const normalizedVisuals = visualClips.flatMap((clip: any, index: number) => {
    const remaining = Math.max(0, end - cursor);
    if (remaining <= 0.05) return [];
    const requestedDuration = Number(clip.durationSec);
    const fallbackDuration = Math.min(18, remaining / Math.max(1, visualClips.length - index));
    const durationSec = Math.min(remaining, Number.isFinite(requestedDuration) && requestedDuration > 0 ? requestedDuration : fallbackDuration);
    if (durationSec <= 0) return [];
    const next = { ...clip, id: `${Math.round(start)}-${index}-${String(clip.id || 'scene')}`,
      track: 0, startSec: Number(cursor.toFixed(2)), durationSec: Number(durationSec.toFixed(2)) };
    cursor += durationSec;
    return [next];
  });
  if (cursor < end) {
    const last = normalizedVisuals[normalizedVisuals.length - 1];
    last.durationSec = Number((last.durationSec + (end - cursor)).toFixed(2));
  }
  const normalizedOverlays = overlays.map((clip: any, index: number) => {
    let clipStart = Number(clip.startSec);
    if (!Number.isFinite(clipStart)) clipStart = start;
    if (clipStart < start) clipStart += start;
    clipStart = Math.min(end - 0.1, Math.max(start, clipStart));
    return { ...clip, id: `${Math.round(start)}-overlay-${index}-${String(clip.id || 'layer')}`,
      track: 1, startSec: Number(clipStart.toFixed(2)), durationSec: Math.max(0.3, Math.min(Number(clip.durationSec) || 3, end - clipStart)) };
  });
  const audioClips = input.includeAudio && Array.isArray(parsed.audioClips) ? parsed.audioClips.map((audio: any, index: number) => {
    let audioStart = Number(audio.startSec) || 0;
    if (audioStart < start) audioStart += start;
    audioStart = Math.min(end - 0.1, Math.max(start, audioStart));
    return { ...audio, id: `${Math.round(start)}-audio-${index}-${String(audio.id || 'audio')}`, startSec: audioStart,
      durationSec: Math.max(0.3, Math.min(Number(audio.durationSec) || 1, end - audioStart)) };
  }) : [];
  return { clips: [...normalizedVisuals, ...normalizedOverlays], audioClips, assistantMessage: parsed.assistantMessage || 'Chapter timeline created.', providerId: response.providerId, model: response.model };
}

async function runTimelinePlanningJob(job: PlanningJob, body: any) {
  const targetDurationSec = parseAndClampDuration(body.targetDurationSec);
  const videoPlan = body.videoPlan || {};
  const chapters = Array.isArray(videoPlan.chapters) ? videoPlan.chapters : [];
  const candidates = parseProviderCandidates(body.providerCandidates);
  const totalSegments = Math.ceil(targetDurationSec / 300);
  const catalogOptions = Array.isArray(body.catalogOptions) ? body.catalogOptions : [];
  const availableStyles = Array.isArray(body.availableStyles) ? body.availableStyles : [];
  const availableMedia = Array.isArray(body.availableMedia) ? body.availableMedia : [];
  const clips: any[] = [];
  const audioClips: any[] = [];
  const providerUsage: Record<string, number> = {};
  const modelUsage: Record<string, number> = {};
  for (let index = 0; index < totalSegments; index += 1) {
    const segmentStartSec = index * 300;
    const segmentDurationSec = Math.min(300, targetDurationSec - segmentStartSec);
    const chapter = chapters.find((c: any) => Number(c.startSec) <= segmentStartSec && Number(c.startSec) + Number(c.durationSec) > segmentStartSec)
      || chapters[index] || { title: `Chapter ${index + 1}`, purpose: '', visualApproach: '', storyBeats: [] };
    job.progress = Math.round((index / totalSegments) * 100);
    job.message = `Building chapter ${index + 1} of ${totalSegments} · ${chapter.title || 'Video section'}`;
    job.updatedAt = Date.now();
    const segment = await createTimelineSegment({
      prompt: String(body.prompt || videoPlan.logline || 'Create the video described in the approved plan.'),
      mode: String(body.mode || 'hybrid'), aspectRatio: String(body.aspectRatio || '16:9'),
      segmentStartSec, segmentDurationSec, chapter, videoPlan, catalogOptions, availableStyles, availableMedia,
      providerCandidates: candidates, includeAudio: true, firstSegment: index === 0,
    });
    clips.push(...segment.clips);
    audioClips.push(...segment.audioClips);
    providerUsage[segment.providerId] = (providerUsage[segment.providerId] || 0) + 1;
    modelUsage[segment.model] = (modelUsage[segment.model] || 0) + 1;
    job.progress = Math.round(((index + 1) / totalSegments) * 100);
    job.message = `Completed chapter ${index + 1} of ${totalSegments}`;
    job.updatedAt = Date.now();
  }
  // A single background music bed, if returned, should span the full edit rather than stop after chapter one.
  for (const audio of audioClips) {
    if (audio.kind === 'bgm' && Number(audio.startSec) <= 0.1) audio.durationSec = targetDurationSec;
  }
  const mostUsedProvider = Object.entries(providerUsage).sort((a, b) => b[1] - a[1])[0]?.[0] || 'unknown';
  job.result = {
    title: String(videoPlan.title || 'AI Directed Long-form Video'),
    aspectRatio: body.aspectRatio || '16:9', fps: 30, background: '#08090D', globalStyleId: null,
    clips, audioClips,
    assistantMessage: `Created a ${Math.round(targetDurationSec / 60)}-minute editable timeline in ${totalSegments} chapter batches. Routed most chapters through ${mostUsedProvider}.`,
    providerUsage,
  };
  job.status = 'done';
  job.progress = 100;
  job.message = 'Timeline ready — opening the preview';
  job.updatedAt = Date.now();
}

function extractHtmlMeta(html: string): { title?: string; description?: string; ogSiteName?: string } {
  const titleMatch = html.match(/<title[^>]*>([^<]{1,200})<\/title>/i);
  const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{1,250})["']/i);
  const desc =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']{1,400})["']/i) ||
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']{1,400})["']/i);
  const site = html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']{1,120})["']/i);
  return {
    title: (ogTitle?.[1] || titleMatch?.[1])?.trim(),
    description: desc?.[1]?.trim(),
    ogSiteName: site?.[1]?.trim(),
  };
}

async function fetchReferenceMetadata(urlStr: string): Promise<Record<string, unknown>> {
  const parsed = await assertSafeExternalUrl(urlStr);
  const host = parsed.hostname.toLowerCase();

  try {
    if (host.includes('youtube.com') || host.includes('youtu.be')) {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.toString())}&format=json`;
      const r = await fetch(oembedUrl, { signal: AbortSignal.timeout(8000) });
      if (r.ok) {
        const j = (await r.json()) as Record<string, unknown>;
        return {
          platform: 'YouTube',
          url: parsed.toString(),
          title: j.title,
          author: j.author_name,
          thumbnailUrl: j.thumbnail_url,
          aspectHint: Number(j.height) > Number(j.width) ? '9:16' : '16:9',
        };
      }
    }

    if (host.includes('vimeo.com')) {
      const oembedUrl = `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(parsed.toString())}`;
      const r = await fetch(oembedUrl, { signal: AbortSignal.timeout(8000) });
      if (r.ok) {
        const j = (await r.json()) as Record<string, unknown>;
        return {
          platform: 'Vimeo',
          url: parsed.toString(),
          title: j.title,
          author: j.author_name,
          durationSec: j.duration,
          description: j.description,
          thumbnailUrl: j.thumbnail_url,
        };
      }
    }

    const resp = await fetch(parsed.toString(), {
      method: 'GET',
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KineoStudioBot/1.0)' },
      signal: AbortSignal.timeout(8000),
    });
    const contentType = resp.headers.get('content-type') || '';
    const contentLength = resp.headers.get('content-length') || undefined;

    if (contentType.startsWith('video/') || /\.(mp4|webm|mov)(\?|$)/i.test(parsed.pathname)) {
      return {
        platform: 'Direct Video',
        url: parsed.toString(),
        contentType,
        contentLength,
        title: path.basename(parsed.pathname) || 'Direct Video Clip',
      };
    }

    if (contentType.includes('text/html')) {
      const reader = resp.body?.getReader();
      let html = '';
      if (reader) {
        const decoder = new TextDecoder();
        let bytes = 0;
        while (bytes < 120_000) {
          const { done, value } = await reader.read();
          if (done) break;
          html += decoder.decode(value, { stream: true });
          bytes += value.byteLength;
        }
        reader.cancel().catch(() => {});
      }
      const meta = extractHtmlMeta(html);
      return {
        platform: meta.ogSiteName || host,
        url: parsed.toString(),
        ...meta,
      };
    }

    return {
      platform: host,
      url: parsed.toString(),
      contentType,
    };
  } catch (err) {
    return {
      platform: host,
      url: parsed.toString(),
      fetchNote: err instanceof Error ? err.message : 'Metadata fetch limited; inferred from URL & user notes.',
    };
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      defaultModel: DEFAULT_GEMINI_MODEL,
    });
  });

  // Live ping for the server-managed Gemini profile (a health flag alone is not a model test).
  app.post('/api/provider/test-gemini', async (req, res) => {
    const started = Date.now();
    try {
      const model = typeof req.body?.model === 'string' && req.body.model.trim() ? req.body.model.trim() : DEFAULT_GEMINI_MODEL;
      const ai = getGeminiClient();
      await ai.models.generateContent({
        model,
        contents: 'Reply with OK.',
        config: { maxOutputTokens: 5, temperature: 0 },
      });
      res.json({ ok: true, latencyMs: Date.now() - started, model, message: 'Gemini model ping succeeded' });
    } catch (error) {
      res.status(502).json({ error: error instanceof Error ? error.message : 'Gemini model test failed', latencyMs: Date.now() - started });
    }
  });

  // Lightweight model ping used immediately after a model is selected.
  app.post('/api/provider/test', async (req, res) => {
    const started = Date.now();
    try {
      const { baseUrl, apiKey, model } = req.body as { baseUrl?: string; apiKey?: string; model?: string };
      if (!baseUrl || !model) { res.status(400).json({ error: 'baseUrl and model are required.' }); return; }
      const safeBase = await assertSafeExternalUrl(sanitizeBaseUrl(baseUrl));
      const endpoint = `${safeBase.toString().replace(/\/+$/, '')}/chat/completions`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (apiKey?.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;
      const upstream = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply with OK.' }], max_tokens: 5, temperature: 0 }), signal: AbortSignal.timeout(12000) });
      const bodyText = await upstream.text();
      if (!upstream.ok) { res.status(upstream.status).json({ error: `HTTP ${upstream.status}: ${bodyText.slice(0, 240)}`, latencyMs: Date.now() - started }); return; }
      res.json({ ok: true, latencyMs: Date.now() - started, message: 'Model ping succeeded' });
    } catch (err) { res.status(502).json({ error: err instanceof Error ? err.message : 'Model test failed', latencyMs: Date.now() - started }); }
  });

  // Proxy /models discovery for BYOK OpenAI-compatible endpoints (apiqik.com, tokenharbor.ai, custom)
  app.post('/api/provider/models', async (req, res) => {
    try {
      const { baseUrl, apiKey } = req.body as { baseUrl?: string; apiKey?: string };
      if (!baseUrl) {
        res.status(400).json({ error: 'baseUrl is required.' });
        return;
      }
      const safeBase = await assertSafeExternalUrl(sanitizeBaseUrl(baseUrl));
      const modelsUrl = `${safeBase.toString().replace(/\/+$/, '')}/models`;

      const headers: Record<string, string> = { Accept: 'application/json' };
      if (apiKey?.trim()) {
        headers['Authorization'] = `Bearer ${apiKey.trim()}`;
      }

      const upstream = await fetch(modelsUrl, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(15000),
      });
      const text = await upstream.text();
      if (!upstream.ok) {
        res.status(upstream.status).json({
          error: `Upstream returned HTTP ${upstream.status}`,
          details: text.slice(0, 300),
        });
        return;
      }

      let parsed: any;
      try {
        parsed = JSON.parse(text);
      } catch {
        res.status(502).json({ error: 'Endpoint did not return valid JSON from /models.' });
        return;
      }

      const rawList = Array.isArray(parsed?.data)
        ? parsed.data
        : Array.isArray(parsed?.models)
          ? parsed.models
          : Array.isArray(parsed)
            ? parsed
            : [];

      const models = rawList
        .map((m: any) => {
          if (typeof m === 'string') return { id: m, name: m };
          const id = m?.id || m?.name || m?.model;
          if (!id) return null;
          return {
            id: String(id),
            name: String(m?.name || id),
            owned_by: m?.owned_by ? String(m.owned_by) : undefined,
          };
        })
        .filter(Boolean);

      res.json({ models, count: models.length });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to fetch models.',
      });
    }
  });

  // Analyze 1..N reference video URLs into a structured Reference Blueprint
  app.post('/api/reference/analyze', async (req, res) => {
    try {
      const { references, customProvider } = req.body as {
        references?: Array<{ url: string; label?: string; notes?: string }>;
        customProvider?: { baseUrl: string; apiKey: string; model: string } | null;
        providerCandidates?: ProviderCandidate[];
        targetDurationSec?: number;
        playheadSec?: number;
        selectedClip?: Record<string, unknown> | null;
      };

      if (!Array.isArray(references) || references.length === 0) {
        res.status(400).json({ error: 'Provide at least one reference video URL.' });
        return;
      }
      if (references.length > 8) {
        res.status(400).json({ error: 'Maximum 8 reference URLs per analysis.' });
        return;
      }

      const fetchedMeta = await Promise.all(
        references.map(async (ref, idx) => {
          const meta = await fetchReferenceMetadata(ref.url);
          return {
            index: idx + 1,
            label: ref.label || `Reference ${idx + 1}`,
            notes: ref.notes || '',
            ...meta,
          };
        }),
      );

      const sysPrompt = `You are a senior motion graphics & VFX creative director. Analyze the provided reference video metadata, URLs, and creator notes to produce a concrete, actionable Reference Blueprint JSON for recreating the pacing, hook structure, visual rhythm, motion style, VFX cues, and audio mood.

Return strictly valid JSON with this exact shape:
{
  "summary": "2-3 sentence synthesis of the combined reference style",
  "hookStyle": "short description of the first 2-3 second hook pattern",
  "avgShotSec": 2.4,
  "pacingBpm": 124,
  "recommendedAspectRatio": "16:9" | "9:16" | "1:1",
  "motionStyle": "kinetic-typography | hud-tech | editorial-clean | 3d-showcase | fast-cut-reel",
  "vfxIntensity": "subtle" | "medium" | "high",
  "colorMood": "description of palette and LUT mood",
  "audioMood": "description of music/SFX rhythm",
  "scenes": [
    {
      "role": "Hook | Problem | Reveal | Proof | CTA",
      "durationSec": 2.5,
      "sourceRefLabel": "Reference 1",
      "motionHint": "recommended motion approach",
      "vfxHint": "shake/zoom/glitch/glow/lut cue",
      "sfxHint": "whoosh/impact/riser/sub-drop cue"
    }
  ]
}`;

      const userPrompt = `Analyze these ${fetchedMeta.length} reference video(s):\n${JSON.stringify(fetchedMeta, null, 2)}`;

      let rawJson: string;
      if (customProvider?.baseUrl && customProvider?.model) {
        rawJson = await callOpenAICompatibleChat({
          baseUrl: customProvider.baseUrl,
          apiKey: customProvider.apiKey,
          model: customProvider.model,
          messages: [
            { role: 'system', content: sysPrompt },
            { role: 'user', content: userPrompt },
          ],
          jsonMode: true,
        });
      } else {
        const ai = getGeminiClient();
        const response = await ai.models.generateContent({
          model: DEFAULT_GEMINI_MODEL,
          contents: userPrompt,
          config: {
            systemInstruction: sysPrompt,
            responseMimeType: 'application/json',
          },
        });
        rawJson = response.text ?? '{}';
      }

      const blueprint = JSON.parse(extractJsonBlock(rawJson));
      res.json({ blueprint, extractedMetadata: fetchedMeta });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Reference analysis failed.',
      });
    }
  });

  // Pre-production plan: this route does not generate timeline clips or modify the current project.
  app.post('/api/ai/brief', async (req, res) => {
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      if (!prompt) { res.status(400).json({ error: 'A video prompt is required.' }); return; }
      const result = await createVideoBrief({
        prompt: prompt.slice(0, 12000), targetDurationSec: parseAndClampDuration(req.body?.targetDurationSec),
        mode: String(req.body?.mode || 'hybrid'), aspectRatio: String(req.body?.aspectRatio || '16:9'),
        providerCandidates: parseProviderCandidates(req.body?.providerCandidates),
      });
      res.json(result);
    } catch (error) {
      res.status(502).json({ error: error instanceof Error ? error.message : 'Unable to create the video plan.' });
    }
  });

  // Long-form generation runs as a pollable job so a 60+ minute timeline is not one giant model response.
  app.post('/api/ai/plan/start', async (req, res) => {
    try {
      if (!req.body?.videoPlan || !Array.isArray(req.body.videoPlan.chapters)) {
        res.status(400).json({ error: 'An approved video plan is required.' }); return;
      }
      const id = randomUUID();
      trimPlanningJobs();
      const duration = parseAndClampDuration(req.body.targetDurationSec);
      const total = Math.ceil(duration / 300);
      const job: PlanningJob = { id, status: 'running', progress: 0, total, message: 'Preparing chapter generation…', updatedAt: Date.now() };
      planningJobs.set(id, job);
      res.status(202).json({ jobId: id, totalSegments: total });
      void runTimelinePlanningJob(job, req.body).catch((error) => {
        job.status = 'error';
        job.error = error instanceof Error ? error.message : 'Long-form planning failed.';
        job.message = 'Generation stopped';
        job.updatedAt = Date.now();
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Could not start generation.' });
    }
  });

  app.get('/api/ai/plan/jobs/:id', (req, res) => {
    const job = planningJobs.get(req.params.id);
    if (!job) { res.status(404).json({ error: 'Planning job not found or expired.' }); return; }
    res.json(job);
  });

  // Main AI Video Planner & Iterative Timeline Editor (Gemini default or BYOK custom provider)
  app.post('/api/ai/plan', async (req, res) => {
    try {
      const {
        prompt,
        editInstruction,
        mode = 'hybrid',
        aspectRatio = '16:9',
        currentProject,
        blueprint,
        catalogOptions,
        availableStyles,
        availableMedia,
        customProvider,
        providerCandidates,
        targetDurationSec,
        playheadSec,
        selectedClip,
      } = req.body as {
        prompt: string;
        editInstruction?: string;
        mode?: 'motion-graphics' | 'auto-vfx' | 'hybrid';
        aspectRatio?: '16:9' | '9:16' | '1:1';
        currentProject?: Record<string, unknown> | null;
        blueprint?: Record<string, unknown> | null;
        catalogOptions?: Array<{ id: string; title: string; category: string; textProps: string[]; colorProps: string[]; imageProps: string[]; overlay: boolean; durationInFrames: number }>;
        availableStyles?: string[];
        availableMedia?: Array<{ id: string; name: string; kind: 'image' | 'video'; src: string }>;
        customProvider?: { baseUrl: string; apiKey: string; model: string } | null;
        providerCandidates?: ProviderCandidate[];
        targetDurationSec?: number;
        playheadSec?: number;
        selectedClip?: Record<string, unknown> | null;
      };

      if (!prompt || typeof prompt !== 'string') {
        res.status(400).json({ error: 'prompt is required.' });
        return;
      }

      const systemInstruction = `You are Kineo AI, an expert motion graphics director, VFX supervisor, and timeline editor.
You generate AND iteratively edit structured VideoProject JSON specs powered by opus-motion-library + real media clips + Auto-VFX + synthesized WebAudio SFX.

STRICT RULES:
1. Return ONLY valid JSON matching the schema:
{
  "assistantMessage": "Concise 1-2 sentence explanation of what was created or changed.",
  "title": "Short project title",
  "aspectRatio": "16:9" | "9:16" | "1:1",
  "fps": 30,
  "background": "#0B0D11",
  "globalStyleId": "optional style id from availableStyles or null",
  "clips": [
    {
      "id": "unique-id",
      "name": "Scene 1: Hook",
      "track": 0,
      "kind": "opus-motion" | "image" | "video" | "text-overlay",
      "startSec": 0,
      "durationSec": 3.0,
      "motionId": "MUST be one of the provided catalogOptions ids when kind is opus-motion",
      "motionProps": { "title": "Custom headline", ... },
      "mediaSrc": "MUST be one of availableMedia src (or existing clip mediaSrc) when kind is image or video",
      "overlayText": "Headline for text-overlay",
      "overlaySubtext": "Subtext for text-overlay",
      "textColor": "#FFFFFF",
      "accentColor": "#3B82F6",
      "transition": "fade" | "slide" | "wipe" | "flip" | "iris" | "cut",
      "transitionSec": 0.4,
      "opusStyleId": "optional style id from availableStyles",
      "vfx": {
        "shake": 0,
        "zoomPulse": 20,
        "kenBurns": 35,
        "glow": 25,
        "glitch": 0,
        "blur": 0,
        "vignette": 30,
        "filmGrain": 15,
        "particles": 0,
        "colorLut": "none" | "cinema-teal-orange" | "noir-mono" | "vintage-warm" | "neon-contrast" | "emerald-matrix" | "bleach-bypass",
        "speed": 1
      }
    }
  ],
  "audioClips": [
    {
      "id": "aud-1",
      "name": "Impact Whoosh",
      "kind": "sfx" | "bgm",
      "preset": "whoosh" | "impact" | "riser" | "glitch-zap" | "ui-click" | "sub-drop" | "chime" | "synth-pulse" | "ambient-pad" | "driving-beat",
      "startSec": 0,
      "durationSec": 1.2,
      "volume": 0.8,
      "fadeInSec": 0.05,
      "fadeOutSec": 0.3,
      "muted": false,
      "solo": false
    }
  ]
}

2. Track semantics:
- Track 0: Primary sequential visual scenes. For a new short video, follow the prompt's requested runtime. This endpoint is for targeted edits or explicitly short videos; long-form projects are planned chapter-by-chapter by the long-form job route. Never force a new project's duration to 9-20 seconds when a longer target is supplied.
- Track 1: Overlay layers (kind: "text-overlay" OR an overlay-capable "opus-motion" where overlay=true, e.g. kinetic captions, badges, particles, light-leaks, HUD overlays).
- Always customize motionProps using the exact textProps / colorProps keys listed in catalogOptions!
- When editing an existing currentProject, preserve unmodified clips, IDs, ordering, duration and settings. Modify only the relevant time range or selected clip. If playheadSec is supplied, interpret references such as 'this part', 'here', 'at the playhead' as the clip intersecting that timestamp; do not rebuild the entire video.
- If the user provides a timecode or time range, match it to the corresponding clip(s), edit only those clip(s), and preserve all other clip IDs and data.
- Do not repeatedly regenerate the same video: if this is an edit request, return the updated existing project with only the requested changes.`;

      const contextPayload = {
        userPrompt: prompt,
        requestedMode: mode,
        requestedAspectRatio: aspectRatio,
        isEditOfExistingProject: Boolean(currentProject),
        currentProject: currentProject ?? undefined,
        selectedClip: selectedClip ?? undefined,
        playheadSec: typeof playheadSec === 'number' ? playheadSec : undefined,
        targetDurationSec: typeof targetDurationSec === 'number' ? targetDurationSec : undefined,
        referenceBlueprint: blueprint ?? undefined,
        availableMedia: availableMedia ?? [],
        availableStyles: (availableStyles ?? []).slice(0, 60),
        catalogOptions: catalogOptions ?? [],
      };

      const userContent = JSON.stringify(contextPayload);

      const candidates = parseProviderCandidates(providerCandidates);
      if (candidates.length === 0 && customProvider?.baseUrl && customProvider?.model) {
        candidates.push({ id: 'active-custom', name: 'Active provider', baseUrl: customProvider.baseUrl, apiKey: customProvider.apiKey || '', model: customProvider.model });
      }
      const response = await callPlannerWithFallback(candidates, [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userContent },
      ]);
      const parsed = JSON.parse(extractJsonBlock(response.text));
      const safeResult = currentProject
        ? preserveUntargetedProjectData(parsed, currentProject, typeof editInstruction === 'string' ? editInstruction : prompt, playheadSec, selectedClip)
        : parsed;
      res.json({ ...safeResult, providerId: response.providerId, modelUsed: response.model });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'AI planning request failed.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kineo Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Kineo Studio server:', err);
  process.exit(1);
});
