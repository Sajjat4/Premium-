import React, { useRef, useState } from 'react';
import {
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  MessageSquare,
  Music,
  Plus,
  Send,
  Trash2,
  Upload,
  Wand2,
  Eye,
  EyeOff,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Settings2,
  Clock3,
} from 'lucide-react';
import type {
  ChatMessage,
  GenerationMode,
  MediaAsset,
  ReferenceBlueprint,
  ReferenceLinkItem,
  ProviderProfile,
  VideoPlan,
} from '../types/studio';

interface AiDirectorPanelProps {
  mode: GenerationMode;
  onChangeMode: (mode: GenerationMode) => void;
  editMode: 'auto' | 'new' | 'refine';
  onChangeEditMode: (mode: 'auto' | 'new' | 'refine') => void;
  messages: ChatMessage[];
  isGenerating: boolean;
  onSendPrompt: (prompt: string) => void;
  profiles: ProviderProfile[];
  activeProfileId: string;
  onSelectActiveProfile: (id: string) => void;
  onUpdateProfile: (id: string, patch: Partial<ProviderProfile>) => void;
  targetDurationMinutes: number;
  onChangeTargetDurationMinutes: (minutes: number) => void;
  pendingPlan: VideoPlan | null;
  onGenerateFromPlan: () => void;
  onDiscardPlan: () => void;
  planProgress: { progress: number; message: string } | null;
  playheadSec: number;
  selectedClipLabel: string | null;
  references: ReferenceLinkItem[];
  onChangeReferences: (refs: ReferenceLinkItem[]) => void;
  blueprint: ReferenceBlueprint | null;
  isAnalyzingRefs: boolean;
  refError: string | null;
  onAnalyzeReferences: () => void;
  onGenerateFromBlueprint: () => void;
  mediaAssets: MediaAsset[];
  onUploadFiles: (files: FileList) => void;
  onAddMediaToTimeline: (asset: MediaAsset) => void;
  onReplaceSelectedWithMedia: (asset: MediaAsset) => void;
  hasSelectedVisualClip: boolean;
  onApplyColorLut: (lut: import('../types/studio').ColorLut) => void;
  projectClips: import('../types/studio').TimelineClip[];
}

