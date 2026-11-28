import React, { useState } from 'react';
import { CheckCircle2, Eye, EyeOff, Loader2, Plus, RefreshCw, Server, Trash2, AlertCircle } from 'lucide-react';
import type { FetchedModel, ProviderProfile } from '../types/studio';

interface ApiModelsManagerProps {
  profiles: ProviderProfile[];
  activeProfileId: string;
  onSelectActiveProfile: (id: string) => void;
  onUpdateProfile: (id: string, patch: Partial<ProviderProfile>) => void;
  onAddProfile: (profile: ProviderProfile) => void;
  onDeleteProfile: (id: string) => void;
}

export const ApiModelsManager: React.FC<ApiModelsManagerProps> = ({
  profiles,
  activeProfileId,
  onSelectActiveProfile,
  onUpdateProfile,
  onAddProfile,
  onDeleteProfile,
}) => {
  const [selectedEditId, setSelectedEditId] = useState<string>(activeProfileId);
  const [showKey, setShowKey] = useState(false);
  const [fetchingId, setFetchingId] = useState<string | null>(null);
  const [manualModelId, setManualModelId] = useState('');
  const [modelTest, setModelTest] = useState<Record<string, { state: 'testing' | 'ok' | 'error'; message: string }>>({});

  const profile = profiles.find((p) => p.id === selectedEditId) || profiles[0];

  const handleAddCustom = () => {
    const id = `custom-${Date.now()}`;
    const next: ProviderProfile = {
      id,
      name: 'Custom OpenAI Endpoint',
      kind: 'openai-compatible',
      baseUrl: 'https://api.example.com/v1',
      apiKey: '',
      fetchedModels: [],
      selectedPlannerModel: '',
      selectedMediaModel: '',
      status: 'untested',
      statusMessage: 'Enter Base URL & API key, then Fetch Models',
    };
    onAddProfile(next);
    setSelectedEditId(id);
  };

  const handleFetchModels = async (target: ProviderProfile) => {
    if (target.kind === 'gemini-default') {
      setFetchingId(target.id);
      await testSelectedModel(target, target.selectedPlannerModel);
      setFetchingId(null);
      return;
    }

    const base = target.baseUrl.trim().replace(/\/+$/, '');
    if (!base) return;

    setFetchingId(target.id);
    try {
      let models: FetchedModel[] = [];
      let viaProxy = false;

      // Attempt 1: Direct browser fetch to {baseUrl}/models
      try {
        const headers: Record<string, string> = { Accept: 'application/json' };
        if (target.apiKey.trim()) headers['Authorization'] = `Bearer ${target.apiKey.trim()}`;
        const directRes = await fetch(`${base}/models`, { method: 'GET', headers });
        if (!directRes.ok) throw new Error(`HTTP ${directRes.status}`);
        const json = await directRes.json();
        const raw = Array.isArray(json?.data) ? json.data : Array.isArray(json?.models) ? json.models : Array.isArray(json) ? json : [];
        models = raw
          .map((m: any) => (typeof m === 'string' ? { id: m, name: m } : m?.id ? { id: String(m.id), name: String(m.name || m.id), owned_by: m.owned_by } : null))
          .filter(Boolean) as FetchedModel[];
      } catch {
        // Attempt 2: Fallback via backend proxy /api/provider/models (avoids CORS issues)
        viaProxy = true;
        const proxyRes = await fetch('/api/provider/models', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ baseUrl: base, apiKey: target.apiKey }),
        });
        const proxyJson = await proxyRes.json();
        if (!proxyRes.ok) {
          throw new Error(proxyJson.error || `Failed (${proxyRes.status})`);
        }
        models = proxyJson.models || [];
      }

      if (models.length === 0) {
        onUpdateProfile(target.id, {
          fetchedModels: [],
          status: 'error',
          statusMessage: 'Endpoint responded but returned 0 models. You can enter a manual model ID below.',
          lastCheckedAt: new Date().toLocaleTimeString(),
        });
        return;
      }

      const preferredDeepSeek = models.find((m) => /deepseek.*v4[.]1.*flash|deepseek-v4[.]1-flash/i.test(m.id)) || models.find((m) => /deepseek.*flash/i.test(m.id));
      const firstModel = preferredDeepSeek?.id || models[0].id;
      onUpdateProfile(target.id, {
        fetchedModels: models,
        selectedPlannerModel:
          target.selectedPlannerModel && models.some((m) => m.id === target.selectedPlannerModel)
            ? target.selectedPlannerModel
            : firstModel,
        selectedMediaModel:
          target.selectedMediaModel && models.some((m) => m.id === target.selectedMediaModel)
            ? target.selectedMediaModel
            : firstModel,
        status: 'connected',
        statusMessage: `Fetched ${models.length} models${viaProxy ? ' via studio proxy' : ''}`,
        lastCheckedAt: new Date().toLocaleTimeString(),
      });
      void testSelectedModel(target, target.selectedPlannerModel && models.some((m) => m.id === target.selectedPlannerModel) ? target.selectedPlannerModel : firstModel);
    } catch (err) {
      onUpdateProfile(target.id, {
        status: 'error',
        statusMessage: err instanceof Error ? err.message : 'Unable to fetch models',
        lastCheckedAt: new Date().toLocaleTimeString(),
      });
    } finally {
      setFetchingId(null);
    }
  };

  const testSelectedModel = async (target: ProviderProfile, modelId: string) => {
    if (!modelId) return;
    const key = `${target.id}:${modelId}`;
    setModelTest((prev) => ({ ...prev, [key]: { state: 'testing', message: 'Testing model…' } }));
    if (target.kind === 'gemini-default') {
      try {
        const r = await fetch('/api/provider/test-gemini', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: modelId }) });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || `Gemini test failed (${r.status})`);
        setModelTest((prev) => ({ ...prev, [key]: { state: 'ok', message: `Connected · ${data.latencyMs}ms` } }));
        onUpdateProfile(target.id, { status: 'connected', statusMessage: `Connected · ${data.latencyMs}ms`, lastCheckedAt: new Date().toLocaleTimeString() });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Gemini model test failed';
        setModelTest((prev) => ({ ...prev, [key]: { state: 'error', message } }));
        onUpdateProfile(target.id, { status: 'error', statusMessage: message, lastCheckedAt: new Date().toLocaleTimeString() });
      }
      return;
    }
    try {
      const r = await fetch('/api/provider/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseUrl: target.baseUrl, apiKey: target.apiKey, model: modelId }) });
      const data = await r.json();
      setModelTest((prev) => ({ ...prev, [key]: r.ok ? { state: 'ok', message: `Connected · ${data.latencyMs}ms` } : { state: 'error', message: data.error || `Test failed (${r.status})` } }));
    } catch (err) { setModelTest((prev) => ({ ...prev, [key]: { state: 'error', message: err instanceof Error ? err.message : 'Network test failed' } })); }
  };

  const handleAddManualModel = () => {
    const id = manualModelId.trim();
    if (!id || !profile) return;
    const exists = profile.fetchedModels.some((m) => m.id === id);
    const updated = exists ? profile.fetchedModels : [{ id, name: id, owned_by: 'manual' }, ...profile.fetchedModels];
    onUpdateProfile(profile.id, {
      fetchedModels: updated,
      selectedPlannerModel: id,
      selectedMediaModel: profile.selectedMediaModel || id,
      status: 'untested',
      statusMessage: `Manual model "${id}" selected — testing now`,
    });
    void testSelectedModel({ ...profile, fetchedModels: updated, selectedPlannerModel: id }, id);
    setManualModelId('');
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#0B0D11] p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
          <div>
            <h1 className="font-display text-xl font-bold text-white">API Providers &amp; Model Routing</h1>
            <p className="text-xs text-slate-400 mt-1">
              Use Gemini (server default) or bring your own OpenAI-compatible Base URL &amp; API key (pre-seeded with APIQik &amp; TokenHarbor).
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddCustom}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#181C25] hover:bg-[#222836] border border-white/[0.08] text-xs font-medium text-white transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-blue-400" />
            Add Custom Endpoint
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Profiles List */}
          <div className="lg:col-span-4 space-y-2.5">
            {profiles.map((p) => {
              const isSelected = p.id === profile?.id;
              const isActive = p.id === activeProfileId;
              return (
                <div
                  key={p.id}
                  onClick={() => setSelectedEditId(p.id)}
                  className={`p-3.5 rounded-lg border cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#181E2B] border-blue-500/60'
                      : 'bg-[#12151C] border-white/[0.07] hover:border-white/[0.15]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Server className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="text-xs font-semibold text-white truncate">{p.name}</span>
                    </div>
                    {isActive && (
                      <span className="text-[11px] font-mono text-emerald-400 shrink-0">Active</span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 truncate mt-1">
                    {p.kind === 'gemini-default' ? 'Server-side Gemini SDK' : p.baseUrl}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1.5 flex items-center justify-between">
                    <span>{p.fetchedModels.length} models</span>
                    <span className={p.status === 'connected' ? 'text-emerald-400' : p.status === 'error' ? 'text-rose-400' : 'text-slate-500'}>
                      {p.status}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Profile Editor */}
          {profile && (
            <div className="lg:col-span-8 bg-[#12151C] border border-white/[0.08] rounded-xl p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
                <div>
                  <h2 className="text-base font-semibold text-white">{profile.name}</h2>
                  <div className="flex items-center gap-2 text-xs mt-1">
                    {profile.status === 'connected' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    ) : profile.status === 'error' ? (
                      <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                    ) : null}
                    <span
                      className={
                        profile.status === 'connected'
                          ? 'text-emerald-300'
                          : profile.status === 'error'
                            ? 'text-rose-300'
                            : 'text-slate-400'
                      }
                    >
                      {profile.statusMessage || 'Ready'}
                    </span>
                    {profile.lastCheckedAt && (
                      <span className="text-slate-500 font-mono text-[11px]">· {profile.lastCheckedAt}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectActiveProfile(profile.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      activeProfileId === profile.id
                        ? 'bg-emerald-600/20 border border-emerald-500/40 text-emerald-300'
                        : 'bg-blue-600 hover:bg-blue-500 text-white'
                    }`}
                  >
                    {activeProfileId === profile.id ? 'Active Provider' : 'Set as Active'}
                  </button>
                  {profile.kind !== 'gemini-default' && profiles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteProfile(profile.id);
                        setSelectedEditId('gemini-default');
                      }}
                      className="p-2 rounded-md text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                      title="Delete profile"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {profile.kind === 'gemini-default' ? (
                <div className="space-y-4">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Gemini is active by default via server-side <span className="font-mono text-slate-100">@google/genai</span> using <span className="font-mono text-blue-400">gemini-4-hydrogen</span>. Credentials are managed through the server runtime environment.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleFetchModels(profile)}
                    disabled={fetchingId === profile.id}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#181C25] hover:bg-[#222836] border border-white/[0.08] text-xs font-medium text-white transition-colors"
                  >
                    {fetchingId === profile.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    Verify Server Connection
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-400">Profile Name</label>
                      <input
                        type="text"
                        value={profile.name}
                        onChange={(e) => onUpdateProfile(profile.id, { name: e.target.value })}
                        className="w-full bg-[#0B0D11] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-blue-500/60"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-400">OpenAI-Compatible Base URL</label>
                      <input
                        type="url"
                        value={profile.baseUrl}
                        onChange={(e) => onUpdateProfile(profile.id, { baseUrl: e.target.value })}
                        placeholder="https://api.apiqik.com/v1"
                        className="w-full bg-[#0B0D11] border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500/60"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs text-slate-400">API Key (Stored locally in browser)</label>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          type={showKey ? 'text' : 'password'}
                          value={profile.apiKey}
                          onChange={(e) => onUpdateProfile(profile.id, { apiKey: e.target.value })}
                          placeholder="sk-..."
                          className="w-full bg-[#0B0D11] border border-white/[0.08] rounded-lg pl-3 pr-9 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500/60"
                        />
                        <button
                          type="button"
                          onClick={() => setShowKey((s) => !s)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                          title={showKey ? 'Hide key' : 'Show key'}
                        >
                          {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleFetchModels(profile)}
                        disabled={fetchingId === profile.id || !profile.baseUrl.trim()}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                      >
                        {fetchingId === profile.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                        Fetch Models
                      </button>
                    </div>
                  </div>

                  {/* Model Routing Selectors */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-white/[0.07]">
                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-400">Planner / Script &amp; Reference LLM</label>
                      <select
                        value={profile.selectedPlannerModel}
                        onChange={(e) => { const modelId = e.target.value; onUpdateProfile(profile.id, { selectedPlannerModel: modelId }); void testSelectedModel(profile, modelId); }}
                        className="w-full bg-[#0B0D11] border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-slate-100"
                      >
                        {profile.fetchedModels.length === 0 && (
                          <option value="">Fetch models or add manual ID</option>
                        )}
                        {profile.fetchedModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.id}
                          </option>
                        ))}
                      </select>
                      {modelTest[`${profile.id}:${profile.selectedPlannerModel}`] && <div className={`text-[10px] ${modelTest[`${profile.id}:${profile.selectedPlannerModel}`].state === 'ok' ? 'text-emerald-400' : modelTest[`${profile.id}:${profile.selectedPlannerModel}`].state === 'testing' ? 'text-amber-300' : 'text-rose-300'}`}>{modelTest[`${profile.id}:${profile.selectedPlannerModel}`].message}</div>}
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs text-slate-400">Visual / VFX Assist Model</label>
                      <select
                        value={profile.selectedMediaModel}
                        onChange={(e) => { const modelId = e.target.value; onUpdateProfile(profile.id, { selectedMediaModel: modelId }); void testSelectedModel(profile, modelId); }}
                        className="w-full bg-[#0B0D11] border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-slate-100"
                      >
                        {profile.fetchedModels.length === 0 && (
                          <option value="">Fetch models or add manual ID</option>
                        )}
                        {profile.fetchedModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.id}
                          </option>
                        ))}
                      </select>
                      {modelTest[`${profile.id}:${profile.selectedMediaModel}`] && <div className={`text-[10px] ${modelTest[`${profile.id}:${profile.selectedMediaModel}`].state === 'ok' ? 'text-emerald-400' : modelTest[`${profile.id}:${profile.selectedMediaModel}`].state === 'testing' ? 'text-amber-300' : 'text-rose-300'}`}>{modelTest[`${profile.id}:${profile.selectedMediaModel}`].message}</div>}
                    </div>
                  </div>

                  {/* Manual Model Override */}
                  <div className="space-y-1.5 pt-2">
                    <label className="text-xs text-slate-400">Manual Model ID Override</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={manualModelId}
                        onChange={(e) => setManualModelId(e.target.value)}
                        placeholder="e.g. gpt-4o, claude-3-7-sonnet, deepseek-chat"
                        className="flex-1 bg-[#0B0D11] border border-white/[0.08] rounded-lg px-3 py-2 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500/60"
                      />
                      <button
                        type="button"
                        onClick={handleAddManualModel}
                        disabled={!manualModelId.trim()}
                        className="px-3.5 py-2 rounded-lg bg-[#181C25] hover:bg-[#222836] border border-white/[0.08] text-xs font-medium text-slate-200 disabled:opacity-40 whitespace-nowrap"
                      >
                        Add Model ID
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
