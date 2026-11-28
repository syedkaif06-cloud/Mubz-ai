import React from 'react';
import { Code2, Image as ImageIcon, Languages, Sparkles } from 'lucide-react';
import type { AssistantMode } from '../types';
import { MubzLogo } from './MubzLogo';

interface HomeHeroProps {
  userName?: string;
  onQuickPrompt: (prompt: string, mode: AssistantMode) => void;
  onOpenCodeLab: () => void;
}

export const HomeHero: React.FC<HomeHeroProps> = ({
  userName,
  onQuickPrompt,
  onOpenCodeLab,
}) => {
  const cards = [
    {
      title: 'MUBZ Search 4.0',
      description: 'Searches live web sources with verified citations and summaries.',
      icon: <Sparkles className="w-4 h-4 text-emerald-500 dark:text-emerald-300" />,
      tint:
        'bg-gradient-to-br from-emerald-500/[0.12] via-white to-white dark:from-[#213B32]/85 dark:via-[#141820] dark:to-[#101219] border-emerald-500/30 dark:border-emerald-400/35',
      action: () => onQuickPrompt('Who is Virat Kohli?', 'search'),
    },
    {
      title: 'Multi-language Support',
      description: 'Communicates fluently across languages with markdown and tables.',
      icon: <Languages className="w-4 h-4 text-sky-500 dark:text-slate-300" />,
      tint:
        'bg-gradient-to-br from-sky-500/[0.08] via-white to-white dark:from-[#212938]/80 dark:via-[#13161F] dark:to-[#101218] border-slate-200 dark:border-white/[0.12]',
      action: () =>
        onQuickPrompt(
          'Summarize the key differences between SQLite and PostgreSQL for a beginner developer.',
          'text'
        ),
    },
    {
      title: 'Image Discovery',
      description: 'Finds verified topic imagery with source attribution and links.',
      icon: <ImageIcon className="w-4 h-4 text-violet-500 dark:text-violet-300" />,
      tint:
        'bg-gradient-to-br from-violet-500/[0.09] via-white to-white dark:from-[#29223B]/80 dark:via-[#141520] dark:to-[#101218] border-slate-200 dark:border-violet-400/20',
      action: () => onQuickPrompt('James Webb Space Telescope discoveries', 'image'),
    },
    {
      title: 'Code Snippets & Lab',
      description: 'Detects syntax or logic errors and explains fixes line by line.',
      icon: <Code2 className="w-4 h-4 text-amber-500 dark:text-amber-300" />,
      tint:
        'bg-gradient-to-br from-amber-500/[0.09] via-white to-white dark:from-[#362A1F]/80 dark:via-[#16151C] dark:to-[#101218] border-slate-200 dark:border-amber-400/20',
      action: onOpenCodeLab,
    },
  ];

  return (
    <div className="flex flex-col items-center justify-center text-center px-4 pt-4 sm:pt-6 pb-4 max-w-5xl mx-auto w-full">
      <div className="relative mb-5">
        <div
          aria-hidden="true"
          className="absolute -inset-4 rounded-full bg-sky-400/20 dark:bg-sky-400/25 blur-xl pointer-events-none"
        />
        <div className="relative">
          <MubzLogo size="lg" />
        </div>
      </div>

      <h1 className="font-display text-2xl sm:text-[34px] font-semibold tracking-tight text-slate-900 dark:text-white text-balance leading-tight">
        <span className="text-sky-600 dark:text-[#2CB1FF]">
          Welcome to MUBZ AI
        </span>
        {userName ? ` ${userName.split(' ')[0]}` : ''}
      </h1>
      <p className="mt-1.5 font-display text-lg sm:text-2xl font-semibold text-slate-800 dark:text-white text-balance">
        How Can I Assist You Today?
      </p>

      <div className="mt-7 sm:mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 w-full text-left">
        {cards.map((card) => (
          <button
            key={card.title}
            type="button"
            onClick={card.action}
            className={`${card.tint} group rounded-2xl border p-4 transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-blue-500 flex flex-col justify-between min-h-[118px] shadow-xs dark:shadow-[0_12px_28px_rgba(0,0,0,0.35)]`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                {card.title}
              </span>
              <span className="shrink-0 opacity-85 group-hover:opacity-100">{card.icon}</span>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {card.description}
            </p>
          </button>
        ))}
      </div>
    </div>
  );
};
