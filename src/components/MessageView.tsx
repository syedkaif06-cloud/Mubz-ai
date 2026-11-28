import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  BookmarkPlus,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  RefreshCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AssistantMode, ChatMessage, CodeAnalysisResult } from '../types';
import { isSafeAssetUrl, isSafeHttpUrl } from '../utils/workspaceLogic';

interface MessageViewProps {
  messages: ChatMessage[];
  isLoading: boolean;
  streamingMessageId?: string | null;
  onFollowUp: (prompt: string, mode?: AssistantMode) => void;
  onRegenerate: () => void;
  onSaveIdea: (msg: ChatMessage) => void;
  onSendCodeToLab: (code: string, language: string) => void;
}

const MODE_LABELS: Record<AssistantMode, string> = {
  search: 'Web-Grounded Search',
  chat: 'Conversational Assistant',
  reasoning: 'Deep Reasoning',
  code: 'AI Coding Analysis',
  text: 'Text Studio',
  image: 'Visual Discovery',
};

export const MessageView: React.FC<MessageViewProps> = ({
  messages,
  isLoading,
  streamingMessageId,
  onFollowUp,
  onRegenerate,
  onSaveIdea,
  onSendCodeToLab,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const toggleSpeak = (id: string, text: string) => {
    if (!('speechSynthesis' in window)) return;
    if (speakingId === id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.replace(/[#`*]/g, ''));
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(id);
    window.speechSynthesis.speak(utterance);
  };

  const renderCodeAnalysis = (msgId: string, analysis: CodeAnalysisResult) => (
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-white/10">
        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <Code2 className="w-4 h-4 text-sky-500" />
          <span className="font-semibold text-slate-900 dark:text-white">
            Detected Language: {analysis.language}
          </span>
        </div>
        {analysis.correctedCode && (
          <button
            type="button"
            onClick={() => onSendCodeToLab(analysis.correctedCode, analysis.language)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-sky-600 text-white hover:bg-sky-500 transition-colors whitespace-nowrap"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Open in Code Lab</span>
          </button>
        )}
      </div>

      {analysis.syntaxErrors.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold text-rose-600 dark:text-rose-400 mb-2">
            Syntax Errors Found
          </h4>
          <ul className="space-y-1.5">
            {analysis.syntaxErrors.map((err, idx) => (
              <li
                key={idx}
                className="text-xs rounded-lg bg-rose-500/[0.06] border border-rose-500/20 px-3 py-2 text-slate-700 dark:text-slate-200"
              >
                {err.line ? <span className="font-mono font-semibold mr-1.5">Line {err.line}:</span> : null}
                <span>{err.issue}</span>
                {err.fix && (
                  <span className="block mt-1 text-slate-600 dark:text-slate-400">
                    Fix: {err.fix}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {analysis.logicalErrors.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold text-amber-600 dark:text-amber-400 mb-2">
            Logical Issues
          </h4>
          <ul className="space-y-1.5">
            {analysis.logicalErrors.map((err, idx) => (
              <li
                key={idx}
                className="text-xs rounded-lg bg-amber-500/[0.06] border border-amber-500/20 px-3 py-2 text-slate-700 dark:text-slate-200"
              >
                <span>{err.issue}</span>
                {err.fix && (
                  <span className="block mt-1 text-slate-600 dark:text-slate-400">
                    Fix: {err.fix}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {analysis.correctedCode && (
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <h4 className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Corrected Code
            </h4>
            <button
              type="button"
              onClick={() => copyText(`${msgId}-code`, analysis.correctedCode)}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              {copiedId === `${msgId}-code` ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Code</span>
                </>
              )}
            </button>
          </div>
          <pre className="rounded-xl bg-slate-950 text-slate-100 p-3.5 text-xs font-mono overflow-x-auto border border-slate-800">
            <code>{analysis.correctedCode}</code>
          </pre>
        </div>
      )}

      {analysis.lineByLineExplanation.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Line-by-Line Explanation
          </h4>
          <div className="divide-y divide-slate-200 dark:divide-white/[0.07] rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
            {analysis.lineByLineExplanation.map((row, idx) => (
              <div key={idx} className="px-3 py-2 text-xs flex flex-col sm:flex-row sm:gap-4 bg-white/50 dark:bg-white/[0.02]">
                <span className="font-mono font-medium text-sky-600 dark:text-sky-400 shrink-0 min-w-[84px]">
                  {row.lines}
                </span>
                <span className="text-slate-700 dark:text-slate-300">{row.explanation}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {analysis.performanceImprovements.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
            Performance &amp; Quality Improvements
          </h4>
          <ul className="list-disc pl-5 space-y-1 text-xs text-slate-700 dark:text-slate-300">
            {analysis.performanceImprovements.map((tip, idx) => (
              <li key={idx}>{tip}</li>
            ))}
          </ul>
        </div>
      )}

      {analysis.expectedOutput && (
        <div>
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1.5">
            Expected Output
          </h4>
          <pre className="rounded-lg bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/10 p-3 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto">
            {analysis.expectedOutput}
          </pre>
        </div>
      )}
    </div>
  );

  const lastAssistantIdx = [...messages]
    .reverse()
    .findIndex((m) => m.role === 'assistant');
  const lastAssistantId =
    lastAssistantIdx >= 0 ? messages[messages.length - 1 - lastAssistantIdx].id : null;

  return (
    <div className="max-w-4xl mx-auto w-full px-4 py-6 space-y-6">
      {messages.map((msg) => {
        if (msg.role === 'user') {
          return (
            <div key={msg.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl bg-sky-600 text-white px-4 py-3 text-sm leading-relaxed shadow-xs">
                {msg.attachmentName && (
                  <div className="mb-1.5 text-[11px] text-sky-100 font-mono">
                    Attached: {msg.attachmentName}
                  </div>
                )}
                <p className="whitespace-pre-wrap">{msg.content}</p>
              </div>
            </div>
          );
        }

        const isStreamingThis = streamingMessageId === msg.id;
        return (
          <article
            key={msg.id}
            data-streaming={isStreamingThis ? 'true' : undefined}
            className="rounded-2xl bg-white dark:bg-[#11141E] border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 shadow-xs"
          >
            {/* Clean unboxed metadata row */}
            <div className="flex items-center justify-between gap-2 pb-3 mb-4 border-b border-slate-100 dark:border-white/[0.06] text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">MUBZ AI</span>
                <span aria-hidden="true">·</span>
                <span>{MODE_LABELS[msg.mode] || 'Assistant'}</span>
                {isStreamingThis && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-sky-600 dark:text-sky-400 font-medium">Streaming...</span>
                  </>
                )}
                {msg.sources && msg.sources.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{msg.sources.length} verified web sources</span>
                  </>
                )}
              </div>
              <time dateTime={msg.createdAt} className="tabular-nums">
                {new Date(msg.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </time>
            </div>

            {/* Structured Knowledge Card (e.g., Biography / Entity Overview) */}
            {msg.knowledgeCard && (
              <div className="mb-5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 p-4">
                <div className="text-base font-display font-semibold text-slate-900 dark:text-white">
                  {msg.knowledgeCard.title}
                </div>
                {msg.knowledgeCard.subtitle && (
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {msg.knowledgeCard.subtitle}
                  </div>
                )}
                {msg.knowledgeCard.summary && (
                  <p className="mt-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {msg.knowledgeCard.summary}
                  </p>
                )}
                {msg.knowledgeCard.facts && msg.knowledgeCard.facts.length > 0 && (
                  <dl className="mt-3 pt-3 border-t border-slate-200 dark:border-white/[0.07] grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {msg.knowledgeCard.facts.map((fact, idx) => (
                      <div key={idx} className="flex flex-col">
                        <dt className="text-slate-500 dark:text-slate-400">{fact.label}</dt>
                        <dd className="font-medium text-slate-900 dark:text-slate-100">
                          {fact.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )}

            {/* Verified Image Discovery Grid */}
            {msg.images && msg.images.length > 0 && (
              <div className="mb-5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2.5">
                  <ImageIcon className="w-3.5 h-3.5 text-sky-500" />
                  <span>Verified Visual Results ({msg.images.length})</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {msg.images.map((img, idx) => {
                    const safeHref = isSafeAssetUrl(img.sourceUrl) ? img.sourceUrl : '#';
                    const broken = failedImages[img.thumbnailUrl];
                    return (
                      <a
                        key={idx}
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] hover:border-sky-500/50 transition-colors flex flex-col"
                      >
                        <div className="aspect-[4/3] w-full bg-slate-200 dark:bg-slate-900 overflow-hidden flex items-center justify-center">
                          {broken ? (
                            <div className="flex flex-col items-center justify-center p-3 text-center text-slate-500">
                              <ImageIcon className="w-6 h-6 mb-1 opacity-60" />
                              <span className="text-[11px] line-clamp-2">{img.title}</span>
                            </div>
                          ) : (
                            <img
                              src={img.thumbnailUrl}
                              alt={img.title}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedImages((prev) => ({
                                  ...prev,
                                  [img.thumbnailUrl]: true,
                                }))
                              }
                              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                            />
                          )}
                        </div>
                        <div className="p-2.5 text-[11px]">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {img.title}
                          </div>
                          <div className="mt-0.5 text-slate-500 dark:text-slate-400 flex items-center justify-between gap-1">
                            <span className="truncate">{img.sourceName}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </div>
                        </div>
                      </a>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Main Markdown Content */}
            <div className="space-y-3 text-sm sm:text-[15px] leading-relaxed text-slate-800 dark:text-slate-200">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  h1: ({ children }) => (
                    <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-white mt-4 mb-2">
                      {children}
                    </h1>
                  ),
                  h2: ({ children }) => (
                    <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white mt-4 mb-2">
                      {children}
                    </h2>
                  ),
                  h3: ({ children }) => (
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mt-3 mb-1.5">
                      {children}
                    </h3>
                  ),
                  p: ({ children }) => <p className="leading-relaxed">{children}</p>,
                  ul: ({ children }) => (
                    <ul className="list-disc pl-5 space-y-1.5 marker:text-sky-500">{children}</ul>
                  ),
                  ol: ({ children }) => (
                    <ol className="list-decimal pl-5 space-y-1.5 marker:text-sky-500">{children}</ol>
                  ),
                  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                  strong: ({ children }) => (
                    <strong className="font-semibold text-slate-900 dark:text-white">{children}</strong>
                  ),
                  blockquote: ({ children }) => (
                    <blockquote className="rounded-lg bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 px-4 py-2.5 text-slate-700 dark:text-slate-300">
                      {children}
                    </blockquote>
                  ),
                  table: ({ children }) => (
                    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10 my-3">
                      <table className="w-full text-left text-xs border-collapse">{children}</table>
                    </div>
                  ),
                  thead: ({ children }) => (
                    <thead className="bg-slate-100 dark:bg-white/[0.06] text-slate-900 dark:text-white">
                      {children}
                    </thead>
                  ),
                  th: ({ children }) => (
                    <th className="px-3 py-2 font-semibold border-b border-slate-200 dark:border-white/10">
                      {children}
                    </th>
                  ),
                  td: ({ children }) => (
                    <td className="px-3 py-2 border-b border-slate-100 dark:border-white/[0.05]">
                      {children}
                    </td>
                  ),
                  a: ({ href, children }) =>
                    isSafeHttpUrl(href) ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sky-600 dark:text-sky-400 underline underline-offset-2 hover:opacity-85"
                      >
                        {children}
                      </a>
                    ) : (
                      <span>{children}</span>
                    ),
                  code: ({ className, children, ...rest }) => {
                    const match = /language-(\w+)/.exec(className || '');
                    const codeText = String(children).replace(/\n$/, '');
                    if (!match && !codeText.includes('\n')) {
                      return (
                        <code
                          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 font-mono text-[12px] text-slate-900 dark:text-sky-300"
                          {...rest}
                        >
                          {children}
                        </code>
                      );
                    }
                    const lang = match?.[1] || 'text';
                    const blockId = `${msg.id}-${lang}-${codeText.slice(0, 16)}`;
                    return (
                      <div className="my-3 rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
                        <div className="flex items-center justify-between px-3 py-1.5 bg-slate-900 border-b border-slate-800 text-[11px] text-slate-400">
                          <span className="font-mono">{lang}</span>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => onSendCodeToLab(codeText, lang)}
                              className="hover:text-white transition-colors"
                            >
                              Open in Code Lab
                            </button>
                            <button
                              type="button"
                              onClick={() => copyText(blockId, codeText)}
                              className="inline-flex items-center gap-1 hover:text-white transition-colors"
                            >
                              {copiedId === blockId ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedId === blockId ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        </div>
                        <pre className="p-3.5 overflow-x-auto text-xs font-mono text-slate-100 m-0">
                          <code className={className} {...rest}>
                            {children}
                          </code>
                        </pre>
                      </div>
                    );
                  },
                }}
              >
                {msg.content}
              </ReactMarkdown>
            </div>

            {/* Structured Code Analysis */}
            {msg.codeAnalysis && renderCodeAnalysis(msg.id, msg.codeAnalysis)}

            {/* Grounded Web Sources */}
            {msg.sources && msg.sources.length > 0 && (
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-white/[0.06]">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                  Verified Web Sources
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {msg.sources.map((src, idx) =>
                    isSafeHttpUrl(src.url) ? (
                      <a
                        key={idx}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] px-3 py-2 text-xs hover:border-sky-500/50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {idx + 1}. {src.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {src.url}
                          </div>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      </a>
                    ) : null
                  )}
                </div>
              </div>
            )}

            {/* Related Topics & Follow-ups */}
            {((msg.relatedTopics && msg.relatedTopics.length > 0) ||
              (msg.suggestedQuestions && msg.suggestedQuestions.length > 0)) && (
              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-white/[0.06] space-y-3">
                {msg.relatedTopics && msg.relatedTopics.length > 0 && (
                  <div>
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                      Related Topics
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {msg.relatedTopics.map((topic, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onFollowUp(topic, 'search')}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-sky-500/50 hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
                        >
                          {topic}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {msg.suggestedQuestions && msg.suggestedQuestions.length > 0 && (
                  <div>
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                      Suggested Follow-ups
                    </div>
                    <div className="space-y-1.5">
                      {msg.suggestedQuestions.map((q, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onFollowUp(q)}
                          className="w-full text-left px-3 py-2 rounded-lg text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] hover:border-sky-500/50 hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Message Actions (shown once response finishes streaming) */}
            {!isStreamingThis && (
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText(msg.id, msg.content)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
                >
                  {copiedId === msg.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleSpeak(msg.id, msg.content)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
                >
                  {speakingId === msg.id ? (
                    <VolumeX className="w-3.5 h-3.5 text-rose-500" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                  <span>{speakingId === msg.id ? 'Stop Audio' : 'Read Aloud'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onSaveIdea(msg);
                    setSavedIds((prev) => ({ ...prev, [msg.id]: true }));
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
                >
                  <BookmarkPlus className="w-3.5 h-3.5 text-sky-500" />
                  <span>{savedIds[msg.id] ? 'Saved to Library' : 'Save Idea'}</span>
                </button>

                {msg.id === lastAssistantId && (
                  <button
                    type="button"
                    onClick={onRegenerate}
                    disabled={isLoading}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 transition-colors ml-auto"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                    <span>Regenerate</span>
                  </button>
                )}
              </div>
            )}
          </article>
        );
      })}

      {isLoading && !streamingMessageId && (
        <div className="rounded-2xl bg-white dark:bg-[#11141E] border border-slate-200 dark:border-white/[0.08] p-5 space-y-3 animate-pulse">
          <div className="h-3 w-40 rounded bg-slate-200 dark:bg-white/10" />
          <div className="h-3 w-full rounded bg-slate-200 dark:bg-white/10" />
          <div className="h-3 w-4/5 rounded bg-slate-200 dark:bg-white/10" />
        </div>
      )}
    </div>
  );
};
