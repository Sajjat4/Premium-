import React, { useEffect, useMemo, useState } from 'react';
import { AbsoluteFill, Sequence, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import type { MotionDef } from '../opus-motion/core/types';
import { loaders } from '../opus-motion/web/loaders';
import { resolveStyle, StyleFrame } from '../opus-motion/styles';
import type { ColorLut, TimelineClip, VfxConfig, VideoProject } from '../types/studio';

const motionCache = new Map<string, MotionDef<any>>();

export function useOpusMotions(motionIds: string[]): Record<string, MotionDef<any>> {
  const [tick, setTick] = useState(0);
  const key = motionIds.slice().sort().join(',');

  useEffect(() => {
    let alive = true;
    const missing = motionIds.filter((id) => id && !motionCache.has(id) && loaders[id]);
    if (missing.length === 0) return;

    Promise.all(
      missing.map(async (id) => {
        try {
          const def = await loaders[id]();
          if (def) motionCache.set(id, def);
        } catch (err) {
          console.warn(`Failed to load opus motion "${id}":`, err);
        }
      }),
    ).then(() => {
      if (alive) setTick((t) => t + 1);
    });

    return () => {
      alive = false;
    };
  }, [key]);

  return useMemo(() => {
    const out: Record<string, MotionDef<any>> = {};
    for (const id of motionIds) {
      const def = motionCache.get(id);
      if (def) out[id] = def;
    }
    return out;
  }, [key, tick]);
}

function getLutFilter(lut: ColorLut): string {
  switch (lut) {
    case 'cinema-teal-orange':
      return 'contrast(1.14) saturate(1.22) sepia(0.14) hue-rotate(-8deg)';
    case 'noir-mono':
      return 'grayscale(1) contrast(1.32) brightness(0.95)';
    case 'vintage-warm':
      return 'sepia(0.32) contrast(1.06) brightness(0.98) saturate(1.12)';
    case 'neon-contrast':
      return 'contrast(1.24) saturate(1.45) brightness(1.03)';
    case 'emerald-matrix':
      return 'contrast(1.18) saturate(1.15) hue-rotate(68deg) brightness(0.96)';
    case 'bleach-bypass':
      return 'saturate(0.55) contrast(1.38) brightness(0.96)';
    default:
      return '';
  }
}

const VideoFrameSync: React.FC<{
  src: string;
  speed: number;
  offsetSec: number;
}> = ({ src, speed, offsetSec }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const videoRef = React.useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const targetTime = Math.max(0, offsetSec + (frame / fps) * speed);
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
    const wrapped = dur > 0 ? targetTime % dur : targetTime;
    if (Math.abs(el.currentTime - wrapped) > 0.04) {
      el.currentTime = wrapped;
    }
  }, [frame, fps, speed, offsetSec]);

  return (
    <video
      ref={videoRef}
      src={src}
      muted
      playsInline
      preload="auto"
      crossOrigin="anonymous"
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        display: 'block',
      }}
    />
  );
};

const ParticlesOverlay: React.FC<{ strength: number; seed: number }> = ({ strength, seed }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  if (strength <= 0) return null;
  const count = Math.max(6, Math.round((strength / 100) * 28));
  const opacity = Math.min(0.85, (strength / 100) * 0.85);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity }}
    >
      {Array.from({ length: count }).map((_, i) => {
        const rx = ((i * 197 + seed * 53) % 1000) / 1000;
        const ry = ((i * 313 + seed * 97) % 1000) / 1000;
        const speedY = 0.6 + (i % 5) * 0.35;
        const driftX = Math.sin(frame * 0.04 + i) * 18;
        const x = (rx * width + driftX + width) % width;
        const y = ((ry * height - frame * speedY * 2.1) % height + height) % height;
        const r = 1.5 + (i % 4) * 1.1;
        const alpha = 0.35 + 0.45 * Math.abs(Math.sin(frame * 0.06 + i));
        return <circle key={i} cx={x} cy={y} r={r} fill="#F8FAFC" opacity={alpha} />;
      })}
    </svg>
  );
};