export const AiDirectorPanel: React.FC<AiDirectorPanelProps> = ({
  mode,
  onChangeMode,
  editMode,
  onChangeEditMode,
  messages,
  isGenerating,
  onSendPrompt,
  profiles,
  activeProfileId,
  onSelectActiveProfile,
  onUpdateProfile,
  targetDurationMinutes,
  onChangeTargetDurationMinutes,
  pendingPlan,
  onGenerateFromPlan,
  onDiscardPlan,
  planProgress,
  playheadSec,
  selectedClipLabel,
  references,
  onChangeReferences,
  blueprint,
  isAnalyzingRefs,
  refError,
  onAnalyzeReferences,
  onGenerateFromBlueprint,
  mediaAssets,
  onUploadFiles,
  onAddMediaToTimeline,
  onReplaceSelectedWithMedia,
  hasSelectedVisualClip,
  onApplyColorLut,
  projectClips,
}) => {
  const [paletteScan, setPaletteScan] = useState<{ colors: string[]; lut: import('../types/studio').ColorLut; label: string; scanned: number } | null>(null);
  const [scanningPalette, setScanningPalette] = useState(false);
  const scanPalette = async () => {
    setScanningPalette(true);
    const samples: number[][] = [];
    const visuals = [...mediaAssets.filter((a) => a.kind === 'image' || a.kind === 'video').map(a => ({src:a.src,kind:a.kind})), ...projectClips.filter(c => c.mediaSrc && (c.kind === 'image' || c.kind === 'video')).map(c => ({src:c.mediaSrc!,kind:c.kind}))];
    const seen = new Set<string>();
    for (const asset of visuals) {
      if (seen.has(asset.src)) continue;
      seen.add(asset.src);
      try {
        let source: HTMLImageElement | HTMLVideoElement;
        if (asset.kind === 'video') {
          const video = document.createElement('video');
          video.crossOrigin = 'anonymous'; video.muted = true; video.playsInline = true; video.preload = 'metadata'; video.src = asset.src;
          await new Promise<void>((resolve, reject) => { video.onloadeddata = () => resolve(); video.onerror = () => reject(new Error('video unavailable')); });
          try { video.currentTime = Math.min(0.25, video.duration || 0); await new Promise<void>(resolve => { video.onseeked = () => resolve(); setTimeout(resolve, 700); }); } catch {}
          source = video;
        } else {
          const img = new Image(); img.crossOrigin = 'anonymous'; img.src = asset.src;
          await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('asset unavailable')); });
          source = img;
        }
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 24;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) continue;
        ctx.drawImage(source, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let r = 0, g = 0, b = 0, count = 0;
        for (let i = 0; i < data.length; i += 16) { if (data[i+3] > 20) { r += data[i]; g += data[i+1]; b += data[i+2]; count++; } }
        if (count) samples.push([r/count, g/count, b/count]);
      } catch { /* Skip inaccessible or unsupported assets gracefully. */ }
    }
    if (samples.length) {
      const avg = samples.reduce((a, c) => a.map((v, i) => v + c[i]), [0,0,0]).map(v => Math.round(v/samples.length));
      const hueBias = avg[0] > avg[2] * 1.18 ? 'warm' : avg[2] > avg[0] * 1.18 ? 'cool' : 'balanced';
      const lut: import('../types/studio').ColorLut = hueBias === 'warm' ? 'vintage-warm' : hueBias === 'cool' ? 'cinema-teal-orange' : avg[1] > avg[0] * 1.1 ? 'emerald-matrix' : 'cinema-teal-orange';
      const label = hueBias === 'warm' ? 'Warm / amber cohesion' : hueBias === 'cool' ? 'Cool cinematic cohesion' : 'Balanced cinematic palette';
      const colors = [avg, [Math.min(255,avg[0]+28),Math.min(255,avg[1]+18),Math.min(255,avg[2]+12)], [Math.max(0,avg[0]-35),Math.max(0,avg[1]-35),Math.max(0,avg[2]-35)]].map(rgb => '#' + rgb.map(v=>v.toString(16).padStart(2,'0')).join(''));
      setPaletteScan({ colors, lut, label, scanned: samples.length });
    } else setPaletteScan({ colors: ['#64748b','#94a3b8','#cbd5e1'], lut: 'cinema-teal-orange', label: 'Default cinematic balance (no readable source frames)', scanned: 0 });
    setScanningPalette(false);
  };
  const [subTab, setSubTab] = useState<'chat' | 'refs' | 'media'>('chat');
  const [apiSettingsOpen, setApiSettingsOpen] = useState(false);
  const [showQuickKey, setShowQuickKey] = useState(false);
  const [quickApiBusy, setQuickApiBusy] = useState<'fetch' | 'test' | null>(null);
  const [quickApiResult, setQuickApiResult] = useState<{ state: 'ok' | 'error' | 'testing'; message: string } | null>(null);
  const activeProfile = profiles.find((item) => item.id === activeProfileId) || profiles[0];

  const quickTestModel = async (target: ProviderProfile, modelId: string) => {
    if (!modelId) return;
    setQuickApiBusy('test');
    setQuickApiResult({ state: 'testing', message: 'Testing selected model…' });
    try {
      if (target.kind === 'gemini-default') {
        const response = await fetch('/api/provider/test-gemini', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: modelId }) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Gemini model test failed');
        setQuickApiResult({ state: 'ok', message: `Connected · ${data.latencyMs}ms` });
        onUpdateProfile(target.id, { status: 'connected', statusMessage: `Connected · ${data.latencyMs}ms`, lastCheckedAt: new Date().toLocaleTimeString() });
        return;
      }
      const response = await fetch('/api/provider/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseUrl: target.baseUrl, apiKey: target.apiKey, model: modelId }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Model test failed (${response.status})`);
      setQuickApiResult({ state: 'ok', message: `Connected · ${data.latencyMs}ms` });
      onUpdateProfile(target.id, { status: 'connected', statusMessage: `Connected · ${data.latencyMs}ms`, lastCheckedAt: new Date().toLocaleTimeString() });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Model test failed';
      setQuickApiResult({ state: 'error', message });
      onUpdateProfile(target.id, { status: 'error', statusMessage: message, lastCheckedAt: new Date().toLocaleTimeString() });
    } finally {
      setQuickApiBusy(null);
    }
  };

  const quickFetchModels = async () => {
    if (!activeProfile) return;
    if (activeProfile.kind === 'gemini-default') {
      await quickTestModel(activeProfile, activeProfile.selectedPlannerModel);
      return;
    }
    if (!activeProfile.apiKey.trim()) {
      setQuickApiResult({ state: 'error', message: 'Add an API key first.' });
      return;
    }
    setQuickApiBusy('fetch');
    setQuickApiResult({ state: 'testing', message: 'Fetching model catalog…' });
    try {
      const response = await fetch('/api/provider/models', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseUrl: activeProfile.baseUrl, apiKey: activeProfile.apiKey }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Fetch failed (${response.status})`);
      const models = Array.isArray(data.models) ? data.models : [];
      if (!models.length) throw new Error('No models returned. Check the endpoint or enter a model ID in API & Models.');
      const preferred = models.find((model: any) => /deepseek.*v4[.-]?1.*flash/i.test(model.id)) || models.find((model: any) => /deepseek.*flash/i.test(model.id));
      const selected = models.some((model: any) => model.id === activeProfile.selectedPlannerModel)
        ? activeProfile.selectedPlannerModel : preferred?.id || models[0].id;
      onUpdateProfile(activeProfile.id, { fetchedModels: models, selectedPlannerModel: selected, selectedMediaModel: activeProfile.selectedMediaModel || selected, status: 'connected', statusMessage: `Fetched ${models.length} models`, lastCheckedAt: new Date().toLocaleTimeString() });
      setQuickApiResult({ state: 'ok', message: `Fetched ${models.length} models · testing ${selected}` });
      await quickTestModel({ ...activeProfile, fetchedModels: models, selectedPlannerModel: selected }, selected);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to fetch models';
      setQuickApiResult({ state: 'error', message });
      onUpdateProfile(activeProfile.id, { status: 'error', statusMessage: message, lastCheckedAt: new Date().toLocaleTimeString() });
    } finally {
      setQuickApiBusy(null);
    }
  };

  const formatDirectorTime = (seconds: number) => {
    const hours = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    return hours ? `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}` : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };
  const [promptInput, setPromptInput] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const uploadRef = useRef<HTMLInputElement | null>(null);

  const handleAddRef = () => {
    if (!newUrl.trim()) return;
    const item: ReferenceLinkItem = {
      id: `ref-${Date.now()}`,
      url: newUrl.trim(),
      label: newLabel.trim() || `Reference ${references.length + 1}`,
      notes: newNotes.trim(),
    };
    onChangeReferences([...references, item]);
    setNewUrl('');
    setNewLabel('');
    setNewNotes('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = promptInput.trim();
    if (!text || isGenerating) return;
    setPromptInput('');
    onSendPrompt(text);
  };

  const quickChips = [
    'Plan a 5-minute cinematic fintech product story with chapters, varied shots and designed sound',
    'Make the first 3 seconds faster with punchy zoom VFX',
    'Add glitch VFX on scene 2 and a whoosh sound on transition',
    'Switch to vertical 9:16 social reel pacing with bold kinetic captions',
  ];

  return (
    <aside className="ai-director-panel w-[330px] shrink-0 border-r border-white/[0.08] bg-[#12151C] flex flex-col min-h-0">
      {/* Sub-navigation */}
      <div className="p-3 border-b border-white/[0.08]">
        <div className="grid grid-cols-3 gap-1 bg-[#0B0D11] p-1 rounded-lg border border-white/[0.06]">
          <button
            type="button"
            onClick={() => setSubTab('chat')}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'chat' ? 'bg-[#1D222D] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            AI Chat
          </button>
          <button
            type="button"
            onClick={() => setSubTab('refs')}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'refs' ? 'bg-[#1D222D] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            Refs {references.length > 0 ? `(${references.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('media')}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'media' ? 'bg-[#1D222D] text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            Media
          </button>
        </div>
      </div>

      {subTab === 'chat' && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Compact provider/model controls stay beside the director chat. */}
          <div className="px-3.5 pt-3 pb-2 border-b border-white/[0.06]">
            <button type="button" onClick={() => setApiSettingsOpen((open) => !open)} className="w-full flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.035] px-3 py-2 text-left hover:bg-white/[0.06] transition-colors">
              <span className="flex items-center gap-2 min-w-0"><span className={`w-2 h-2 rounded-full shrink-0 ${quickApiResult?.state === 'ok' || activeProfile?.status === 'connected' ? 'bg-emerald-400' : quickApiResult?.state === 'error' || activeProfile?.status === 'error' ? 'bg-rose-400' : 'bg-amber-300'}`} /><span className="min-w-0"><span className="block text-[10px] uppercase tracking-[0.12em] text-slate-500">AI engine</span><span className="block truncate text-[11px] font-medium text-slate-200">{activeProfile?.name || 'Select provider'} · {activeProfile?.selectedPlannerModel || 'Choose model'}</span></span></span>
              <Settings2 className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${apiSettingsOpen ? 'rotate-90' : ''}`} />
            </button>
            {apiSettingsOpen && activeProfile && <div className="mt-2 rounded-xl border border-white/[0.08] bg-[#0D1016] p-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <label className="min-w-0 text-[10px] text-slate-500">Provider<select value={activeProfileId} onChange={(e) => { const next = profiles.find((profile) => profile.id === e.target.value); onSelectActiveProfile(e.target.value); setQuickApiResult(null); if (next?.selectedPlannerModel) void quickTestModel(next, next.selectedPlannerModel); }} className="mt-1 w-full min-w-0 rounded-lg border border-white/[0.1] bg-[#171B23] px-2 py-2 text-[11px] text-slate-100 outline-none">{profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name}</option>)}</select></label>
                <label className="min-w-0 text-[10px] text-slate-500">Planner model<select value={activeProfile.selectedPlannerModel} onChange={(e) => { const modelId = e.target.value; onUpdateProfile(activeProfile.id, { selectedPlannerModel: modelId, selectedMediaModel: activeProfile.selectedMediaModel || modelId }); setQuickApiResult({ state: 'testing', message: 'Testing selected model…' }); void quickTestModel({ ...activeProfile, selectedPlannerModel: modelId }, modelId); }} disabled={activeProfile.kind === 'gemini-default' || activeProfile.fetchedModels.length === 0} className="mt-1 w-full min-w-0 rounded-lg border border-white/[0.1] bg-[#171B23] px-2 py-2 text-[11px] text-slate-100 outline-none disabled:opacity-60"><option value="">Fetch models</option>{activeProfile.fetchedModels.map((model) => <option key={model.id} value={model.id}>{model.id}</option>)}</select></label>
              </div>
              {activeProfile.kind !== 'gemini-default' && <label className="block text-[10px] text-slate-500">API key · auto-saved in this browser<div className="relative mt-1"><input value={activeProfile.apiKey} onChange={(e) => onUpdateProfile(activeProfile.id, { apiKey: e.target.value, status: 'untested', statusMessage: 'Key changed — fetch and test models' })} type={showQuickKey ? 'text' : 'password'} placeholder="Paste provider API key" autoComplete="off" className="w-full rounded-lg border border-white/[0.1] bg-[#171B23] pl-3 pr-9 py-2 text-[11px] font-mono text-slate-100 outline-none focus:border-blue-400/60"/><button type="button" onClick={() => setShowQuickKey((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400">{showQuickKey ? <EyeOff className="w-3.5 h-3.5"/> : <Eye className="w-3.5 h-3.5"/>}</button></div></label>}
              <div className="flex items-center gap-2"><button type="button" onClick={quickFetchModels} disabled={quickApiBusy !== null} className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-blue-500/15 border border-blue-400/25 px-2.5 py-2 text-[11px] font-semibold text-blue-200 disabled:opacity-50">{quickApiBusy === 'fetch' ? <Loader2 className="w-3 h-3 animate-spin"/> : <RefreshCw className="w-3 h-3"/>}Fetch & test</button><button type="button" onClick={() => void quickTestModel(activeProfile, activeProfile.selectedPlannerModel)} disabled={quickApiBusy !== null || !activeProfile.selectedPlannerModel} className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-2 text-[11px] text-slate-200 disabled:opacity-50">Test now</button></div>
              {quickApiResult && <div className={`flex items-start gap-1.5 text-[10px] leading-relaxed ${quickApiResult.state === 'ok' ? 'text-emerald-300' : quickApiResult.state === 'error' ? 'text-rose-300' : 'text-amber-200'}`}>{quickApiResult.state === 'ok' ? <CheckCircle2 className="w-3 h-3 shrink-0 mt-0.5"/> : quickApiResult.state === 'error' ? <AlertCircle className="w-3 h-3 shrink-0 mt-0.5"/> : <Loader2 className="w-3 h-3 shrink-0 mt-0.5 animate-spin"/>}{quickApiResult.message}</div>}
              <p className="text-[9px] text-slate-600">Keys are stored in browser localStorage, not encrypted. Avoid shared devices and never share this project with secrets included.</p>
            </div>}
          </div>

          {/* Generation Mode & Target */}
          <div className="px-3.5 py-2.5 border-b border-white/[0.06] space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Output Style</span>
              <div className="flex items-center gap-1">
                {(['motion-graphics', 'auto-vfx', 'hybrid'] as GenerationMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onChangeMode(m)}
                    className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                      mode === m
                        ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {m === 'motion-graphics' ? 'Motion' : m === 'auto-vfx' ? 'Auto-VFX' : 'Hybrid'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Prompt Behavior</span>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'auto', label: 'Auto' },
                    { id: 'refine', label: 'Edit Current' },
                    { id: 'new', label: 'New Video' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeEditMode(opt.id)}
                    className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                      editMode === opt.id
                        ? 'bg-white/10 text-white border border-white/15'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {editMode !== 'refine' && <div className="px-3.5 py-2 border-b border-white/[0.06] flex items-center justify-between gap-3">
            <div className="min-w-0"><div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] text-slate-500"><Clock3 className="w-3 h-3"/> Target runtime</div><div className="text-[10px] text-slate-500 mt-0.5">AI plans chapters before generating scenes</div></div>
            <select value={targetDurationMinutes} onChange={(e) => onChangeTargetDurationMinutes(Number(e.target.value))} disabled={isGenerating} className="shrink-0 rounded-lg border border-white/[0.1] bg-[#171B23] px-2.5 py-2 text-[11px] font-semibold text-slate-100 outline-none"><option value={5}>5 minutes</option><option value={10}>10 minutes</option><option value={15}>15 minutes</option><option value={30}>30 minutes</option><option value={60}>1 hour</option><option value={90}>90 minutes</option><option value={120}>2 hours</option></select>
          </div>}

          {/* Chat history */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-0">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-lg p-3 text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-blue-600/15 border border-blue-500/30 text-slate-100 ml-4'
                    : 'bg-[#181C25] border border-white/[0.07] text-slate-200 mr-2'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                  <span className="font-medium text-slate-300">
                    {msg.role === 'user' ? 'You' : 'Kineo Director'}
                  </span>
                  <span className="tabular-nums">
                    {msg.modelUsed ? `${msg.modelUsed} · ` : ''}
                    {msg.timestamp}
                  </span>
                </div>
                <p className="whitespace-pre-wrap">{msg.content}</p>
              </div>
            ))}

            {pendingPlan && <div className="rounded-2xl border border-blue-400/20 bg-blue-500/[0.055] p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="text-[10px] uppercase tracking-[0.14em] text-blue-300">Pre-production plan · review first</div><div className="mt-1 text-sm font-semibold text-white">{pendingPlan.title}</div></div><button type="button" onClick={onDiscardPlan} disabled={isGenerating} className="text-[10px] text-slate-500 hover:text-white">Discard</button></div>
              <p className="text-[11px] leading-relaxed text-slate-300">{pendingPlan.logline}</p>
              <div className="grid grid-cols-2 gap-2 text-[10px]"><div className="rounded-lg bg-black/20 p-2"><span className="block text-slate-500">Audience</span><span className="text-slate-200">{pendingPlan.audience}</span></div><div className="rounded-lg bg-black/20 p-2"><span className="block text-slate-500">Runtime</span><span className="text-slate-200">{Math.round(pendingPlan.targetDurationSec / 60)} min · {pendingPlan.chapters.length} chapters</span></div></div>
              <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">{pendingPlan.chapters.map((chapter, index) => <div key={`${chapter.startSec}-${index}`} className="flex gap-2 rounded-lg bg-black/15 px-2.5 py-2"><span className="shrink-0 font-mono text-[9px] text-blue-300">{formatDirectorTime(chapter.startSec)}</span><div className="min-w-0"><div className="text-[10px] font-semibold text-slate-200">{index + 1}. {chapter.title}</div><div className="text-[9px] text-slate-500 line-clamp-2">{chapter.purpose}</div></div></div>)}</div>
              <div className="text-[10px] text-slate-400"><span className="text-slate-500">Visual:</span> {pendingPlan.visualStyle}</div>
              <div className="text-[10px] text-slate-400"><span className="text-slate-500">Narrative:</span> {pendingPlan.narrativeArc}</div>
              {planProgress && <div className="space-y-1.5"><div className="flex justify-between text-[10px] text-blue-200"><span>{planProgress.message}</span><span>{planProgress.progress}%</span></div><div className="h-1.5 rounded-full bg-black/30 overflow-hidden"><div className="h-full rounded-full bg-blue-400 transition-all" style={{ width: `${planProgress.progress}%` }}/></div></div>}
              <button type="button" onClick={onGenerateFromPlan} disabled={isGenerating} className="w-full rounded-xl bg-blue-500 hover:bg-blue-400 disabled:opacity-50 px-3 py-2.5 text-[11px] font-semibold text-white shadow-lg shadow-blue-950/30">{isGenerating ? 'Building chapter timeline…' : `Generate ${Math.round(pendingPlan.targetDurationSec / 60)}-minute timeline`}</button>
              <p className="text-[9px] leading-relaxed text-slate-500">This creates an editable timeline in chapter batches. Final MP4 export still depends on browser memory, codec support and available assets.</p>
            </div>}

            {isGenerating && !planProgress && (
              <div className="rounded-xl p-3 bg-[#181C25] border border-white/[0.07] text-xs text-slate-300 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400 shrink-0" />
                <span>{editMode === 'refine' ? 'Applying targeted timeline edit…' : 'Understanding the prompt and preparing a story plan…'}</span>
              </div>
            )}
          </div>

          {/* Quick prompts */}
          <div className="px-3.5 pt-2 pb-1.5 border-t border-white/[0.06]">
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {quickChips.map((chip, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onSendPrompt(chip)}
                  disabled={isGenerating}
                  className="text-[11px] text-slate-300 hover:text-white bg-[#181C25] hover:bg-[#1F2430] border border-white/[0.07] rounded-md px-2.5 py-1 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
                >
                  {chip.length > 36 ? `${chip.slice(0, 36)}…` : chip}
                </button>
              ))}
            </div>
          </div>

          {/* Input Bar */}
          <form onSubmit={handleSubmit} className="p-3.5 pt-1.5">
            <div className="bg-[#0B0D11] border border-white/[0.1] focus-within:border-blue-500/60 rounded-lg p-2 flex flex-col gap-2">
              {(selectedClipLabel || playheadSec > 0) && <div className="flex items-center gap-1.5 text-[10px] text-sky-200 rounded-md bg-sky-400/[0.08] border border-sky-400/[0.14] px-2 py-1"><span className="w-1.5 h-1.5 rounded-full bg-sky-300"/><span className="truncate">Edit target · {formatDirectorTime(playheadSec)}{selectedClipLabel ? ` · ${selectedClipLabel}` : ' · playhead'}</span></div>}
              <textarea
                rows={2}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                placeholder={playheadSec > 0 ? `At ${formatDirectorTime(playheadSec)} · tell AI what to change here, or describe a new video…` : `Describe a new video, or use Edit Current to change a specific scene…`}
                className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 resize-none focus:outline-none leading-relaxed"
              />
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-500">
                  {editMode === 'refine' || selectedClipLabel ? `Playhead ${formatDirectorTime(playheadSec)} · ${selectedClipLabel || 'timeline'}` : blueprint ? 'Reference blueprint active' : 'Enter to prepare a plan'}
                </span>
                <button
                  type="submit"
                  disabled={!promptInput.trim() || isGenerating}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <Send className="w-3 h-3" />
                  {editMode === 'refine' ? 'Apply edit' : 'Plan video'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {subTab === 'refs' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-4 min-h-0">
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-200">Reference Video Links</h3>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Paste one or more YouTube, Vimeo, or direct MP4/WebM URLs. Kineo extracts metadata and synthesizes a pacing &amp; VFX blueprint.
            </p>
          </div>

          <div className="space-y-2 bg-[#0B0D11] p-3 rounded-lg border border-white/[0.07]">
            <input
              type="url"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="https://youtube.com/watch?v=... or .mp4"
              className="w-full bg-[#12151C] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500/60"
            />
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Label (e.g. Hook from Link 1)"
              className="w-full bg-[#12151C] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500/60"
            />
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Notes (e.g. Fast cuts, kinetic captions, zoom punch)"
              className="w-full bg-[#12151C] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500/60"
            />
            <button
              type="button"
              onClick={handleAddRef}
              disabled={!newUrl.trim()}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md bg-[#1D222D] hover:bg-[#262D3B] disabled:opacity-40 text-xs font-medium text-slate-100 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Reference Link
            </button>
          </div>

          {references.length > 0 && (
            <div className="space-y-2">
              {references.map((r) => (
                <div
                  key={r.id}
                  className="p-2.5 rounded-lg bg-[#181C25] border border-white/[0.07] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-200 truncate">{r.label}</div>
                    <div className="text-[11px] text-blue-400 truncate">{r.url}</div>
                    {r.notes && <div className="text-[11px] text-slate-400 mt-1">{r.notes}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={() => onChangeReferences(references.filter((x) => x.id !== r.id))}
                    className="p-1 text-slate-500 hover:text-rose-400 transition-colors shrink-0"
                    title="Remove reference"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              <button
                type="button"
                onClick={onAnalyzeReferences}
                disabled={isAnalyzingRefs}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                {isAnalyzingRefs ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                {isAnalyzingRefs ? 'Analyzing References...' : 'Analyze References'}
              </button>
            </div>
          )}

          {refError && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {refError}
            </div>
          )}

          {blueprint && (
            <div className="p-3 rounded-lg bg-[#181C25] border border-white/[0.08] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Reference Blueprint</span>
                <span className="text-[11px] font-mono text-emerald-400 tabular-nums">
                  {blueprint.avgShotSec}s/cut · {blueprint.pacingBpm} BPM
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">{blueprint.summary}</p>
              <div className="text-[11px] text-slate-400 space-y-1">
                <div>Hook: <span className="text-slate-200">{blueprint.hookStyle}</span></div>
                <div>Style: <span className="text-slate-200">{blueprint.motionStyle} · {blueprint.vfxIntensity} VFX</span></div>
                <div>Audio: <span className="text-slate-200">{blueprint.audioMood}</span></div>
              </div>
              {blueprint.scenes?.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-white/[0.06]">
                  {blueprint.scenes.map((sc, i) => (
                    <div key={i} className="text-[11px] flex items-center justify-between text-slate-300">
                      <span className="truncate">{i + 1}. {sc.role} — {sc.motionHint}</span>
                      <span className="font-mono text-slate-400 tabular-nums shrink-0 ml-2">{sc.durationSec}s</span>
                    </div>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={onGenerateFromBlueprint}
                disabled={isGenerating}
                className="w-full py-2 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                Generate Video from Blueprint
              </button>
            </div>
          )}
        </div>
      )}

      {subTab === 'media' && (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-0">
          <div className="rounded-xl border border-violet-400/20 bg-violet-500/[0.06] p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <div><div className="text-xs font-semibold text-violet-200">Timeline Color Match</div><div className="text-[10px] text-slate-400">Scan visual assets and suggest one cohesive grade</div></div>
            <button type="button" onClick={scanPalette} disabled={scanningPalette} className="px-2.5 py-1.5 rounded-md text-[11px] bg-violet-500/15 border border-violet-400/25 text-violet-200 disabled:opacity-50">{scanningPalette ? 'Scanning…' : 'Scan visuals'}</button>
          </div>
          {paletteScan && <div className="space-y-2">
            <div className="flex gap-1.5">{paletteScan.colors.map((c) => <div key={c} title={c} className="h-7 flex-1 rounded border border-white/10" style={{background:c}} />)}</div>
            <div className="text-[11px] text-slate-300">{paletteScan.label} · {paletteScan.scanned} assets sampled</div>
            <div className="flex items-center justify-between gap-2"><span className="text-[10px] text-slate-400">Suggested LUT: {paletteScan.lut}</span><button type="button" onClick={() => onApplyColorLut(paletteScan.lut)} className="px-2 py-1 rounded bg-violet-500/20 border border-violet-400/30 text-[11px] text-violet-200">Apply to all visual clips</button></div>
          </div>}
        </div>

        <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-200">Studio Media Assets</h3>
            <input
              ref={uploadRef}
              type="file"
              multiple
              accept="video/*,image/*,audio/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) onUploadFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => uploadRef.current?.click()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload
            </button>
          </div>

          <p className="text-[11px] text-slate-400">
            Upload local MP4/WebM clips, images, or audio files, or insert studio B-roll directly into the timeline.
          </p>

          <div className="grid grid-cols-1 gap-2.5">
            {mediaAssets.map((asset) => (
              <div
                key={asset.id}
                className="rounded-lg bg-[#181C25] border border-white/[0.07] overflow-hidden"
              >
                <div className="flex items-center gap-2.5 p-2">
                  <div className="w-16 h-11 rounded bg-[#0B0D11] overflow-hidden shrink-0 flex items-center justify-center border border-white/[0.06]">
                    {asset.kind === 'image' ? (
                      <img
                        src={asset.src}
                        alt={asset.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : asset.kind === 'video' ? (
                      <Film className="w-5 h-5 text-blue-400" />
                    ) : (
                      <Music className="w-5 h-5 text-amber-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-slate-200 truncate">{asset.name}</div>
                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                      <span>{asset.kind}</span>
                      <span aria-hidden="true">·</span>
                      <span>{asset.sourceType}</span>
                    </div>
                  </div>
                </div>
                <div className="flex border-t border-white/[0.06] divide-x divide-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => onAddMediaToTimeline(asset)}
                    className="flex-1 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.04] transition-colors flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    Add Clip
                  </button>
                  {hasSelectedVisualClip && asset.kind !== 'audio' && (
                    <button
                      type="button"
                      onClick={() => onReplaceSelectedWithMedia(asset)}
                      className="flex-1 py-1.5 text-[11px] font-medium text-blue-400 hover:text-blue-300 hover:bg-blue-500/10 transition-colors flex items-center justify-center gap-1"
                    >
                      <ImageIcon className="w-3 h-3" />
                      Replace Selected
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
};
