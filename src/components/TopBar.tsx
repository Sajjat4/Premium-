import React, { useState } from 'react';
import { Download, Film, FileJson, RotateCcw } from 'lucide-react';
import type { StudioTab } from '../types/studio';

interface TopBarProps {
  projectTitle: string;
  onRenameProject: (title: string) => void;
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
  opusCount: number;
  activeModelLabel: string;
  onOpenExport: () => void;
  onResetProject: () => void;
  onImportProjectJson: (file: File) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  projectTitle,
  onRenameProject,
  activeTab,
  onSelectTab,
  opusCount,
  activeModelLabel,
  onOpenExport,
  onResetProject,
  onImportProjectJson,
}) => {
  const [editingTitle, setEditingTitle] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const tabs: Array<{ id: StudioTab; label: string }> = [
    { id: 'studio', label: 'Studio' },
    { id: 'library', label: `Opus Library (${opusCount})` },
    { id: 'models', label: 'API & Models' },
    { id: 'guide', label: 'Setup Guide' },
  ];

  return (
    <header className="studio-topbar h-14 shrink-0 border-b border-white/[0.08] bg-[#12151C]/90 backdrop-blur-md px-5 flex items-center justify-between gap-8">
      {/* Zone 1: Brand + Project Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
          <span className="w-7 h-7 rounded-md bg-blue-600 flex items-center justify-center text-white">
            <Film className="w-4 h-4" />
          </span>
          <span className="font-display font-bold text-base tracking-tight text-white whitespace-nowrap shrink-0">
            Kineo Studio
          </span>
        </div>
        <span className="text-slate-600 shrink-0" aria-hidden="true">/</span>
        {editingTitle ? (
          <input
            autoFocus
            value={projectTitle}
            onChange={(e) => onRenameProject(e.target.value)}
            onBlur={() => setEditingTitle(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') setEditingTitle(false);
            }}
            className="bg-[#0B0D11] border border-blue-500/60 rounded px-2 py-1 text-sm text-slate-100 focus:outline-none w-52"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditingTitle(true)}
            title="Click to rename project"
            className="text-sm text-slate-300 hover:text-white truncate max-w-[220px] text-left transition-colors"
          >
            {projectTitle}
          </button>
        )}
      </div>

      {/* Zone 2: Primary Navigation Tabs */}
      <nav className="flex items-center gap-1 bg-[#0B0D11] p-1 rounded-lg border border-white/[0.06] shrink-0">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#1D222D] text-white border border-white/[0.08]'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Active Model + Primary Export Action */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={() => onSelectTab('models')}
          className="hidden xl:flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 px-2.5 py-1.5 rounded-md border border-white/[0.07] bg-[#0B0D11]/60 transition-colors whitespace-nowrap shrink-0 max-w-[190px]"
          title="Configure AI provider & model"
        >
          <span className="truncate">{activeModelLabel}</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImportProjectJson(file);
            e.target.value = '';
          }}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
          title="Import Project JSON"
        >
          <FileJson className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onResetProject}
          className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
          title="Reset to starter sequence"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Export Video
        </button>
      </div>
    </header>
  );
};
