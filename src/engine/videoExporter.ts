import { domToCanvas } from 'modern-screenshot';
import { sfxEngine } from '../audio/sfxEngine';
import type { VideoProject } from '../types/studio';

export interface ExportOptions {
  project: VideoProject;
  stageElement: HTMLElement;
  totalFrames: number;
  width: number;
  height: number;
  format: 'webm' | 'mp4';
  seekToFrame: (frame: number) => Promise<void>;
  onProgress: (info: { frame: number; totalFrames: number; phase: 'audio' | 'frames' | 'encoding' }) => void;
  signal: AbortSignal;
}

export function pickSupportedMimeType(preferred: 'webm' | 'mp4'): { mimeType: string; ext: 'webm' | 'mp4' } {
  const candidates =
    preferred === 'mp4'
      ? [
          'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
          'video/mp4',
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
        ]
      : [
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
          'video/mp4',
        ];

  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return { mimeType: mime, ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' };
    }
  }
  return { mimeType: 'video/webm', ext: 'webm' };
}

export async function exportProjectVideo(opts: ExportOptions): Promise<{ blob: Blob; filename: string; ext: 'webm' | 'mp4' }> {
  const { project, stageElement, totalFrames, width, height, format, seekToFrame, onProgress, signal } = opts;
  const fps = project.fps || 30;
  const totalSec = totalFrames / fps;

  onProgress({ frame: 0, totalFrames, phase: 'audio' });
  const mixedAudio = await sfxEngine.renderMixdownBuffer(project.audioClips, totalSec);

  if (signal.aborted) throw new Error('Export cancelled');

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) throw new Error('Unable to initialize export canvas context.');

  const canvasStream = outCanvas.captureStream(fps);
  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;

  const combinedStream = new MediaStream();
  canvasStream.getVideoTracks().forEach((t) => combinedStream.addTrack(t));

  if (mixedAudio) {
    audioCtx = new AudioContext();
    const dest = audioCtx.createMediaStreamDestination();
    audioSource = audioCtx.createBufferSource();
    audioSource.buffer = mixedAudio;
    audioSource.connect(dest);
    dest.stream.getAudioTracks().forEach((t) => combinedStream.addTrack(t));
  }

  const { mimeType, ext } = pickSupportedMimeType(format);
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 6_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType }));
    };
    recorder.onerror = () => reject(new Error('MediaRecorder encountered an encoding error.'));
  });

  recorder.start(250);
  if (audioSource && audioCtx) {
    audioSource.start(audioCtx.currentTime);
  }

  try {
    const frameIntervalMs = 1000 / fps;
    for (let f = 0; f < totalFrames; f++) {
      if (signal.aborted) {
        recorder.stop();
        throw new Error('Export cancelled');
      }
      const tickStart = performance.now();
      await seekToFrame(f);
      // Let React & Remotion flush DOM updates
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

      onProgress({ frame: f + 1, totalFrames, phase: 'frames' });

      try {
        const snap = await domToCanvas(stageElement, {
          width: stageElement.clientWidth || width,
          height: stageElement.clientHeight || height,
          scale: Math.min(2, width / Math.max(1, stageElement.clientWidth || width)),
          backgroundColor: project.background || '#0B0D11',
        });
        outCtx.fillStyle = project.background || '#0B0D11';
        outCtx.fillRect(0, 0, width, height);
        outCtx.drawImage(snap, 0, 0, width, height);
      } catch {
        // Fallback composite if a cross-origin media element blocks domToCanvas
        outCtx.fillStyle = project.background || '#0B0D11';
        outCtx.fillRect(0, 0, width, height);
        const videos = stageElement.querySelectorAll('video');
        videos.forEach((v) => {
          try {
            outCtx.drawImage(v, 0, 0, width, height);
          } catch {
            // ignore tainted video
          }
        });
      }

      const elapsed = performance.now() - tickStart;
      const waitMs = Math.max(8, frameIntervalMs - elapsed);
      await new Promise((r) => setTimeout(r, waitMs));
    }

    onProgress({ frame: totalFrames, totalFrames, phase: 'encoding' });
    recorder.stop();
    const blob = await stopped;
    const slug = (project.title || 'kineo-video')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    return {
      blob,
      filename: `${slug || 'kineo-video'}.${ext}`,
      ext,
    };
  } finally {
    try {
      audioSource?.stop();
      audioCtx?.close().catch(() => {});
    } catch {
      // ignore cleanup errors
    }
  }
}
