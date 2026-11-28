import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Code2,
  Compass,
  FolderOpen,
  GitBranch,
  Home,
  LayoutGrid,
  LogOut,
  Pencil,
  Pin,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { ActiveTab, AuthUser, Conversation } from '../types';
import { filterAndSortConversations } from '../utils/workspaceLogic';
import { FOUNDER_PROFILE } from '../data/founderProfile';
import { MubzLogo } from './MubzLogo';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onTogglePinConversation: (id: string, nextPinned: boolean) => void;
  onChangeFolderConversation: (id: string, folder: string) => void;
  onDeleteConversation: (id: string) => void;
  user: AuthUser | null;
  onOpenAuth: () => void;
  onOpenDeveloper: () => void;
  onLogout: () => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const FOLDERS = ['All', 'Research', 'Coding', 'General'];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  conversations,
  activeConversationId,
  onSelectConversation,
  onRenameConversation,
  onTogglePinConversation,
  onChangeFolderConversation,
  onDeleteConversation,
  user,
  onOpenAuth,
  onOpenDeveloper,
  onLogout,
  isCollapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState('All');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const filtered = filterAndSortConversations(conversations, searchQuery, folderFilter);
  const pinnedList = filtered.filter((c) => c.isPinned);
  const recentList = filtered.filter((c) => !c.isPinned);

  const startRename = (conv: Conversation) => {
    setEditingId(conv.id);
    setEditTitle(conv.title);
  };

  const commitRename = (id: string) => {
    if (editTitle.trim()) {
      onRenameConversation(id, editTitle.trim());
    }
    setEditingId(null);
  };

  const navItems: Array<{ id: ActiveTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" /> },
    { id: 'explore', label: 'Explore', icon: <Compass className="w-4 h-4" /> },
    { id: 'library', label: 'Library', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'codelab', label: 'Code Lab', icon: <Code2 className="w-4 h-4" /> },
    { id: 'versions', label: 'Versions', icon: <GitBranch className="w-4 h-4" /> },
  ];

  const renderConversationRow = (conv: Conversation) => {
    const isActive = activeConversationId === conv.id && activeTab === 'home';
    return (
      <div
        key={conv.id}
        className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 text-sm ${
          isActive
            ? 'bg-white border-sky-500/40 text-slate-900 dark:bg-white/[0.08] dark:border-white/[0.14] dark:text-white shadow-xs'
            : 'bg-white/70 border-slate-200/80 text-slate-600 hover:bg-white hover:text-slate-900 dark:bg-[#141720]/85 dark:border-white/[0.06] dark:text-slate-300 dark:hover:bg-[#1A1E2A] dark:hover:text-white'
        }`}
      >
        {editingId === conv.id ? (
          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            onBlur={() => commitRename(conv.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename(conv.id);
              if (e.key === 'Escape') setEditingId(null);
            }}
            autoFocus
            aria-label={`Rename conversation ${conv.title}`}
            className="w-full bg-white dark:bg-slate-900 border border-blue-500 rounded px-2 py-0.5 text-xs text-slate-900 dark:text-white outline-none"
          />
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                onSelectConversation(conv.id);
                onCloseMobile();
              }}
              className="flex-1 min-w-0 text-left flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-blue-500 rounded"
            >
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
              <span className="truncate text-[12.5px] font-medium">{conv.title}</span>
            </button>
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 shrink-0">
              <button
                type="button"
                onClick={() => onTogglePinConversation(conv.id, !conv.isPinned)}
                aria-label={`${conv.isPinned ? 'Unpin' : 'Pin'} '${conv.title}'`}
                title={conv.isPinned ? 'Unpin' : 'Pin'}
                className={`p-1 rounded hover:bg-slate-200 dark:hover:bg-white/10 ${
                  conv.isPinned ? 'text-sky-500 dark:text-sky-400' : 'text-slate-400'
                }`}
              >
                <Pin className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextIdx = (FOLDERS.indexOf(conv.folder) + 1) % FOLDERS.length;
                  const nextFolder = FOLDERS[nextIdx] === 'All' ? 'Research' : FOLDERS[nextIdx];
                  onChangeFolderConversation(conv.id, nextFolder);
                }}
                aria-label={`Move '${conv.title}' to next folder (current: ${conv.folder})`}
                title={`Folder: ${conv.folder} (click to cycle)`}
                className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10"
              >
                <FolderOpen className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => startRename(conv)}
                aria-label={`Rename '${conv.title}'`}
                title="Rename"
                className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/10"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteConversation(conv.id)}
                aria-label={`Delete '${conv.title}'`}
                title="Delete"
                className="p-1 rounded text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  if (isCollapsed && !mobileOpen) {
    return null;
  }

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        aria-label="Workspace sidebar"
        className={`${
          mobileOpen ? 'fixed inset-y-0 left-0 z-50 flex' : 'hidden lg:flex'
        } w-[268px] shrink-0 flex-col bg-slate-100 dark:bg-[#0F1118] border-r border-slate-200 dark:border-white/[0.07] h-full select-none`}
      >
        {/* Brand Row */}
        <div className="flex items-center justify-between px-4 pt-4 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <MubzLogo size="sm" />
            <span className="font-display font-semibold text-base tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
              MUBZ AI
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/[0.06]"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="px-3 pb-3">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search conversation history"
              className="w-full rounded-xl bg-white dark:bg-[#171A24] border border-slate-200 dark:border-white/[0.08] pl-8 pr-8 py-2 text-xs text-slate-900 dark:text-slate-200 placeholder:text-slate-400 focus:border-blue-500 outline-none"
            />
            <span
              className="absolute right-2.5 text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.07] text-slate-500 dark:text-slate-400 pointer-events-none"
              aria-hidden="true"
            >
              /
            </span>
          </div>
        </div>

        {/* Primary Nav */}
        <nav aria-label="Main views" className="px-3 space-y-1 pb-3">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-white/[0.06] text-slate-900 dark:text-white border border-slate-200 dark:border-white/[0.12] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-white/[0.04] border border-transparent'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Folder Filter Bar */}
        <div className="px-3 pt-1 pb-2">
          <div className="flex items-center gap-1 bg-slate-200/60 dark:bg-white/[0.04] p-1 rounded-xl">
            {FOLDERS.map((folder) => (
              <button
                key={folder}
                type="button"
                onClick={() => setFolderFilter(folder)}
                className={`flex-1 py-1 px-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap ${
                  folderFilter === folder
                    ? 'bg-white dark:bg-[#1E2331] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {folder}
              </button>
            ))}
          </div>
        </div>

        {/* Chat History List */}
        <div className="flex-1 overflow-y-auto px-3 py-1 space-y-3">
          {pinnedList.length > 0 && (
            <div>
              <div className="px-1.5 pb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Pinned
              </div>
              <div className="space-y-1.5">{pinnedList.map(renderConversationRow)}</div>
            </div>
          )}

          <div>
            <div className="px-1.5 pb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              Today
            </div>
            {recentList.length === 0 && pinnedList.length === 0 ? (
              <p className="px-2 py-4 text-xs text-slate-500 dark:text-slate-500">
                No conversations match your filter.
              </p>
            ) : (
              <div className="space-y-1.5">{recentList.map(renderConversationRow)}</div>
            )}
          </div>
        </div>

        {/* Bottom Glassmorphic Workspace Account Card matching screenshot */}
        <div className="p-3">
          <div className="rounded-2xl bg-gradient-to-b from-white to-slate-50 dark:from-[#1D2231] dark:to-[#12151E] border border-slate-200 dark:border-white/[0.1] p-4 text-center shadow-sm dark:shadow-[0_14px_30px_rgba(0,0,0,0.45)]">
            <div className="mx-auto mb-2.5 w-9 h-9 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 flex items-center justify-center shadow-xs">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {user ? user.name : 'Sync Your Workspace'}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {user
                ? user.email
                : 'Sign in to save your search history, code snapshots, and ideas across sessions.'}
            </p>
            {user ? (
              <button
                type="button"
                onClick={onLogout}
                className="mt-3 w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/10"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="mt-3 w-full py-2 px-3 rounded-xl text-xs font-semibold bg-[#3B6EF5] hover:bg-[#2E5CE0] text-white shadow-[0_6px_18px_rgba(59,110,245,0.35)]"
              >
                Sign In / Register
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onOpenDeveloper();
              onCloseMobile();
            }}
            className="mt-2.5 w-full flex items-center justify-center gap-2 py-1.5 px-2.5 rounded-xl text-[11px] text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-300 hover:bg-slate-200/50 dark:hover:bg-white/[0.04] transition-colors"
          >
            <img
              src={FOUNDER_PROFILE.primaryAvatar}
              alt={FOUNDER_PROFILE.name}
              className="w-5 h-5 rounded-full object-cover border border-sky-500/40 shrink-0"
            />
            <span className="truncate">Founder: {FOUNDER_PROFILE.name}</span>
          </button>
        </div>
      </aside>
    </>
  );
};
