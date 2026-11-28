import React from 'react';
import {
  CloudDownload,
  Menu,
  Moon,
  PanelLeftOpen,
  Plus,
  Redo2,
  Sun,
  Undo2,
} from 'lucide-react';
import type { AssistantMode, AuthUser } from '../types';
import { MubzLogo } from './MubzLogo';

interface TopBarProps {
  mode: AssistantMode;
  onChangeMode: (mode: AssistantMode) => void;
  onNewChat: () => void;
  onExportChat: () => void;
  canExport: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  onOpenMobileSidebar: () => void;
  user: AuthUser | null;
  onOpenAuth: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

const MODE_OPTIONS: Array<{ value: AssistantMode; label: string }> = [
  { value: 'search', label: 'MUBZ Search 4.0' },
  { value: 'reasoning', label: 'MUBZ Deep Reasoning' },
  { value: 'code', label: 'MUBZ Coding Assistant' },
  { value: 'image', label: 'MUBZ Image Discovery' },
  { value: 'text', label: 'MUBZ Text Studio' },
  { value: 'chat', label: 'MUBZ Standard Chat' },
];

export const TopBar: React.FC<TopBarProps> = ({
  mode,
  onChangeMode,
  onNewChat,
  onExportChat,
  canExport,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  sidebarCollapsed,
  onExpandSidebar,
  onOpenMobileSidebar,
  user,
  onOpenAuth,
  theme,
  onToggleTheme,
}) => {
  return (
    <header className="flex items-center justify-between gap-2 sm:gap-4 px-3 sm:px-6 py-3 sm:py-3.5 shrink-0">
      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Open navigation menu"
          className="lg:hidden p-1.5 sm:p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 shrink-0"
        >
          <Menu className="w-4 h-4" />
        </button>
        {sidebarCollapsed && (
          <button
            type="button"
            onClick={onExpandSidebar}
            aria-label="Expand sidebar"
            className="hidden lg:inline-flex p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        )}

        <div className="flex items-center gap-2 rounded-full bg-white/90 dark:bg-[#151822]/90 border border-slate-200 dark:border-white/[0.1] px-2.5 sm:px-3 py-1.5 min-w-0 shadow-xs">
          <span className="hidden sm:inline-flex shrink-0">
            <MubzLogo size="sm" />
          </span>
          <label htmlFor="mubz-mode-select" className="sr-only">
            Select MUBZ AI mode
          </label>
          <select
            id="mubz-mode-select"
            value={mode}
            onChange={(e) => onChangeMode(e.target.value as AssistantMode)}
            className="bg-transparent text-xs sm:text-[13px] font-medium text-slate-900 dark:text-slate-100 outline-none cursor-pointer pr-1 max-w-[125px] sm:max-w-none truncate"
          >
            {MODE_OPTIONS.map((opt) => (
              <option
                key={opt.value}
                value={opt.value}
                className="bg-white dark:bg-[#141722] text-slate-900 dark:text-slate-100"
              >
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        <div
          className="hidden sm:flex items-center rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white/80 dark:bg-[#151822]/85 p-0.5"
          role="group"
          aria-label="Checkpoint undo and redo"
        >
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo checkpoint (Back)"
            title="Undo checkpoint (Ctrl+Z)"
            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo checkpoint (Forward)"
            title="Redo checkpoint (Ctrl+Y)"
            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onNewChat}
          className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 whitespace-nowrap shrink-0 shadow-xs"
        >
          <span>New Chat</span>
          <Plus className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onExportChat}
          disabled={!canExport}
          className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-white/[0.1] bg-white/90 dark:bg-[#161923]/90 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap shrink-0"
        >
          <span>Export Chat</span>
          <CloudDownload className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="p-1.5 sm:p-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white/80 dark:bg-[#161923]/85 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={onOpenAuth}
          aria-label={user ? `Account: ${user.name}` : 'Open account sign in'}
          title={user ? `${user.name} (${user.email})` : 'Sign in or register'}
          className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border border-slate-300 dark:border-white/20 ring-2 ring-transparent hover:ring-sky-400/50 shrink-0"
        >
          <img
            src="/src/assets/images/avatar_mubz_user_1795584728017.jpg"
            alt={user ? user.name : 'Workspace user avatar'}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </button>
      </div>
    </header>
  );
};
