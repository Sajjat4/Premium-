import React from 'react';

export const IntegrationGuideView: React.FC = () => {
  return (
    <div className="flex-1 overflow-y-auto bg-[#0B0D11] p-6">
      <div className="max-w-4xl mx-auto space-y-6 pb-10">
        <div className="border-b border-white/[0.08] pb-4">
          <h1 className="font-display text-xl font-bold text-white">Setup &amp; Integration Guide</h1>
          <p className="text-xs text-slate-400 mt-1">
            Architecture overview for Opus Motion Library, BYOK model routing, reference analysis, Auto-VFX, and export.
          </p>
        </div>

        <section className="rounded-xl bg-[#12151C] border border-white/[0.08] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">1. Opus Motion Library Integration</h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            The full <span className="font-mono text-blue-300">opus-motion-library</span> source tree is vendored into{' '}
            <span className="font-mono text-slate-200">src/opus-motion/</span> with all 617 motion presets, 147 visual StyleFrames, and transitions.
            Instead of eagerly importing all 617 components at boot, the studio uses dynamic chunk loading via{' '}
            <span className="font-mono text-slate-200">src/opus-motion/web/loaders.ts</span> paired with a compact catalog index at{' '}
            <span className="font-mono text-slate-200">src/opus-motion/data/catalog-lite.json</span>.
          </p>
          <pre className="p-3 rounded-lg bg-[#0B0D11] border border-white/[0.06] text-[11px] font-mono text-slate-300 overflow-x-auto">
{`# Sync future upstream updates from opus-motion-library:
git clone --depth 1 https://github.com/GovinduSasanka/opus-motion-library.git /tmp/opus-motion
cp -r /tmp/opus-motion/src/* src/opus-motion/
cp -r /tmp/opus-motion/public/demo/* public/demo/
cp /tmp/opus-motion/styles.json /tmp/opus-motion/transitions.json src/opus-motion/data/`}
          </pre>
        </section>

        <section className="rounded-xl bg-[#12151C] border border-white/[0.08] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">2. Custom Endpoints &amp; BYOK Model Discovery</h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Gemini (<span className="font-mono text-blue-300">gemini-4-hydrogen</span> via server-side{' '}
            <span className="font-mono text-slate-200">@google/genai</span>) is active by default. In the{' '}
            <span className="text-white font-medium">API &amp; Models</span> tab, pre-seeded profiles for{' '}
            <span className="font-mono text-slate-200">https://api.apiqik.com/v1</span> and{' '}
            <span className="font-mono text-slate-200">https://tokenharbor.ai/v1</span> (plus custom endpoints) query{' '}
            <span className="font-mono text-slate-200">{'{baseUrl}/models'}</span> directly in browser and automatically fall back to the server proxy route{' '}
            <span className="font-mono text-slate-200">POST /api/provider/models</span> when CORS headers are restricted.
          </p>
        </section>

        <section className="rounded-xl bg-[#12151C] border border-white/[0.08] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">3. Reference Links, Auto-VFX, WebAudio SFX &amp; Export</h2>
          <ul className="text-xs text-slate-300 space-y-2 list-disc pl-4 leading-relaxed">
            <li>
              <strong className="text-white">Reference Analyzer:</strong>{' '}
              <span className="font-mono text-slate-200">POST /api/reference/analyze</span> validates URLs against private IP ranges, extracts YouTube/Vimeo oEmbed and OpenGraph metadata, and synthesizes a structured pacing &amp; VFX blueprint.
            </li>
            <li>
              <strong className="text-white">Auto-VFX Engine:</strong>{' '}
              <span className="font-mono text-slate-200">StudioComposition.tsx</span> applies deterministic frame-accurate Shake, Ken Burns, Zoom Pulse, Glitch RGB slicing, Color LUTs, Vignette, Film Grain, and animated SVG Particles across both Opus motions and real video/image clips.
            </li>
            <li>
              <strong className="text-white">Web Audio SFX &amp; BGM:</strong>{' '}
              <span className="font-mono text-slate-200">src/audio/sfxEngine.ts</span> procedurally synthesizes whooshes, impacts, risers, glitch zaps, and synth beds, alongside custom uploaded audio files with per-clip mute, solo, volume, and fade envelopes.
            </li>
            <li>
              <strong className="text-white">Video Export:</strong>{' '}
              <span className="font-mono text-slate-200">src/engine/videoExporter.ts</span> steps frame-by-frame across the preview stage, mixes all audio tracks via <span className="font-mono text-slate-200">OfflineAudioContext</span>, and downloads a ready-to-share <span className="font-mono text-slate-200">.webm</span> or <span className="font-mono text-slate-200">.mp4</span> file.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
};
