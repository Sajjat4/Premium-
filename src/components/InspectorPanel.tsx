import React, { useMemo, useRef } from 'react';
import { Sliders, Sparkles, Upload, Volume2, RefreshCw } from 'lucide-react';
import { AUDIO_PRESET_OPTIONS, sfxEngine } from '../audio/sfxEngine';
import { OPUS_CATALOG, OPUS_STYLES, VFX_PRESETS } from '../data/presets';
import type { MotionDef } from '../opus-motion/core/types';
import type {
  AudioClip,
  AudioPreset,
  ClipTransitionType,
  ColorLut,
  MediaAsset,
  TimelineClip,
  VfxConfig,
  VideoProject,
} from '../types/studio';

interface InspectorPanelProps {
  project: VideoProject;
  selectedClip: TimelineClip | null;
  selectedAudio: AudioClip | null;
  loadedMotions: Record<string, MotionDef<any>>;
  mediaAssets: MediaAsset[];
  onUpdateProject: (patch: Partial<VideoProject>) => void;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>) => void;
  onUpdateAudio: (audioId: string, patch: Partial<AudioClip>) => void;
  onBrowseOpusForReplace: () => void;
  onUploadReplacementMedia: (file: File, target: 'visual' | 'audio') => void;
}

const SliderRow: React.FC<{
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  onChange: (val: number) => void;
}> = ({ label, value, min = 0, max = 100, step = 1, suffix = '', onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11px]">
      <span className="text-slate-400">{label}</span>
      <span className="font-mono text-slate-200 tabular-nums">
        {value}
        {suffix}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-blue-500 h-1.5"
    />
  </div>
);

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  project,
  selectedClip,
  selectedAudio,
  loadedMotions,
  mediaAssets,
  onUpdateProject,
  onUpdateClip,
  onUpdateAudio,
  onBrowseOpusForReplace,
  onUploadReplacementMedia,
}) => {
  const replaceVisualRef = useRef<HTMLInputElement | null>(null);
  const replaceAudioRef = useRef<HTMLInputElement | null>(null);

  const opusCatalogMeta = useMemo(() => {
    if (!selectedClip?.motionId) return null;
    return OPUS_CATALOG.find((m) => m.id === selectedClip.motionId) || null;
  }, [selectedClip?.motionId]);

  const motionDef = selectedClip?.motionId ? loadedMotions[selectedClip.motionId] : undefined;

  const editableMotionProps = useMemo(() => {
    if (!selectedClip || selectedClip.kind !== 'opus-motion') return [];
    const merged: Record<string, unknown> = {
      ...(motionDef?.defaultProps || {}),
      ...(selectedClip.motionProps || {}),
    };
    const keys = Array.from(
      new Set([
        ...(opusCatalogMeta?.textProps || []),
        ...(opusCatalogMeta?.colorProps || []),
        ...(opusCatalogMeta?.imageProps || []),
        ...Object.keys(merged),
      ]),
    );
    return keys
      .map((k) => ({ key: k, val: merged[k] }))
      .filter(({ val }) => typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean')
      .slice(0, 12);
  }, [selectedClip, motionDef, opusCatalogMeta]);

  const patchVfx = (patch: Partial<VfxConfig>) => {
    if (!selectedClip) return;
    onUpdateClip(selectedClip.id, {
      vfx: { ...selectedClip.vfx, ...patch },
    });
  };

  if (selectedAudio) {
    return (
      <aside className="studio-inspector w-[320px] shrink-0 border-l border-white/[0.08] bg-[#12151C] flex flex-col min-h-0">
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-amber-400" />
            <h2 className="text-xs font-semibold text-white">Audio &amp; SFX Inspector</h2>
          </div>
          <button
            type="button"
            onClick={() => sfxEngine.auditionClip(selectedAudio)}
            className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[11px] font-medium transition-colors"
          >
            Audition
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11px] text-slate-400">Track Label</label>
            <input
              type="text"
              value={selectedAudio.name}
              onChange={(e) => onUpdateAudio(selectedAudio.id, { name: e.target.value })}
              className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-blue-500/60"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] text-slate-400">Built-in SFX / Bed Preset</label>
            <select
              value={selectedAudio.preset}
              onChange={(e) => {
                const preset = e.target.value as AudioPreset;
                const opt = AUDIO_PRESET_OPTIONS.find((o) => o.id === preset);
                onUpdateAudio(selectedAudio.id, {
                  preset,
                  name: opt ? opt.label : selectedAudio.name,
                  kind: opt ? opt.kind : selectedAudio.kind,
                });
              }}
              className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none"
            >
              {AUDIO_PRESET_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.kind.toUpperCase()} — {opt.label}
                </option>
              ))}
              {selectedAudio.customSrc && <option value="custom">Custom Uploaded Audio</option>}
            </select>
          </div>

          <div>
            <input
              ref={replaceAudioRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadReplacementMedia(file, 'audio');
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => replaceAudioRef.current?.click()}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md bg-[#181C25] hover:bg-[#222836] border border-white/[0.08] text-xs text-slate-200 transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              Replace with Custom Audio File
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Start (s)</label>
              <input
                type="number"
                step={0.1}
                min={0}
                value={selectedAudio.startSec}
                onChange={(e) => onUpdateAudio(selectedAudio.id, { startSec: Math.max(0, Number(e.target.value)) })}
                className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2 py-1 text-xs font-mono text-slate-100 tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Duration (s)</label>
              <input
                type="number"
                step={0.1}
                min={0.2}
                value={selectedAudio.durationSec}
                onChange={(e) => onUpdateAudio(selectedAudio.id, { durationSec: Math.max(0.2, Number(e.target.value)) })}
                className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2 py-1 text-xs font-mono text-slate-100 tabular-nums"
              />
            </div>
          </div>

          <SliderRow
            label="Volume"
            value={Math.round(selectedAudio.volume * 100)}
            min={0}
            max={150}
            suffix="%"
            onChange={(v) => onUpdateAudio(selectedAudio.id, { volume: v / 100 })}
          />
          <SliderRow
            label="Fade In"
            value={Number(selectedAudio.fadeInSec.toFixed(2))}
            min={0}
            max={3}
            step={0.05}
            suffix="s"
            onChange={(v) => onUpdateAudio(selectedAudio.id, { fadeInSec: v })}
          />
          <SliderRow
            label="Fade Out"
            value={Number(selectedAudio.fadeOutSec.toFixed(2))}
            min={0}
            max={3}
            step={0.05}
            suffix="s"
            onChange={(v) => onUpdateAudio(selectedAudio.id, { fadeOutSec: v })}
          />

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => onUpdateAudio(selectedAudio.id, { muted: !selectedAudio.muted })}
              className={`flex-1 py-1.5 rounded text-xs font-medium border transition-colors ${
                selectedAudio.muted
                  ? 'bg-rose-500/20 border-rose-500/40 text-rose-200'
                  : 'bg-[#181C25] border-white/[0.08] text-slate-300'
              }`}
            >
              {selectedAudio.muted ? 'Muted' : 'Mute'}
            </button>
            <button
              type="button"
              onClick={() => onUpdateAudio(selectedAudio.id, { solo: !selectedAudio.solo })}
              className={`flex-1 py-1.5 rounded text-xs font-medium border transition-colors ${
                selectedAudio.solo
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-[#181C25] border-white/[0.08] text-slate-300'
              }`}
            >
              {selectedAudio.solo ? 'Solo Active' : 'Solo'}
            </button>
          </div>
        </div>
      </aside>
    );
  }

  if (!selectedClip) {
    return (
      <aside className="studio-inspector w-[320px] shrink-0 border-l border-white/[0.08] bg-[#12151C] flex flex-col min-h-0">
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center gap-2">
          <Sliders className="w-4 h-4 text-blue-400" />
          <h2 className="text-xs font-semibold text-white">Master Sequence Settings</h2>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <p className="text-xs text-slate-400 leading-relaxed">
            Select any scene, overlay, or audio clip in the timeline to edit motion parameters, replace assets, or tune Auto-VFX.
          </p>

          <div className="space-y-1.5">
            <label className="text-[11px] text-slate-400">Global Opus Visual Style (147 Looks)</label>
            <select
              value={project.globalStyleId || ''}
              onChange={(e) => onUpdateProject({ globalStyleId: e.target.value || null })}
              className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none"
            >
              <option value="">None (Natural)</option>
              {OPUS_STYLES.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.title}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] text-slate-400">Stage Background Color</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={project.background}
                onChange={(e) => onUpdateProject({ background: e.target.value })}
                className="w-9 h-8 rounded bg-transparent border border-white/[0.1] cursor-pointer"
              />
              <input
                type="text"
                value={project.background}
                onChange={(e) => onUpdateProject({ background: e.target.value })}
                className="flex-1 bg-[#0B0D11] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs font-mono text-slate-100"
              />
            </div>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside className="studio-inspector w-[320px] shrink-0 border-l border-white/[0.08] bg-[#12151C] flex flex-col min-h-0">
      <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-blue-400 shrink-0" />
          <h2 className="text-xs font-semibold text-white truncate">{selectedClip.name}</h2>
        </div>
        <span className="text-[11px] font-mono text-slate-400 shrink-0">{selectedClip.kind}</span>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Clip Basics & Replace Asset */}
        <div className="space-y-2.5">
          <div className="space-y-1">
            <label className="text-[11px] text-slate-400">Clip Title</label>
            <input
              type="text"
              value={selectedClip.name}
              onChange={(e) => onUpdateClip(selectedClip.id, { name: e.target.value })}
              className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-blue-500/60"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Start (s)</label>
              <input
                type="number"
                step={0.1}
                min={0}
                value={selectedClip.startSec}
                onChange={(e) => onUpdateClip(selectedClip.id, { startSec: Math.max(0, Number(e.target.value)) })}
                className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2 py-1 text-xs font-mono text-slate-100 tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Duration (s)</label>
              <input
                type="number"
                step={0.1}
                min={0.3}
                value={selectedClip.durationSec}
                onChange={(e) => onUpdateClip(selectedClip.id, { durationSec: Math.max(0.3, Number(e.target.value)) })}
                className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2 py-1 text-xs font-mono text-slate-100 tabular-nums"
              />
            </div>
          </div>

          {/* Replace Asset / Swap Motion */}
          <div className="pt-1 space-y-1.5">
            <div className="text-[11px] text-slate-400">Replace Clip / Swap Source</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onBrowseOpusForReplace}
                className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded bg-[#181C25] hover:bg-[#222836] border border-white/[0.08] text-[11px] font-medium text-slate-200 transition-colors"
              >
                <RefreshCw className="w-3 h-3 text-blue-400" />
                Swap Motion
              </button>
              <input
                ref={replaceVisualRef}
                type="file"
                accept="video/*,image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadReplacementMedia(file, 'visual');
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => replaceVisualRef.current?.click()}
                className="flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded bg-[#181C25] hover:bg-[#222836] border border-white/[0.08] text-[11px] font-medium text-slate-200 transition-colors"
              >
                <Upload className="w-3 h-3 text-emerald-400" />
                Upload File
              </button>
            </div>

            {(selectedClip.kind === 'image' || selectedClip.kind === 'video') && (
              <select
                value={selectedClip.mediaSrc || ''}
                onChange={(e) => {
                  const asset = mediaAssets.find((m) => m.src === e.target.value);
                  if (asset) {
                    onUpdateClip(selectedClip.id, {
                      kind: asset.kind === 'video' ? 'video' : 'image',
                      mediaSrc: asset.src,
                    });
                  }
                }}
                className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-slate-100"
              >
                {mediaAssets
                  .filter((a) => a.kind !== 'audio')
                  .map((a) => (
                    <option key={a.id} value={a.src}>
                      {a.name} ({a.kind})
                    </option>
                  ))}
              </select>
            )}
          </div>
        </div>

        {/* Opus Motion Parameters */}
        {selectedClip.kind === 'opus-motion' && (
          <div className="pt-3 border-t border-white/[0.07] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">Opus Motion Props</span>
              <span className="text-[11px] font-mono text-blue-400 truncate max-w-[140px]">
                {selectedClip.motionId}
              </span>
            </div>

            {editableMotionProps.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                No editable primitive props exposed on this preset.
              </p>
            ) : (
              editableMotionProps.map(({ key, val }) => {
                const isColor =
                  opusCatalogMeta?.colorProps.includes(key) ||
                  (typeof val === 'string' && /^#[0-9a-f]{3,8}$/i.test(val));
                if (typeof val === 'boolean') {
                  return (
                    <label key={key} className="flex items-center justify-between text-xs text-slate-300">
                      <span>{key}</span>
                      <input
                        type="checkbox"
                        checked={val}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, {
                            motionProps: { ...(selectedClip.motionProps || {}), [key]: e.target.checked },
                          })
                        }
                        className="accent-blue-500"
                      />
                    </label>
                  );
                }
                if (typeof val === 'number') {
                  return (
                    <div key={key} className="space-y-1">
                      <label className="text-[11px] text-slate-400">{key}</label>
                      <input
                        type="number"
                        value={val}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, {
                            motionProps: { ...(selectedClip.motionProps || {}), [key]: Number(e.target.value) },
                          })
                        }
                        className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2 py-1 text-xs font-mono text-slate-100"
                      />
                    </div>
                  );
                }
                return (
                  <div key={key} className="space-y-1">
                    <label className="text-[11px] text-slate-400">{key}</label>
                    <div className="flex items-center gap-2">
                      {isColor && (
                        <input
                          type="color"
                          value={String(val).startsWith('#') ? String(val).slice(0, 7) : '#3B82F6'}
                          onChange={(e) =>
                            onUpdateClip(selectedClip.id, {
                              motionProps: { ...(selectedClip.motionProps || {}), [key]: e.target.value },
                            })
                          }
                          className="w-8 h-7 rounded border border-white/[0.1] bg-transparent cursor-pointer shrink-0"
                        />
                      )}
                      <input
                        type="text"
                        value={String(val)}
                        onChange={(e) =>
                          onUpdateClip(selectedClip.id, {
                            motionProps: { ...(selectedClip.motionProps || {}), [key]: e.target.value },
                          })
                        }
                        className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2 py-1 text-xs text-slate-100"
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Text Overlay Controls */}
        {selectedClip.kind === 'text-overlay' && (
          <div className="pt-3 border-t border-white/[0.07] space-y-2.5">
            <span className="text-xs font-semibold text-slate-200">Overlay Typography</span>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Headline</label>
              <input
                type="text"
                value={selectedClip.overlayText || ''}
                onChange={(e) => onUpdateClip(selectedClip.id, { overlayText: e.target.value })}
                className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Subtext</label>
              <input
                type="text"
                value={selectedClip.overlaySubtext || ''}
                onChange={(e) => onUpdateClip(selectedClip.id, { overlaySubtext: e.target.value })}
                className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2.5 py-1.5 text-xs text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400">Text</label>
                <input
                  type="color"
                  value={selectedClip.textColor || '#F8FAFC'}
                  onChange={(e) => onUpdateClip(selectedClip.id, { textColor: e.target.value })}
                  className="w-full h-7 rounded bg-transparent border border-white/[0.1] cursor-pointer"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400">Accent</label>
                <input
                  type="color"
                  value={selectedClip.accentColor || '#3B82F6'}
                  onChange={(e) => onUpdateClip(selectedClip.id, { accentColor: e.target.value })}
                  className="w-full h-7 rounded bg-transparent border border-white/[0.1] cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}

        {/* Transition & Opus Look */}
        <div className="pt-3 border-t border-white/[0.07] space-y-2.5">
          <span className="text-xs font-semibold text-slate-200">Transition &amp; Style Look</span>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Transition In</label>
              <select
                value={selectedClip.transition}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, { transition: e.target.value as ClipTransitionType })
                }
                className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2 py-1.5 text-xs text-slate-100"
              >
                <option value="fade">Fade</option>
                <option value="slide">Slide</option>
                <option value="wipe">Wipe</option>
                <option value="iris">Iris</option>
                <option value="flip">Flip</option>
                <option value="cut">Hard Cut</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-slate-400">Duration (s)</label>
              <input
                type="number"
                step={0.05}
                min={0.1}
                max={2}
                value={selectedClip.transitionSec}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, { transitionSec: Math.max(0.1, Number(e.target.value)) })
                }
                className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2 py-1.5 text-xs font-mono text-slate-100 tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] text-slate-400">Opus Clip StyleFrame</label>
            <select
              value={selectedClip.opusStyleId || ''}
              onChange={(e) => onUpdateClip(selectedClip.id, { opusStyleId: e.target.value || null })}
              className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2 py-1.5 text-xs text-slate-100"
            >
              <option value="">Inherit Project</option>
              {OPUS_STYLES.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Auto-VFX Rack */}
        <div className="pt-3 border-t border-white/[0.07] space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">Auto-VFX Stack</span>
            <select
              defaultValue=""
              onChange={(e) => {
                const preset = VFX_PRESETS.find((p) => p.id === e.target.value);
                if (preset) patchVfx(preset.vfx);
                e.target.value = '';
              }}
              className="bg-[#0B0D11] border border-white/[0.08] rounded px-2 py-1 text-[11px] text-blue-300"
            >
              <option value="" disabled>
                Apply Preset...
              </option>
              {VFX_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] text-slate-400">Color LUT Grade</label>
            <select
              value={selectedClip.vfx.colorLut}
              onChange={(e) => patchVfx({ colorLut: e.target.value as ColorLut })}
              className="w-full bg-[#0B0D11] border border-white/[0.08] rounded px-2 py-1.5 text-xs text-slate-100"
            >
              <option value="none">None (Neutral)</option>
              <option value="cinema-teal-orange">Cinema Teal &amp; Orange</option>
              <option value="noir-mono">Noir Monochrome</option>
              <option value="vintage-warm">Vintage Warm Film</option>
              <option value="neon-contrast">High-Contrast Neon</option>
              <option value="emerald-matrix">Emerald Matrix</option>
              <option value="bleach-bypass">Bleach Bypass</option>
            </select>
          </div>

          <SliderRow label="Camera Shake" value={selectedClip.vfx.shake} onChange={(v) => patchVfx({ shake: v })} />
          <SliderRow label="Zoom Pulse" value={selectedClip.vfx.zoomPulse} onChange={(v) => patchVfx({ zoomPulse: v })} />
          <SliderRow label="Ken Burns Pan/Zoom" value={selectedClip.vfx.kenBurns} onChange={(v) => patchVfx({ kenBurns: v })} />
          <SliderRow label="Glow / Bloom" value={selectedClip.vfx.glow} onChange={(v) => patchVfx({ glow: v })} />
          <SliderRow label="Glitch / RGB Split" value={selectedClip.vfx.glitch} onChange={(v) => patchVfx({ glitch: v })} />
          <SliderRow label="Motion Blur" value={selectedClip.vfx.blur} onChange={(v) => patchVfx({ blur: v })} />
          <SliderRow label="Vignette" value={selectedClip.vfx.vignette} onChange={(v) => patchVfx({ vignette: v })} />
          <SliderRow label="Film Grain" value={selectedClip.vfx.filmGrain} onChange={(v) => patchVfx({ filmGrain: v })} />
          <SliderRow label="Floating Particles" value={selectedClip.vfx.particles} onChange={(v) => patchVfx({ particles: v })} />
          <SliderRow
            label="Playback Speed"
            value={selectedClip.vfx.speed}
            min={0.25}
            max={2.5}
            step={0.05}
            suffix="x"
            onChange={(v) => patchVfx({ speed: v })}
          />
        </div>
      </div>
    </aside>
  );
};
