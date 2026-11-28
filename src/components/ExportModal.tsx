import React, { useRef, useState } from 'react';
import { CheckCircle2, Download, FileJson, Loader2, X } from 'lucide-react';
import { ASPECT_DIMENSIONS } from '../data/presets';
import { exportProjectVideo, pickSupportedMimeType } from '../engine/videoExporter';
import type { VideoProject } from '../types/studio';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  project: VideoProject;
  totalFrames: number;
  getStageElement: () => HTMLElement | null;
  seekToFrame: (frame: number) => Promise<void>;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  project,
  totalFrames,
  getStageElement,
  seekToFrame,
}) => {
  const [format, setFormat] = useState<'webm' | 'mp4'>('webm');
  const [scaleFactor, setScaleFactor] = useState<number>(1);
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<{ frame: number; totalFrames: number; phase: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloadResult, setDownloadResult] = useState<{ url: string; filename: string; ext: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  if (!open) return null;

  const baseDim = ASPECT_DIMENSIONS[project.aspectRatio];
  const outW = Math.round(baseDim.width * scaleFactor);
  const outH = Math.round(baseDim.height * scaleFactor);
  const detectedCodec = pickSupportedMimeType(format);

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'kineo-project'}.kineo.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleStartExport = async () => {
    const stageEl = getStageElement();
    if (!stageEl) {
      setError('Canvas preview stage is not mounted. Switch to Studio tab before exporting.');
      return;
    }

    setError(null);
    setDownloadResult(null);
    setIsExporting(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await exportProjectVideo({
        project,
        stageElement: stageEl,
        totalFrames,
        width: outW,
        height: outH,
        format,
        seekToFrame,
        onProgress: (info) => setProgress(info),
        signal: controller.signal,
      });

      const url = URL.createObjectURL(res.blob);
      setDownloadResult({ url, filename: res.filename, ext: res.ext });
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      a.click();
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err instanceof Error ? err.message : 'Export failed.');
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    setIsExporting(false);
    setProgress(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-xl bg-[#12151C] border border-white/[0.1] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-white">Export Video &amp; Project</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Renders Opus Motion layers, real media, Auto-VFX, and mixed WebAudio SFX.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isExporting) handleCancel();
              onClose();
            }}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Container Format</label>
              <select
                value={format}
                disabled={isExporting}
                onChange={(e) => setFormat(e.target.value as 'webm' | 'mp4')}
                className="w-full bg-[#0B0D11] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-slate-100"
              >
                <option value="webm">WebM (VP9 + Opus)</option>
                <option value="mp4">MP4 (H.264 if browser supports)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400">Output Resolution</label>
              <select
                value={scaleFactor}
                disabled={isExporting}
                onChange={(e) => setScaleFactor(Number(e.target.value))}
                className="w-full bg-[#0B0D11] border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-slate-100 tabular-nums"
              >
                <option value={0.75}>Draft ({Math.round(baseDim.width * 0.75)}×{Math.round(baseDim.height * 0.75)})</option>
                <option value={1}>Standard ({baseDim.width}×{baseDim.height})</option>
                <option value={1.5}>Full HD+ ({Math.round(baseDim.width * 1.5)}×{Math.round(baseDim.height * 1.5)})</option>
              </select>
            </div>
          </div>

          <div className="rounded-lg bg-[#0B0D11] border border-white/[0.06] p-3 text-xs text-slate-400 flex items-center justify-between gap-3">
            <span>
              Codec: <span className="font-mono text-slate-200">{detectedCodec.mimeType}</span>
            </span>
            <span className="font-mono text-slate-300 tabular-nums text-right">
              {totalFrames.toLocaleString()} frames · {(totalFrames / (project.fps || 30) / 60).toFixed(1)} min
            </span>
          </div>
          {totalFrames / (project.fps || 30) > 300 && <div className="rounded-lg border border-amber-400/20 bg-amber-400/[0.06] p-3 text-[11px] leading-relaxed text-amber-100/90">
            Long-form render warning: this browser exporter captures every frame sequentially and keeps encoded chunks in memory. A 60+ minute render may take longer than the video duration or exceed mobile-device memory. Save the Project JSON and prefer desktop/chapter-sized renders for long projects.
          </div>}

          {progress && isExporting && (
            <div className="space-y-2 p-3 rounded-lg bg-[#181C25] border border-white/[0.08]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-200 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                  {progress.phase === 'audio'
                    ? 'Mixing WebAudio SFX & music...'
                    : progress.phase === 'encoding'
                      ? 'Finalizing video container...'
                      : 'Capturing frames...'}
                </span>
                <span className="font-mono text-slate-300 tabular-nums">
                  {progress.frame} / {progress.totalFrames}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#0B0D11] overflow-hidden">
                <div
                  className="h-full bg-blue-500 transition-all duration-150"
                  style={{ width: `${Math.round((progress.frame / Math.max(1, progress.totalFrames)) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

          {downloadResult && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span className="truncate">{downloadResult.filename} ready</span>
              </div>
              <a
                href={downloadResult.url}
                download={downloadResult.filename}
                className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap"
              >
                Download Again
              </a>
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-white/[0.08] bg-[#0F1218] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#181C25] hover:bg-[#222836] border border-white/[0.08] text-xs font-medium text-slate-200 transition-colors"
          >
            <FileJson className="w-3.5 h-3.5 text-slate-400" />
            Export Project JSON
          </button>

          <div className="flex items-center gap-2">
            {isExporting ? (
              <button
                type="button"
                onClick={handleCancel}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors"
              >
                Cancel Render
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartExport}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Render &amp; Download Video
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
