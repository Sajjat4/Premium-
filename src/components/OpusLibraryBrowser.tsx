import React, { useMemo, useState } from 'react';
import { Player } from '@remotion/player';
import { Plus, RefreshCw, Search } from 'lucide-react';
import { OPUS_CATALOG } from '../data/presets';
import { useOpusMotions } from './StudioComposition';
import type { OpusCatalogItem } from '../types/studio';

interface OpusLibraryBrowserProps {
  hasSelectedClip: boolean;
  onAddMotionToTimeline: (item: OpusCatalogItem, track: 0 | 1) => void;
  onReplaceSelectedWithMotion: (item: OpusCatalogItem) => void;
}

export const OpusLibraryBrowser: React.FC<OpusLibraryBrowserProps> = ({
  hasSelectedClip,
  onAddMotionToTimeline,
  onReplaceSelectedWithMotion,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [overlayOnly, setOverlayOnly] = useState(false);
  const [previewItem, setPreviewItem] = useState<OpusCatalogItem>(
    OPUS_CATALOG.find((m) => m.id === 'blur-in-title') || OPUS_CATALOG[0],
  );
  const [pageSize, setPageSize] = useState(36);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    OPUS_CATALOG.forEach((m) => counts.set(m.category, (counts.get(m.category) || 0) + 1));
    return ['all', ...Array.from(counts.keys()).sort()];
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return OPUS_CATALOG.filter((m) => {
      if (category !== 'all' && m.category !== category) return false;
      if (overlayOnly && !m.overlay) return false;
      if (!q) return true;
      return (
        m.id.toLowerCase().includes(q) ||
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [search, category, overlayOnly]);

  const loaded = useOpusMotions([previewItem.id]);
  const previewDef = loaded[previewItem.id];

  return (
    <div className="flex-1 flex min-h-0 bg-[#0B0D11]">
      {/* Left Catalog Grid */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <div className="p-5 border-b border-white/[0.08] bg-[#12151C] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-lg font-bold text-white">Opus Motion Library</h1>
              <p className="text-xs text-slate-400">
                {OPUS_CATALOG.length} parameterized motion graphics scenes &amp; overlays from{' '}
                <span className="font-mono text-slate-300">opus-motion-library</span>
              </p>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overlayOnly}
                  onChange={(e) => setOverlayOnly(e.target.checked)}
                  className="accent-blue-500"
                />
                Overlay-capable only
              </label>
              <div className="relative w-64">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPageSize(36);
                  }}
                  placeholder="Search titles, HUD, 3D, charts..."
                  className="w-full bg-[#0B0D11] border border-white/[0.08] rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500/60"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategory(cat);
                  setPageSize(36);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                  category === cat
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#181C25] text-slate-400 hover:text-slate-200 border border-white/[0.06]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filtered.slice(0, pageSize).map((item) => {
              const isSelected = previewItem.id === item.id;
              return (
                <div
                  key={item.id}
                  onClick={() => setPreviewItem(item)}
                  className={`rounded-lg p-3.5 cursor-pointer transition-colors border flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'bg-[#181E2B] border-blue-500/60'
                      : 'bg-[#12151C] border-white/[0.07] hover:border-white/[0.16]'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-white truncate">{item.title}</h3>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                        {(item.durationInFrames / 30).toFixed(1)}s
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                      <span>{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono truncate">{item.id}</span>
                      {item.overlay && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-sky-400">overlay</span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-slate-300/90 line-clamp-2 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-white/[0.06]">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddMotionToTimeline(item, 0);
                      }}
                      className="flex-1 py-1.5 px-2.5 rounded bg-[#1D222D] hover:bg-blue-600 text-xs font-medium text-slate-200 hover:text-white transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Scene
                    </button>
                    {item.overlay && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAddMotionToTimeline(item, 1);
                        }}
                        className="py-1.5 px-2.5 rounded bg-[#181C25] hover:bg-sky-600 text-xs font-medium text-sky-300 hover:text-white transition-colors whitespace-nowrap"
                      >
                        + Overlay
                      </button>
                    )}
                    {hasSelectedClip && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onReplaceSelectedWithMotion(item);
                        }}
                        className="py-1.5 px-2.5 rounded bg-blue-600/20 hover:bg-blue-600 text-xs font-medium text-blue-300 hover:text-white transition-colors whitespace-nowrap"
                      >
                        Replace
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {filtered.length > pageSize && (
            <div className="pt-5 flex justify-center">
              <button
                type="button"
                onClick={() => setPageSize((s) => s + 36)}
                className="px-5 py-2 rounded-lg bg-[#181C25] hover:bg-[#222836] border border-white/[0.08] text-xs font-medium text-slate-200"
              >
                Load more ({filtered.length - pageSize} remaining)
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Right Live Motion Preview */}
      <aside className="w-[380px] shrink-0 border-l border-white/[0.08] bg-[#12151C] p-5 flex flex-col gap-4 overflow-y-auto">
        <div>
          <div className="text-xs font-mono text-blue-400">{previewItem.id}</div>
          <h2 className="font-display text-base font-bold text-white mt-0.5">{previewItem.title}</h2>
          <p className="text-xs text-slate-400 mt-1 leading-relaxed">{previewItem.useFor}</p>
        </div>

        <div className="aspect-video w-full rounded-lg overflow-hidden bg-[#0B0D11] border border-white/[0.1] flex items-center justify-center">
          {previewDef ? (
            <Player
              component={previewDef.component}
              inputProps={previewDef.defaultProps}
              compositionWidth={1280}
              compositionHeight={720}
              fps={30}
              durationInFrames={Math.max(30, previewDef.durationInFrames)}
              loop
              autoPlay
              controls
              acknowledgeRemotionLicense
              style={{ width: '100%', height: '100%' }}
            />
          ) : (
            <span className="text-xs text-slate-500">Loading Remotion motion module...</span>
          )}
        </div>

        <div className="space-y-2 text-xs">
          <div className="text-slate-400">
            Default Length:{' '}
            <span className="font-mono text-slate-200 tabular-nums">
              {previewItem.durationInFrames} frames ({(previewItem.durationInFrames / 30).toFixed(1)}s)
            </span>
          </div>
          {previewItem.textProps.length > 0 && (
            <div className="text-slate-400">
              Text Props: <span className="font-mono text-slate-200">{previewItem.textProps.join(', ')}</span>
            </div>
          )}
          {previewItem.colorProps.length > 0 && (
            <div className="text-slate-400">
              Color Props: <span className="font-mono text-slate-200">{previewItem.colorProps.join(', ')}</span>
            </div>
          )}
          {previewItem.imageProps.length > 0 && (
            <div className="text-slate-400">
              Image Props: <span className="font-mono text-slate-200">{previewItem.imageProps.join(', ')}</span>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 pt-2">
          <button
            type="button"
            onClick={() => onAddMotionToTimeline(previewItem, 0)}
            className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Add Scene to Timeline
          </button>
          {hasSelectedClip && (
            <button
              type="button"
              onClick={() => onReplaceSelectedWithMotion(previewItem)}
              className="w-full py-2 px-3 rounded-lg bg-[#181C25] hover:bg-[#222836] border border-white/[0.08] text-slate-100 text-xs font-medium transition-colors flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5 text-blue-400" />
              Replace Selected Clip
            </button>
          )}
        </div>
      </aside>
    </div>
  );
};