const VfxStageWrapper: React.FC<{
  vfx: VfxConfig;
  clipIndex: number;
  durationFrames: number;
  transition: TimelineClip['transition'];
  transitionFrames: number;
  isOverlayTrack: boolean;
  children: React.ReactNode;
}> = ({ vfx, clipIndex, durationFrames, transition, transitionFrames, isOverlayTrack, children }) => {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();

  // Entrance transition progress (0..1)
  const tf = Math.max(1, Math.min(transitionFrames, Math.floor(durationFrames / 2)));
  const enterP = transition === 'cut' ? 1 : interpolate(frame, [0, tf], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const exitP = isOverlayTrack
    ? interpolate(frame, [Math.max(0, durationFrames - tf), durationFrames], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
    : 1;

  // Deterministic Shake
  const shakeAmp = (vfx.shake / 100) * 18;
  const shakeX = shakeAmp > 0 ? (Math.sin(frame * 1.9 + clipIndex) + Math.cos(frame * 3.1)) * shakeAmp * 0.5 : 0;
  const shakeY = shakeAmp > 0 ? (Math.cos(frame * 2.3 + clipIndex) + Math.sin(frame * 3.7)) * shakeAmp * 0.5 : 0;
  const shakeRot = shakeAmp > 0 ? Math.sin(frame * 1.4) * (vfx.shake / 100) * 1.8 : 0;

  // Ken Burns smooth drift + zoom
  const kbProgress = frame / Math.max(1, durationFrames);
  const kbScale = 1 + (vfx.kenBurns / 100) * 0.18 * kbProgress;
  const kbPanX = (vfx.kenBurns / 100) * (clipIndex % 2 === 0 ? 18 : -18) * kbProgress;

  // Beat-synced Zoom Pulse
  const pulseWave = Math.pow(Math.abs(Math.sin((frame / 15) * Math.PI)), 3);
  const pulseScale = 1 + (vfx.zoomPulse / 100) * 0.1 * pulseWave;

  // Transition transforms & clip-paths
  let tx = 0;
  let rotY = 0;
  let clipPath: string | undefined;
  let opacity = enterP * exitP;

  if (transition === 'slide' && enterP < 1) {
    tx = (1 - enterP) * width * 0.35;
    opacity = enterP;
  } else if (transition === 'wipe' && enterP < 1) {
    const pct = Math.round((1 - enterP) * 100);
    clipPath = `inset(0 ${pct}% 0 0)`;
    opacity = 1;
  } else if (transition === 'iris' && enterP < 1) {
    const r = Math.round(enterP * 110);
    clipPath = `circle(${r}% at 50% 50%)`;
    opacity = 1;
  } else if (transition === 'flip' && enterP < 1) {
    rotY = (1 - enterP) * 65;
    opacity = enterP;
  }

  // Glitch periodic micro-slice & RGB chromatic feel
  const glitchBurst = vfx.glitch > 0 && (frame % 17 < 3 || frame % 29 === 0);
  const glitchOffset = glitchBurst ? ((frame % 5) - 2) * (vfx.glitch / 100) * 16 : 0;

  // Filter stack
  const filters: string[] = [];
  const lut = getLutFilter(vfx.colorLut);
  if (lut) filters.push(lut);
  if (vfx.blur > 0) filters.push(`blur(${((vfx.blur / 100) * 10).toFixed(1)}px)`);
  if (vfx.glow > 0) filters.push(`brightness(${(1 + (vfx.glow / 100) * 0.22).toFixed(2)}) drop-shadow(0 0 ${Math.round((vfx.glow / 100) * 26)}px rgba(96,165,250,0.55))`);
  if (glitchBurst) filters.push(`hue-rotate(${Math.round((vfx.glitch / 100) * 45)}deg) contrast(1.25)`);

  const totalScale = kbScale * pulseScale;

  return (
    <AbsoluteFill
      style={{
        opacity,
        clipPath,
        filter: filters.length ? filters.join(' ') : undefined,
        transform: `translate3d(${(shakeX + kbPanX + tx + glitchOffset).toFixed(2)}px, ${shakeY.toFixed(2)}px, 0) scale(${totalScale.toFixed(4)}) rotate(${shakeRot.toFixed(2)}deg) perspective(1200px) rotateY(${rotY.toFixed(1)}deg)`,
        transformOrigin: 'center center',
      }}
    >
      {children}

      {/* Glitch RGB scanline bars */}
      {glitchBurst && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            mixBlendMode: 'screen',
            background: `repeating-linear-gradient(0deg, rgba(59,130,246,0.22) 0px, rgba(59,130,246,0.22) 3px, transparent 3px, transparent 14px)`,
            transform: `translateX(${-glitchOffset * 1.4}px)`,
          }}
        />
      )}

      {/* Vignette */}
      {vfx.vignette > 0 && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 48%, rgba(0,0,0,${Math.min(0.92, (vfx.vignette / 100) * 0.88)}) 100%)`,
          }}
        />
      )}

      {/* Film Grain */}
      {vfx.filmGrain > 0 && (
        <AbsoluteFill
          style={{
            pointerEvents: 'none',
            opacity: Math.min(0.45, (vfx.filmGrain / 100) * 0.42),
            mixBlendMode: 'overlay',
            backgroundImage: `radial-gradient(rgba(255,255,255,0.45) 0.5px, transparent 0.5px)`,
            backgroundSize: '3px 3px',
            transform: `translate(${(frame % 3) * 1}px, ${((frame * 2) % 3) * 1}px)`,
          }}
        />
      )}

      {/* Floating Particles */}
      {vfx.particles > 0 && <ParticlesOverlay strength={vfx.particles} seed={clipIndex + 1} />}
    </AbsoluteFill>
  );
};

const TextOverlayCard: React.FC<{
  text: string;
  subtext?: string;
  textColor?: string;
  accentColor?: string;
  durationFrames: number;
}> = ({ text, subtext, textColor = '#F8FAFC', accentColor = '#3B82F6', durationFrames }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const scaleUnit = Math.min(width, height) / 1080;

  const slideIn = interpolate(frame, [0, 14], [28, 0], { extrapolateRight: 'clamp' });
  const fadeIn = interpolate(frame, [0, 12], [0, 1], { extrapolateRight: 'clamp' });
  const fadeOut = interpolate(frame, [Math.max(0, durationFrames - 12), durationFrames], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        justifyContent: 'flex-end',
        alignItems: 'flex-start',
        padding: `${Math.round(56 * scaleUnit)}px`,
        opacity: fadeIn * fadeOut,
      }}
    >
      <div
        style={{
          transform: `translateY(${slideIn}px)`,
          background: 'rgba(11, 13, 17, 0.78)',
          backdropFilter: 'blur(12px)',
          border: '1px solid rgba(255,255,255,0.14)',
          borderRadius: `${Math.round(14 * scaleUnit)}px`,
          padding: `${Math.round(20 * scaleUnit)}px ${Math.round(28 * scaleUnit)}px`,
          maxWidth: '82%',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: `${Math.round(14 * scaleUnit)}px`,
          }}
        >
          <span
            style={{
              width: `${Math.round(8 * scaleUnit)}px`,
              height: `${Math.round(36 * scaleUnit)}px`,
              borderRadius: '4px',
              background: accentColor,
              flexShrink: 0,
            }}
          />
          <div>
            <div
              style={{
                fontFamily: "'Outfit', sans-serif",
                fontWeight: 700,
                fontSize: `${Math.round(34 * scaleUnit)}px`,
                lineHeight: 1.15,
                color: textColor,
                letterSpacing: '-0.01em',
              }}
            >
              {text}
            </div>
            {subtext && (
              <div
                style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: `${Math.round(18 * scaleUnit)}px`,
                  color: 'rgba(226, 232, 240, 0.82)',
                  marginTop: `${Math.round(6 * scaleUnit)}px`,
                  letterSpacing: '0.04em',
                }}
              >
                {subtext}
              </div>
            )}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export interface StudioCompositionProps {
  project: VideoProject;
  loadedMotions: Record<string, MotionDef<any>>;
}

export const StudioComposition: React.FC<StudioCompositionProps> = ({ project, loadedMotions }) => {
  const fps = project.fps || 30;
  const globalStyle = resolveStyle(project.globalStyleId);

  const renderClips = (clips: TimelineClip[]) =>
    clips.map((clip, idx) => {
      const from = Math.max(0, Math.round(clip.startSec * fps));
      const dur = Math.max(1, Math.round(clip.durationSec * fps));
      const tFrames = Math.max(1, Math.round((clip.transitionSec || 0.35) * fps));
      const clipStyle = resolveStyle(clip.opusStyleId);

      let inner: React.ReactNode = null;

      if (clip.kind === 'opus-motion' && clip.motionId) {
        const def = loadedMotions[clip.motionId];
        if (def) {
          const MotionComp = def.component;
          const speed = clip.vfx.speed || 1;
          const motionProps = {
            ...def.defaultProps,
            ...(clip.motionProps || {}),
            ...(clip.track === 1 ? { background: 'transparent', backdrop: 'none' } : {}),
          };
          inner = (
            <Sequence from={0} durationInFrames={Math.max(dur, Math.round(def.durationInFrames / speed))} layout="absolute-fill">
              <MotionComp {...motionProps} />
            </Sequence>
          );
        } else {
          inner = (
            <AbsoluteFill
              style={{
                justifyContent: 'center',
                alignItems: 'center',
                background: clip.track === 1 ? 'transparent' : '#12151C',
                color: '#94A3B8',
                fontFamily: "'Outfit', sans-serif",
                fontSize: 28,
              }}
            >
              Loading motion: {clip.motionId}
            </AbsoluteFill>
          );
        }
      } else if (clip.kind === 'image' && clip.mediaSrc) {
        inner = (
          <img
            src={clip.mediaSrc}
            alt={clip.name}
            referrerPolicy="no-referrer"
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        );
      } else if (clip.kind === 'video' && clip.mediaSrc) {
        inner = (
          <VideoFrameSync
            src={clip.mediaSrc}
            speed={clip.vfx.speed || 1}
            offsetSec={clip.mediaOffsetSec || 0}
          />
        );
      } else if (clip.kind === 'text-overlay') {
        inner = (
          <TextOverlayCard
            text={clip.overlayText || clip.name}
            subtext={clip.overlaySubtext}
            textColor={clip.textColor}
            accentColor={clip.accentColor}
            durationFrames={dur}
          />
        );
      }

      const wrappedWithStyle = clipStyle ? (
        <StyleFrame style={clipStyle.style} strength={clipStyle.strength}>
          {inner}
        </StyleFrame>
      ) : (
        inner
      );

      return (
        <Sequence key={clip.id} from={from} durationInFrames={dur} layout="absolute-fill">
          <VfxStageWrapper
            vfx={clip.vfx}
            clipIndex={idx}
            durationFrames={dur}
            transition={clip.transition}
            transitionFrames={tFrames}
            isOverlayTrack={clip.track === 1}
          >
            {wrappedWithStyle}
          </VfxStageWrapper>
        </Sequence>
      );
    });

  const track0 = project.clips.filter((c) => c.track === 0).sort((a, b) => a.startSec - b.startSec);
  const track1 = project.clips.filter((c) => c.track === 1).sort((a, b) => a.startSec - b.startSec);

  const stageContent = (
    <AbsoluteFill style={{ background: project.background || '#0B0D11' }}>
      {renderClips(track0)}
      {renderClips(track1)}
    </AbsoluteFill>
  );

  return globalStyle ? (
    <StyleFrame style={globalStyle.style} strength={globalStyle.strength}>
      {stageContent}
    </StyleFrame>
  ) : (
    stageContent
  );
};
