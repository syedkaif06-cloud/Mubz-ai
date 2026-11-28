import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Brain,
  Code2,
  Globe,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  PenLine,
  Search,
  X,
} from 'lucide-react';
import type { AssistantMode } from '../types';

interface ComposerProps {
  value: string;
  onChange: (val: string) => void;
  mode: AssistantMode;
  onChangeMode: (mode: AssistantMode) => void;
  onSubmit: (attachment?: { name: string; content: string }, directPrompt?: string) => void;
  isLoading: boolean;
  onOpenDeveloper?: () => void;
}

export const Composer: React.FC<ComposerProps> = ({
  value,
  onChange,
  mode,
  onChangeMode,
  onSubmit,
  isLoading,
  onOpenDeveloper,
}) => {
  const [attachment, setAttachment] = useState<{ name: string; content: string } | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const trimmed = value.trim();
    if (
      (mode !== 'search' && mode !== 'image') ||
      trimmed.length < 2 ||
      trimmed.length > 80 ||
      trimmed.includes('\n') ||
      isLoading
    ) {
      setSuggestions([]);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const resp = await fetch(`/api/search/suggest?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as { suggestions?: string[] };
        if (Array.isArray(data.suggestions)) {
          setSuggestions(
            data.suggestions.filter((s) => s.toLowerCase() !== trimmed.toLowerCase())
          );
        }
      } catch {
        // Ignore aborted/transient autocomplete
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value, mode, isLoading]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 150_000) {
      setVoiceError('Please upload a text or code file under 150 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setAttachment({ name: file.name, content });
      setVoiceError(null);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const toggleVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceError('Voice input is not supported in this browser.');
      return;
    }

    setVoiceError(null);
    const recognition = new Recognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    setIsListening(true);

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        onChange(value ? `${value} ${transcript}` : transcript);
      }
    };
    recognition.onerror = () => {
      setIsListening(false);
      setVoiceError('Could not capture voice audio.');
    };
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  const handleSend = () => {
    if ((!value.trim() && !attachment) || isLoading) return;
    setSuggestions([]);
    onSubmit(attachment ?? undefined);
    setAttachment(null);
  };

  const modeButtons: Array<{ id: AssistantMode; label: string; icon: React.ReactNode }> = [
    { id: 'search', label: 'Web Search', icon: <Globe className="w-3.5 h-3.5" /> },
    { id: 'reasoning', label: 'Reasoning', icon: <Brain className="w-3.5 h-3.5" /> },
    { id: 'code', label: 'Code Lab', icon: <Code2 className="w-3.5 h-3.5" /> },
    { id: 'image', label: 'Images', icon: <ImageIcon className="w-3.5 h-3.5" /> },
    { id: 'text', label: 'Text Studio', icon: <PenLine className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="w-full max-w-4xl mx-auto px-3 sm:px-4 pb-3 sm:pb-5">
      {suggestions.length > 0 && (
        <div
          aria-label="Search suggestions"
          className="mb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
        >
          {suggestions.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setSuggestions([]);
                onChange('');
                onSubmit(undefined, item);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs bg-white/90 dark:bg-[#141722]/95 border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 hover:text-sky-600 dark:hover:text-sky-300 whitespace-nowrap shrink-0 shadow-xs"
            >
              <Search className="w-3 h-3 text-sky-500 shrink-0" />
              <span>{item}</span>
            </button>
          ))}
        </div>
      )}

      <div className="rounded-2xl bg-white dark:bg-[#0D0F16]/95 border border-slate-200 dark:border-white/[0.1] shadow-sm dark:shadow-[0_20px_50px_rgba(0,0,0,0.6)] p-3 sm:p-4">
        {attachment && (
          <div className="mb-2 inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 text-xs text-slate-700 dark:text-slate-200">
            <Paperclip className="w-3.5 h-3.5 text-sky-500" />
            <span className="truncate max-w-[220px]">{attachment.name}</span>
            <button
              type="button"
              onClick={() => setAttachment(null)}
              aria-label={`Remove attachment ${attachment.name}`}
              className="text-slate-400 hover:text-rose-500"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <label htmlFor="mubz-main-prompt" className="sr-only">
          Ask MUBZ AI or search the web
        </label>
        <div className="flex items-start gap-2.5">
          <Globe
            aria-hidden="true"
            className="w-4 h-4 text-slate-400 dark:text-slate-400 mt-1 shrink-0"
          />
          <textarea
            id="mubz-main-prompt"
            rows={2}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Initiate a query or send a command to MUBZ AI..."
            className="w-full resize-none bg-transparent text-sm sm:text-[15px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none leading-relaxed min-h-[54px]"
          />
        </div>

        {voiceError && (
          <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">{voiceError}</p>
        )}

        <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 min-w-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.py,.js,.ts,.tsx,.jsx,.java,.c,.cpp,.html,.css,.json,.csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach code or text file"
              title="Attach code or text file"
              className="p-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 shrink-0"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            {modeButtons.map((btn) => {
              const active = mode === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => onChangeMode(btn.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-sky-500/12 border-sky-500/45 text-sky-700 dark:text-sky-300'
                      : 'bg-slate-50 dark:bg-white/[0.04] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/[0.08]'
                  }`}
                >
                  {btn.icon}
                  <span>{btn.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleVoiceInput}
              aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
              title={isListening ? 'Listening...' : 'Voice input'}
              className={`p-2 rounded-xl border ${
                isListening
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-500'
                  : 'bg-indigo-500/15 border-indigo-400/25 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/25'
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleSend}
              disabled={isLoading || (!value.trim() && !attachment)}
              aria-label="Send message"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#3B6EF5] text-white hover:bg-[#2E5CE0] disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap shrink-0"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowUp className="w-4 h-4" />
              )}
              <span>{isLoading ? 'Thinking' : 'Ask'}</span>
            </button>
          </div>
        </div>
      </div>

      {onOpenDeveloper && (
        <div className="mt-2 flex justify-center">
          <button
            type="button"
            onClick={onOpenDeveloper}
            className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-300 transition-colors"
          >
            MUBZ AI · Developed by <span className="font-medium text-slate-700 dark:text-slate-200">Syed Mohammad Kaif</span>
          </button>
        </div>
      )}
    </div>
  );
};
