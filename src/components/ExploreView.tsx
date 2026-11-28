import React, { useState } from 'react';
import { ExternalLink, Globe, Image as ImageIcon, Loader2, PenLine, Search } from 'lucide-react';
import type { AssistantMode, DiscoveredImage } from '../types';
import { isSafeHttpUrl } from '../utils/workspaceLogic';

interface ExploreViewProps {
  onLaunchPrompt: (prompt: string, mode: AssistantMode) => void;
}

export const ExploreView: React.FC<ExploreViewProps> = ({ onLaunchPrompt }) => {
  const [imageQuery, setImageQuery] = useState('');
  const [images, setImages] = useState<DiscoveredImage[]>([]);
  const [searchingImages, setSearchingImages] = useState(false);
  const [imageNote, setImageNote] = useState<string | null>(null);

  const handleImageSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageQuery.trim()) return;
    setSearchingImages(true);
    setImageNote(null);
    try {
      const resp = await fetch(`/api/images/search?q=${encodeURIComponent(imageQuery.trim())}`);
      const data = (await resp.json()) as { images?: DiscoveredImage[] };
      const list = data.images ?? [];
      setImages(list);
      if (list.length === 0) {
        setImageNote('No verified Wikimedia/Wikipedia images were found for that query.');
      }
    } catch {
      setImageNote('Could not reach image discovery service.');
    } finally {
      setSearchingImages(false);
    }
  };

  const knowledgeTopics = [
    {
      title: 'Who is Virat Kohli?',
      subtitle: 'Biography, cricket records, teams, career stats, and verified photos',
      mode: 'search' as AssistantMode,
    },
    {
      title: 'How does Artificial Intelligence work?',
      subtitle: 'Machine learning, deep learning, transformers, and real-world uses',
      mode: 'search' as AssistantMode,
    },
    {
      title: 'James Webb Space Telescope latest findings',
      subtitle: 'Web-grounded astronomy discoveries and verified source links',
      mode: 'search' as AssistantMode,
    },
    {
      title: 'Compare Python FastAPI vs Node.js Express',
      subtitle: 'Architecture trade-offs for beginner full-stack developers',
      mode: 'reasoning' as AssistantMode,
    },
  ];

  const textStudioPresets = [
    {
      label: 'Write an Article',
      prompt: 'Write a structured, beginner-friendly article explaining how REST APIs work.',
    },
    {
      label: 'Fix Grammar & Clarity',
      prompt: 'Correct the grammar and improve clarity for this paragraph:\n\n"The code was running slow because database query was inside for loop and we did not use index."',
    },
    {
      label: 'Summarize Concept',
      prompt: 'Summarize how Git branching and pull requests work in 5 clear bullet points.',
    },
    {
      label: 'Translate to Spanish',
      prompt: 'Translate the following welcome message naturally into Spanish and French:\n\n"Welcome to MUBZ AI, your intelligent workspace for search, coding, and writing."',
    },
  ];

  return (
    <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-6 space-y-8">
      {/* Knowledge Discovery */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-sky-500" />
          <h1 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Knowledge &amp; People Discovery
          </h1>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {knowledgeTopics.map((item) => (
            <button
              key={item.title}
              type="button"
              onClick={() => onLaunchPrompt(item.title, item.mode)}
              className="text-left rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11141E] p-4 hover:border-sky-500/50 transition-colors"
            >
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {item.title}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {item.subtitle}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Text Assistant Studio */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <PenLine className="w-4 h-4 text-amber-500" />
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Text Assistant Studio
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {textStudioPresets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => onLaunchPrompt(preset.prompt, 'text')}
              className="text-left rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11141E] p-3.5 hover:border-amber-500/50 transition-colors"
            >
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                {preset.label}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                {preset.prompt}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Direct Verified Image Discovery */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-violet-500" />
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Verified Image Discovery
          </h2>
        </div>

        <form onSubmit={handleImageSearch} className="flex gap-2 max-w-xl">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={imageQuery}
              onChange={(e) => setImageQuery(e.target.value)}
              placeholder="Search verified Wikipedia & Wikimedia photos (e.g., Virat Kohli, Eiffel Tower)..."
              aria-label="Search verified images"
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141722] pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500"
            />
          </div>
          <button
            type="submit"
            disabled={searchingImages}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-40 whitespace-nowrap"
          >
            {searchingImages ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
            <span>Search Images</span>
          </button>
        </form>

        {imageNote && <p className="text-xs text-slate-500 dark:text-slate-400">{imageNote}</p>}

        {images.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            {images.map((img, i) => (
              <a
                key={i}
                href={isSafeHttpUrl(img.sourceUrl) ? img.sourceUrl : '#'}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11141E] hover:border-sky-500/50 transition-colors"
              >
                <div className="aspect-[4/3] bg-slate-200 dark:bg-slate-900">
                  <img
                    src={img.thumbnailUrl}
                    alt={img.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-2.5 text-[11px]">
                  <div className="font-medium text-slate-900 dark:text-white truncate">{img.title}</div>
                  <div className="mt-0.5 text-slate-500 flex items-center justify-between">
                    <span className="truncate">{img.sourceName}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </div>
                </div>
              </a>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
