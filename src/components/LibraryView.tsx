import React, { useState } from 'react';
import { BookOpen, Check, Copy, Plus, Search, Trash2 } from 'lucide-react';
import type { SavedIdea } from '../types';
import { filterIdeas } from '../utils/workspaceLogic';

interface LibraryViewProps {
  ideas: SavedIdea[];
  onCreateIdea: (data: { title: string; content: string; category: string; tags: string[] }) => Promise<void>;
  onDeleteIdea: (id: string) => Promise<void>;
}

const CATEGORIES = ['All', 'General', 'Engineering', 'Study', 'Writing'];

export const LibraryView: React.FC<LibraryViewProps> = ({
  ideas,
  onCreateIdea,
  onDeleteIdea,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('General');
  const [tagsText, setTagsText] = useState('');
  const [content, setContent] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const visibleIdeas = filterIdeas(ideas, searchQuery, categoryFilter);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    await onCreateIdea({ title: title.trim(), content: content.trim(), category, tags });
    setTitle('');
    setContent('');
    setTagsText('');
    setShowForm(false);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((p) => (p === id ? null : p)), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-white/[0.07]">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
            Ideas &amp; Notes Library
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Save AI insights, research summaries, code snippets, and personal study notes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-600 text-white hover:bg-sky-500 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showForm ? 'Cancel' : 'New Idea'}</span>
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11141E] p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Idea or note title"
              required
              aria-label="Idea title"
              className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171B26] px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              aria-label="Idea category"
              className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171B26] px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
            >
              {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <input
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="Comma-separated tags (e.g., python, research)"
            aria-label="Idea tags"
            className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171B26] px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500"
          />
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={4}
            required
            placeholder="Write your note, prompt template, or summary..."
            aria-label="Idea content"
            className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171B26] px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white dark:bg-white dark:text-slate-900"
            >
              Save to Library
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter saved ideas..."
            aria-label="Filter saved ideas"
            className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141722] pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500"
          />
        </div>

        <div className="flex items-center gap-1 bg-slate-200/70 dark:bg-white/[0.04] p-1 rounded-lg">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-white dark:bg-[#1D2230] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {visibleIdeas.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11141E] p-8 text-center">
          <BookOpen className="w-6 h-6 text-slate-400 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No saved ideas found
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Click &ldquo;Save Idea&rdquo; on any AI response or create a new note above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleIdeas.map((idea) => (
            <article
              key={idea.id}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11141E] p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {idea.title}
                  </h2>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopy(idea.id, idea.content)}
                      aria-label={`Copy idea '${idea.title}'`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white"
                    >
                      {copiedId === idea.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteIdea(idea.id)}
                      aria-label={`Delete idea '${idea.title}'`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>{idea.category}</span>
                  {idea.tags.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{idea.tags.join(', ')}</span>
                    </>
                  )}
                </div>
                <p className="mt-2.5 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {idea.content}
                </p>
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                Updated {new Date(idea.updatedAt).toLocaleDateString()}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
