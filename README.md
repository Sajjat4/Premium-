# Opus Motion Studio — Professional AI Video Workspace

A mobile-first React/TypeScript video workspace built around the included Opus Motion catalog and Remotion preview. It supports pre-production planning, chapter-based long-form timeline generation, targeted timecode-aware project edits, provider/model selection, multi-provider fallback, and editable timeline media layers.

## Run locally

**Requirements:** Node.js 20+ and a modern browser.

```bash
npm install
cp .env.example .env
# Add GEMINI_API_KEY only if you want to use the server-side Gemini fallback.
npm run dev
```

Open the local URL printed by the server. For a production bundle run `npm run build`, then start the Express server with `NODE_ENV=production npm start`.

## AI Director workflow

### New video: plan first, generate second

1. Choose Motion, Auto-VFX or Hybrid.
2. Set a target runtime from 5 minutes to 2 hours, or include a duration such as `75 minutes` / `1 hour` in the prompt.
3. Submit one creative brief. The `/api/ai/brief` route returns a pre-production plan: logline, audience, visual/audio direction and 5-minute chapter structure. No timeline is changed at this point.
4. Review the chapter plan, then explicitly choose **Generate timeline**.
5. `/api/ai/plan/start` starts a server-side planning job. The browser polls `/api/ai/plan/jobs/:id` for progress. The server generates the timeline in sequential 5-minute chapter batches, then returns one editable project JSON with scene and overlay clips.
6. After the project commits, the Remotion Player seeks to the beginning and calls `play()` for an automatic preview. Browser autoplay/audio policies can still require a user tap.

The current long-form planner is capped at 120 minutes and creates editable timeline instructions/clips. It does not synthesize original live-action footage: it uses the available media assets and registered Opus motion components. The current browser exporter captures frames sequentially and buffers encoded chunks in memory; exporting very long projects can exceed mobile browser memory or codec limits. Use desktop/chapter-sized renders, or a dedicated render worker for dependable 60+ minute output.

### Existing video: edit at the playhead

1. Scrub the timeline ruler to a timecode, or tap a clip. Tapping a clip selects it and snaps the playhead to that clip’s start; scrubbing targets the clip under the playhead.
2. In Auto mode, use a timecode (`01:24`), a scene/clip reference, or an instruction such as “make this part faster”. For unambiguous edits choose **Edit Current**.
3. The current project, focused clip and playhead seconds are sent as edit context. The server additionally merges back untouched clip/audio records if the model returns only a partial edit, preserving unrelated IDs and settings.
4. The editor applies the returned timeline changes and previews from the edit position.

For exact results, say a timestamp or range explicitly, e.g. `At 00:42, replace the title with ...` or `From 01:10 to 01:24, slow the selected scene and add a soft dissolve`.

This follows a selection-first workflow similar to current AI video editing rooms: select a moment, describe a local change, then keep the result in the same timeline. This build's AI route is a **timeline/project planner**, not a video-to-video pixel generator. It can edit scene timing, registered Opus motion, text/overlays, transitions, speed and VFX metadata; it does not yet replace a person/location/camera angle inside uploaded footage or synthesize a new live-action shot. That requires wiring a video-edit/generation provider with a supported video API and returning its rendered media asset into the selected timeline range.

## Provider setup and model routing

Built-in profiles: OpenRouter, Groq, Gemini API (OpenAI-compatible BYOK), APIQik, TokenHarbor, and server-side Gemini. Custom OpenAI-compatible endpoints can also be added in **API & Models**.

- Chat includes a compact Provider / Planner Model panel. API keys are saved in the browser profile and model selection runs an immediate ping test.
- Fetch Models uses the server-side `/api/provider/models` proxy to avoid browser CORS issues. Test uses `/api/provider/test` with a small completion request and timeout.
- When a generation request is sent, saved profiles with a key and model are submitted as fallback candidates. A matching DeepSeek V4.1 Flash model ID is tried first; otherwise a DeepSeek Flash match is preferred, followed by the active route and remaining saved routes. The server Gemini key is the final fallback when configured.
- The server returns which provider succeeded. The UI updates the active profile when that provider is one of the saved profiles.
- The fallback routing is for text planning and timeline instructions. It does not automatically provide image/video generation models or rendered footage.

**Credential warning:** API keys are stored in `localStorage` for convenience and are not encrypted. Use a private device/browser profile, do not use this on a shared/public device, and do not commit project data containing keys. For production/multi-user deployments, move credentials to server-side encrypted storage with authentication and per-user access control.

## Existing editing features retained

- Multi-track timeline with scene, overlay and audio tracks.
- Scrubbing, clip selection, split, duplicate, delete, move/trim handles, aspect ratios and zoom.
- Per-clip transition selection/duration, speed and VFX inspector.
- Auto-play preview after AI generation/edit updates.
- Timeline Color Match heuristic scan and Apply-to-visual-clips LUT control.
- Master Mixer with gain, mute, solo and an activity estimate. Its meter is **not** a true signal peak/RMS meter.
- Import/export Project JSON, media uploads and Opus Motion browser.

## Architecture notes

- `src/App.tsx`: editor state, persistence, AI calls, edit intent, timecode context and player orchestration.
- `src/components/AiDirectorPanel.tsx`: chat, provider/model quick settings, duration control, plan review, references and media palette scan.
- `src/components/ApiModelsManager.tsx`: provider profile administration and model catalog/testing.
- `src/components/TimelineEditor.tsx`: editing timeline and Master Mixer.
- `src/components/StudioComposition.tsx`: Remotion scene rendering, Opus motions and VFX filters.
- `server.ts`: model testing/model proxy, brief planning, long-form chapter jobs, targeted timeline planning, external URL validation and Gemini fallback.

## Repository integration targets

These are extension targets/inspiration, not copies of all upstream repositories. Review licenses and browser/mobile support before adding dependencies.

### Image & canvas
- Fabric.js — https://github.com/fabricjs/fabric.js

### Motion graphics
- Remotion — https://github.com/remotion-dev/remotion
- Motion Canvas — https://github.com/motion-canvas/motion-canvas
- Lottie Web — https://github.com/airbnb/lottie-web
- Theatre.js — https://github.com/theatre-js/theatre
- Anime.js — https://github.com/juliangarnier/anime

### Real-video processing
- gl-transitions — https://github.com/gl-transitions/gl-transitions
- FFmpeg.wasm — https://github.com/ffmpegwasm/ffmpeg.wasm
- Mediabunny — https://github.com/Vanilagy/mediabunny
- Seriously.js — https://github.com/briancullins/Seriously.js

## Build / verification

```bash
npm run lint
npm run build
```

API calls require a configured provider key/model. This repository does not include any API keys. Long-form AI generation makes one provider call per 5-minute chapter batch; generation time and token cost scale with requested duration.
