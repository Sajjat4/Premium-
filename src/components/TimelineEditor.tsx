import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Layers,
  Music,
  Pause,
  Play,
  Plus,
  Scissors,
  SkipBack,
  Trash2,
  Type,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
  SlidersHorizontal,
} from 'lucide-react';
import type { AspectRatio, AudioClip, TimelineClip, VideoProject } from '../types/studio';

interface TimelineEditorProps {
  project: VideoProject;
  currentFrame: number;
  totalFrames: number;
  isPlaying: boolean;
  selectedClipId: string | null;
  selectedAudioId: string | null;
  onTogglePlay: () => void;
  onSeekFrame: (frame: number) => void;
  onChangeAspectRatio: (ratio: AspectRatio) => void;
  onSelectClip: (clipId: string | null) => void;
  onSelectAudio: (audioId: string | null) => void;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>) => void;
  onUpdateAudio: (audioId: string, patch: Partial<AudioClip>) => void;
  onSplitAtPlayhead: () => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onReorderClip: (draggedId: string, targetId: string) => void;
  onAddMotionScene: () => void;
  onAddTextOverlay: () => void;
  onAddSfxClip: () => void;
  onAddBgmClip: () => void;
}

function formatTimecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe % 1) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export const TimelineEditor: React.FC<TimelineEditorProps> = ({
  project,
  currentFrame,
  totalFrames,
  isPlaying,
  selectedClipId,
  selectedAudioId,
  onTogglePlay,
  onSeekFrame,
  onChangeAspectRatio,
  onSelectClip,
  onSelectAudio,
  onUpdateClip,
  onUpdateAudio,
  onSplitAtPlayhead,
  onDuplicateSelected,
  onDeleteSelected,
  onReorderClip,
  onAddMotionScene,
  onAddTextOverlay,
  onAddSfxClip,
  onAddBgmClip,
}) => {
  const [pxPerSec, setPxPerSec] = useState(72);
  const [draggedClipId, setDraggedClipId] = useState<string | null>(null);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [masterGain, setMasterGain] = useState(1);
  const masterBaselines = useRef<Record<string, number>>({});
  const tracksScrollRef = useRef<HTMLDivElement | null>(null);

  const fps = project.fps || 30;
  const playheadSec = currentFrame / fps;
  const totalSec = Math.max(5, totalFrames / fps);
  const timelineWidth = Math.max(800, Math.ceil((totalSec + 2) * pxPerSec));

  const track0 = useMemo(
    () => project.clips.filter((c) => c.track === 0).sort((a, b) => a.startSec - b.startSec),
    [project.clips],
  );
  const track1 = useMemo(
    () => project.clips.filter((c) => c.track === 1).sort((a, b) => a.startSec - b.startSec),
    [project.clips],
  );

  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const updateFromClientX = (clientX: number) => {
      const x = Math.max(0, clientX - rect.left);
      const sec = Math.min(totalSec, x / pxPerSec);
      onSeekFrame(Math.round(sec * fps));
      const focusedClip = [...project.clips]
        .filter((clip) => sec >= clip.startSec && sec < clip.startSec + clip.durationSec)
        .sort((a, b) => a.track - b.track)[0] || null;
      onSelectAudio(null);
      onSelectClip(focusedClip?.id || null);
    };
    updateFromClientX(e.clientX);

    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startTrimDrag = (
    e: React.PointerEvent,
    edge: 'left' | 'right' | 'move',
    item: { id: string; startSec: number; durationSec: number },
    isAudio: boolean,
  ) => {
    e.stopPropagation();
    const originX = e.clientX;
    const origStart = item.startSec;
    const origDur = item.durationSec;

    const onMove = (ev: PointerEvent) => {
      const deltaSec = (ev.clientX - originX) / pxPerSec;
      if (edge === 'move') {
        const nextStart = Math.max(0, Math.round((origStart + deltaSec) * 20) / 20);
        if (isAudio) onUpdateAudio(item.id, { startSec: nextStart });
        else onUpdateClip(item.id, { startSec: nextStart });
      } else if (edge === 'right') {
        const nextDur = Math.max(0.3, Math.round((origDur + deltaSec) * 20) / 20);
        if (isAudio) onUpdateAudio(item.id, { durationSec: nextDur });
        else onUpdateClip(item.id, { durationSec: nextDur });
      } else if (edge === 'left') {
        const clampedDelta = Math.min(origDur - 0.3, Math.max(-origStart, deltaSec));
        const nextStart = Math.max(0, Math.round((origStart + clampedDelta) * 20) / 20);
        const nextDur = Math.max(0.3, Math.round((origDur - clampedDelta) * 20) / 20);
        if (isAudio) onUpdateAudio(item.id, { startSec: nextStart, durationSec: nextDur });
        else onUpdateClip(item.id, { startSec: nextStart, durationSec: nextDur });
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const rulerTicks = useMemo(() => {
    const count = Math.ceil(totalSec + 2);
    return Array.from({ length: count + 1 }, (_, i) => i);
  }, [totalSec]);

  return (
    <section className="studio-timeline h-[268px] shrink-0 border-t border-white/[0.08] bg-[#12151C] flex flex-col select-none">
      {/* Transport & Timeline Controls Bar */}
      <div className="h-11 shrink-0 px-4 border-b border-white/[0.07] flex items-center justify-between gap-4">
        <button type="button" onClick={() => setMixerOpen((v) => !v)} className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs border ${mixerOpen ? 'bg-amber-500/15 text-amber-200 border-amber-400/30' : 'bg-[#181C25] text-slate-300 border-white/[0.08] hover:text-white'}`}><SlidersHorizontal className="w-3.5 h-3.5"/> Master Mixer</button>
        {/* Left: Add & Edit Tools */}
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={onAddMotionScene}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#181C25] hover:bg-[#222836] border border-white/[0.07] text-xs text-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-blue-400" />
            Motion
          </button>
          <button
            type="button"
            onClick={onAddTextOverlay}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#181C25] hover:bg-[#222836] border border-white/[0.07] text-xs text-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            <Type className="w-3.5 h-3.5 text-sky-400" />
            Text
          </button>
          <button
            type="button"
            onClick={onAddSfxClip}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#181C25] hover:bg-[#222836] border border-white/[0.07] text-xs text-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            <Music className="w-3.5 h-3.5 text-amber-400" />
            SFX
          </button>
          <button
            type="button"
            onClick={onAddBgmClip}
            className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#181C25] hover:bg-[#222836] border border-white/[0.07] text-xs text-slate-200 transition-colors whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5 text-emerald-400" />
            BGM
          </button>

          <div className="w-px h-4 bg-white/10 mx-1 shrink-0" />

          <button
            type="button"
            onClick={onSplitAtPlayhead}
            disabled={!selectedClipId}
            title="Split selected clip at playhead"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/[0.06] disabled:opacity-35 transition-colors shrink-0"
          >
            <Scissors className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDuplicateSelected}
            disabled={!selectedClipId && !selectedAudioId}
            title="Duplicate selected clip"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/[0.06] disabled:opacity-35 transition-colors shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onDeleteSelected}
            disabled={!selectedClipId && !selectedAudioId}
            title="Delete selected clip"
            className="p-1.5 rounded text-slate-300 hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-35 transition-colors shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Center: Playback Transport */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSeekFrame(0)}
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors"
            title="Jump to start"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onSeekFrame(Math.max(0, currentFrame - 1))}
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors"
            title="Previous frame"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            className="flex items-center gap-1.5 px-3.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={() => onSeekFrame(Math.min(totalFrames - 1, currentFrame + 1))}
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors"
            title="Next frame"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <div className="ml-2 px-2.5 py-1 rounded bg-[#0B0D11] border border-white/[0.06] text-xs font-mono text-slate-200 tabular-nums whitespace-nowrap">
            {formatTimecode(playheadSec)} <span className="text-slate-500">/ {formatTimecode(totalSec)}</span>
          </div>
        </div>

        {/* Right: Aspect Ratio & Zoom */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-0.5 bg-[#0B0D11] p-0.5 rounded-md border border-white/[0.06]">
            {(['16:9', '9:16', '1:1'] as AspectRatio[]).map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => onChangeAspectRatio(ratio)}
                className={`px-2 py-1 rounded text-[11px] font-mono transition-colors whitespace-nowrap ${
                  project.aspectRatio === ratio
                    ? 'bg-[#1D222D] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {ratio}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPxPerSec((z) => Math.max(36, z - 12))}
              className="p-1 text-slate-400 hover:text-white"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={36}
              max={150}
              value={pxPerSec}
              onChange={(e) => setPxPerSec(Number(e.target.value))}
              className="w-20 accent-blue-500"
            />
            <button
              type="button"
              onClick={() => setPxPerSec((z) => Math.min(150, z + 12))}
              className="p-1 text-slate-400 hover:text-white"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {mixerOpen && (
        <div className="border-b border-white/[0.08] bg-[#0D1016] px-3 py-3 max-h-48 overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-semibold text-amber-200 flex items-center gap-2"><SlidersHorizontal className="w-3.5 h-3.5"/> Master Mixer <span className="text-[10px] text-slate-500 font-normal">track gain controls</span></div>
            <label className="flex items-center gap-2 text-[10px] text-slate-400">MASTER <input aria-label="Master volume" type="range" min="0" max="1.5" step="0.01" value={masterGain} onChange={(e) => {
              const next = Number(e.target.value);
              setMasterGain(next);
              project.audioClips.forEach((clip) => {
                if (masterBaselines.current[clip.id] === undefined) masterBaselines.current[clip.id] = clip.volume;
                onUpdateAudio(clip.id, { volume: Math.min(1.5, Math.max(0, masterBaselines.current[clip.id] * next)) });
              });
            }} className="w-24 accent-amber-400"/><span className="w-8 tabular-nums">{Math.round(masterGain*100)}%</span></label>
          </div>
          {project.audioClips.length === 0 ? <p className="text-[11px] text-slate-500 py-2">Add an SFX or BGM clip to mix audio tracks.</p> : <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {project.audioClips.map((clip) => {
              const active = isPlaying && playheadSec >= clip.startSec && playheadSec < clip.startSec + clip.durationSec && !clip.muted;
              const meter = active ? Math.min(92, Math.max(8, Math.round(clip.volume * 58 + ((currentFrame % 13) * 2)))) : clip.muted ? 0 : Math.round(clip.volume * 18);
              return <div key={clip.id} className="rounded-lg border border-white/[0.07] bg-[#171B23] px-2.5 py-2 flex items-center gap-2">
                <div className="min-w-0 flex-1"><div className="text-[11px] text-slate-200 truncate">{clip.name}</div><div className="text-[9px] text-slate-500">{clip.kind.toUpperCase()} · {clip.preset}</div>
                  <input aria-label={`${clip.name} gain`} type="range" min="0" max="1.5" step="0.01" value={clip.volume} onChange={(e) => { masterBaselines.current[clip.id] = Number(e.target.value) / Math.max(0.01, masterGain); onUpdateAudio(clip.id, { volume: Number(e.target.value) }); }} className="w-full accent-amber-400 mt-1"/>
                </div>
                <div className="w-2 h-10 rounded bg-black/40 overflow-hidden flex items-end"><div className={`w-full rounded ${meter > 75 ? 'bg-red-400' : meter > 50 ? 'bg-yellow-400' : 'bg-emerald-400'}`} style={{height:`${meter}%`}}/></div>
                <button type="button" title={clip.muted ? 'Unmute' : 'Mute'} onClick={() => onUpdateAudio(clip.id,{muted:!clip.muted})} className={`p-1.5 rounded ${clip.muted ? 'bg-red-500/15 text-red-300' : 'bg-white/[0.06] text-slate-300'}`}>{clip.muted ? <VolumeX className="w-3.5 h-3.5"/> : <Volume2 className="w-3.5 h-3.5"/>}</button>
                <button type="button" title={clip.solo ? 'Disable solo' : 'Solo track'} onClick={() => onUpdateAudio(clip.id,{solo:!clip.solo})} className={`px-1.5 py-1 rounded text-[10px] font-bold ${clip.solo ? 'bg-amber-400 text-black' : 'bg-white/[0.06] text-slate-400'}`}>S</button>
              </div>;
            })}
          </div>}
          <div className="text-[9px] text-slate-500 mt-2">Peak display is a playhead/activity estimate; gain, mute and solo control the clip settings.</div>
        </div>
      )}
      {/* Multi-Track Timeline Grid */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Track Labels Column */}
        <div className="w-32 shrink-0 border-r border-white/[0.07] bg-[#0F1218] flex flex-col">
          <div className="h-7 border-b border-white/[0.07] px-3 flex items-center text-[11px] font-mono text-slate-500 tabular-nums">
            {fps} FPS
          </div>
          <div className="flex-1 flex flex-col divide-y divide-white/[0.06]">
            <div className="flex-1 px-3 flex items-center text-xs font-medium text-slate-300">
              Overlays
            </div>
            <div className="flex-1 px-3 flex items-center text-xs font-medium text-slate-200">
              Scenes
            </div>
            <div className="flex-1 px-3 flex items-center text-xs font-medium text-amber-300/90">
              Audio / SFX
            </div>
          </div>
        </div>

        {/* Scrollable Tracks & Ruler */}
        <div ref={tracksScrollRef} className="flex-1 overflow-x-auto overflow-y-hidden relative bg-[#0B0D11]">
          <div style={{ width: `${timelineWidth}px` }} className="h-full flex flex-col relative">
            {/* Time Ruler */}
            <div
              onPointerDown={handleRulerPointerDown}
              className="h-7 border-b border-white/[0.07] bg-[#12151C] relative cursor-ew-resize shrink-0"
            >
              {rulerTicks.map((sec) => (
                <div
                  key={sec}
                  style={{ left: `${sec * pxPerSec}px` }}
                  className="absolute top-0 bottom-0 border-l border-white/[0.08] pl-1 text-[10px] font-mono text-slate-500 flex items-center tabular-nums pointer-events-none"
                >
                  {sec}s
                </div>
              ))}
            </div>

            {/* Track Lanes */}
            <div className="flex-1 flex flex-col divide-y divide-white/[0.06] relative">
              {/* Track 1: Overlays */}
              <div className="flex-1 relative">
                {track1.map((clip) => {
                  const isSel = selectedClipId === clip.id;
                  const left = clip.startSec * pxPerSec;
                  const width = Math.max(32, clip.durationSec * pxPerSec);
                  return (
                    <div
                      key={clip.id}
                      onClick={() => {
                        onSelectAudio(null);
                        onSelectClip(clip.id);
                        onSeekFrame(Math.round(clip.startSec * fps));
                      }}
                      onPointerDown={(e) => startTrimDrag(e, 'move', clip, false)}
                      style={{ left: `${left}px`, width: `${width}px` }}
                      className={`absolute top-1.5 bottom-1.5 rounded-md px-2.5 flex items-center justify-between cursor-grab active:cursor-grabbing transition-colors ${
                        isSel
                          ? 'bg-sky-600/35 border border-sky-400 text-white z-10'
                          : 'bg-[#1D2433] border border-white/[0.1] text-slate-200 hover:border-sky-400/50'
                      }`}
                    >
                      <div
                        onPointerDown={(e) => startTrimDrag(e, 'left', clip, false)}
                        className="absolute left-0 top-0 bottom-0 w-2 cursor-w-resize hover:bg-white/25 rounded-l-md"
                      />
                      <span className="text-[11px] font-medium truncate pr-1">{clip.name}</span>
                      <span className="text-[10px] font-mono text-slate-300/80 tabular-nums shrink-0">
                        {clip.durationSec.toFixed(1)}s
                      </span>
                      <div
                        onPointerDown={(e) => startTrimDrag(e, 'right', clip, false)}
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-e-resize hover:bg-white/25 rounded-r-md"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Track 0: Main Scenes (Supports drag-reorder) */}
              <div className="flex-1 relative">
                {track0.map((clip) => {
                  const isSel = selectedClipId === clip.id;
                  const left = clip.startSec * pxPerSec;
                  const width = Math.max(40, clip.durationSec * pxPerSec);
                  return (
                    <div
                      key={clip.id}
                      draggable
                      onDragStart={() => setDraggedClipId(clip.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (draggedClipId && draggedClipId !== clip.id) {
                          onReorderClip(draggedClipId, clip.id);
                        }
                        setDraggedClipId(null);
                      }}
                      onClick={() => {
                        onSelectAudio(null);
                        onSelectClip(clip.id);
                        onSeekFrame(Math.round(clip.startSec * fps));
                      }}
                      style={{ left: `${left}px`, width: `${width}px` }}
                      className={`absolute top-1.5 bottom-1.5 rounded-md px-2.5 flex items-center justify-between cursor-pointer transition-colors ${
                        isSel
                          ? 'bg-blue-600/40 border border-blue-400 text-white z-10'
                          : 'bg-[#19202E] border border-white/[0.1] text-slate-100 hover:border-blue-400/50'
                      }`}
                    >
                      <div
                        onPointerDown={(e) => startTrimDrag(e, 'left', clip, false)}
                        className="absolute left-0 top-0 bottom-0 w-2 cursor-w-resize hover:bg-white/25 rounded-l-md"
                      />
                      <div className="min-w-0 pr-1">
                        <div className="text-[11px] font-semibold truncate">{clip.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {clip.kind === 'opus-motion' ? clip.motionId : clip.kind}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-slate-300 tabular-nums shrink-0">
                        {clip.durationSec.toFixed(1)}s
                      </span>
                      <div
                        onPointerDown={(e) => startTrimDrag(e, 'right', clip, false)}
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-e-resize hover:bg-white/25 rounded-r-md"
                      />
                    </div>
                  );
                })}
              </div>

              {/* Track 2: Audio & SFX */}
              <div className="flex-1 relative">
                {project.audioClips.map((aud) => {
                  const isSel = selectedAudioId === aud.id;
                  const left = aud.startSec * pxPerSec;
                  const width = Math.max(44, aud.durationSec * pxPerSec);
                  return (
                    <div
                      key={aud.id}
                      onClick={() => {
                        onSelectClip(null);
                        onSelectAudio(aud.id);
                      }}
                      onPointerDown={(e) => startTrimDrag(e, 'move', aud, true)}
                      style={{ left: `${left}px`, width: `${width}px` }}
                      className={`absolute top-1.5 bottom-1.5 rounded-md px-2 flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing ${
                        isSel
                          ? 'bg-amber-500/30 border border-amber-400 text-white z-10'
                          : aud.muted
                            ? 'bg-[#181A20] border border-white/[0.06] text-slate-500'
                            : 'bg-[#251E15] border border-amber-500/30 text-amber-100 hover:border-amber-400/60'
                      }`}
                    >
                      <div
                        onPointerDown={(e) => startTrimDrag(e, 'left', aud, true)}
                        className="absolute left-0 top-0 bottom-0 w-2 cursor-w-resize hover:bg-white/25 rounded-l-md"
                      />
                      <span className="text-[11px] font-medium truncate">{aud.name}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateAudio(aud.id, { muted: !aud.muted });
                          }}
                          className="p-0.5 rounded hover:bg-white/10"
                          title={aud.muted ? 'Unmute' : 'Mute'}
                        >
                          {aud.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateAudio(aud.id, { solo: !aud.solo });
                          }}
                          className={`px-1 rounded text-[9px] font-mono font-bold ${
                            aud.solo ? 'bg-amber-400 text-black' : 'bg-white/10 text-slate-300'
                          }`}
                          title="Solo track"
                        >
                          S
                        </button>
                      </div>
                      <div
                        onPointerDown={(e) => startTrimDrag(e, 'right', aud, true)}
                        className="absolute right-0 top-0 bottom-0 w-2 cursor-e-resize hover:bg-white/25 rounded-r-md"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Playhead Needle */}
            <div
              style={{ left: `${playheadSec * pxPerSec}px` }}
              className="absolute top-0 bottom-0 w-px bg-blue-400 pointer-events-none z-20"
            >
              <div className="w-2.5 h-2.5 -ml-[5px] bg-blue-400 rotate-45 rounded-[1px]" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
