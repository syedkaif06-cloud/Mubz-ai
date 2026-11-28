import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActiveTab,
  AssistantMode,
  AuthUser,
  ChatMessage,
  CodeAnalysisResult,
  Conversation,
  GitStatusInfo,
  SavedIdea,
  VersionHistoryState,
  WorkspaceFile,
} from './types';
import { createInitialHistory } from './utils/versionHistory';
import { parseSseChunkBuffer } from './utils/workspaceLogic';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { HomeHero } from './components/HomeHero';
import { Composer } from './components/Composer';
import { MessageView } from './components/MessageView';
import { CodeLabView } from './components/CodeLabView';
import { VersionsView } from './components/VersionsView';
import { LibraryView } from './components/LibraryView';
import { ExploreView } from './components/ExploreView';
import { AuthModal } from './components/AuthModal';
import { DeveloperModal } from './components/DeveloperModal';

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [mode, setMode] = useState<AssistantMode>('search');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Auth token stored strictly in React memory (never localStorage)
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [developerModalOpen, setDeveloperModalOpen] = useState(false);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [promptInput, setPromptInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [lastFailedRequest, setLastFailedRequest] = useState<{
    prompt: string;
    mode: AssistantMode;
    attachment?: { name: string; content: string };
  } | null>(null);

  const [ideas, setIdeas] = useState<SavedIdea[]>([]);
  const [history, setHistory] = useState<VersionHistoryState>(() => createInitialHistory([]));
  const [gitInfo, setGitInfo] = useState<GitStatusInfo | null>(null);
  const [pendingCodeInjection, setPendingCodeInjection] = useState<{
    code: string;
    language: string;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const apiFetch = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const headers = new Headers(options.headers);
      if (authToken) {
        headers.set('Authorization', `Bearer ${authToken}`);
      }
      if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(url, { ...options, headers });
    },
    [authToken]
  );

  // Sync dark/light theme on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [convResp, ideasResp, cpResp] = await Promise.all([
        apiFetch('/api/conversations'),
        apiFetch('/api/ideas'),
        apiFetch('/api/checkpoints'),
      ]);
      if (convResp.ok) {
        const d = (await convResp.json()) as { conversations: Conversation[] };
        setConversations(d.conversations);
      }
      if (ideasResp.ok) {
        const d = (await ideasResp.json()) as { ideas: SavedIdea[] };
        setIdeas(d.ideas);
      }
      if (cpResp.ok) {
        const d = (await cpResp.json()) as {
          history: VersionHistoryState;
          gitInfo: GitStatusInfo;
        };
        setHistory(d.history);
        setGitInfo(d.gitInfo);
      }
    } catch {
      // Ignore transient startup errors
    }
  }, [apiFetch]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleSelectConversation = async (id: string) => {
    setErrorBanner(null);
    setActiveTab('home');
    setActiveConversationId(id);
    try {
      const resp = await apiFetch(`/api/conversations/${id}/messages`);
      if (resp.ok) {
        const data = (await resp.json()) as {
          conversation: Conversation;
          messages: ChatMessage[];
        };
        setMessages(data.messages);
        setMode(data.conversation.mode);
      }
    } catch {
      setErrorBanner('Failed to load conversation messages.');
    }
  };

  const handleNewChat = () => {
    setActiveTab('home');
    setActiveConversationId(null);
    setMessages([]);
    setErrorBanner(null);
  };

  const parseResponsePayload = async <T,>(
    resp: Response
  ): Promise<{ json: T | null; isHtml: boolean }> => {
    const raw = await resp.text();
    if (!raw) return { json: null, isHtml: false };
    const trimmed = raw.trim();
    const isHtml = trimmed.startsWith('<!doctype') || trimmed.startsWith('<html');
    try {
      return { json: JSON.parse(trimmed) as T, isHtml };
    } catch {
      return { json: null, isHtml };
    }
  };

  const sendPrompt = async (
    overridePrompt?: string,
    overrideMode?: AssistantMode,
    attachment?: { name: string; content: string }
  ) => {
    const text = (overridePrompt ?? promptInput).trim();
    const targetMode = overrideMode ?? mode;
    if (!text && !attachment) return;

    setActiveTab('home');
    setErrorBanner(null);
    setLastFailedRequest(null);
    if (!overridePrompt) setPromptInput('');
    if (overrideMode) setMode(overrideMode);
    setIsSending(true);

    const tempUserId = `temp_user_${Date.now()}`;
    const tempAssistantId = `temp_stream_${Date.now()}`;
    const optimisticMsg: ChatMessage = {
      id: tempUserId,
      conversationId: activeConversationId || 'pending',
      role: 'user',
      content: text || `Analyze attached file: ${attachment?.name}`,
      mode: targetMode,
      attachmentName: attachment?.name ?? null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    const payloadBody = JSON.stringify({
      conversationId: activeConversationId,
      prompt: text || `Analyze the attached file (${attachment?.name})`,
      mode: targetMode,
      attachmentText: attachment?.content,
      attachmentName: attachment?.name,
    });

    let activeConvId = activeConversationId || 'pending';
    let createdStreamingBubble = false;

    try {
      let resp: Response | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          resp = await apiFetch('/api/ai/query/stream', {
            method: 'POST',
            headers: { Accept: 'text/event-stream' },
            body: payloadBody,
          });
          if (resp.status !== 503 && resp.status !== 504) {
            break;
          }
        } catch (err) {
          lastErr = err;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 500));
        }
      }

      if (!resp) {
        throw lastErr ?? new Error('Unable to reach server');
      }

      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok || !contentType.includes('text/event-stream') || !resp.body) {
        const { json: data, isHtml } = await parseResponsePayload<{
          conversation?: Conversation;
          userMessage?: ChatMessage;
          assistantMessage?: ChatMessage;
          error?: string;
        }>(resp);

        if (data?.conversation) {
          setActiveConversationId(data.conversation.id);
          setConversations((prev) => {
            const without = prev.filter((c) => c.id !== data.conversation!.id);
            return [data.conversation!, ...without];
          });
        }

        setMessages((prev) => prev.filter((m) => m.id !== tempUserId));
        setLastFailedRequest({ prompt: text, mode: targetMode, attachment });
        setErrorBanner(
          data?.error ||
            (isHtml
              ? 'Server returned a page reload instead of an AI response. Please click Retry.'
              : `Request failed (HTTP ${resp.status}). Please retry in a moment.`)
        );
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';
      let streamDone = false;

      const handleSseEvent = (eventName: string, rawData: string) => {
        let parsed: {
          conversation?: Conversation;
          userMessage?: ChatMessage;
          assistantMessage?: ChatMessage;
          text?: string;
          error?: string;
        } | null = null;
        try {
          parsed = JSON.parse(rawData);
        } catch {
          return;
        }
        if (!parsed) return;

        if (eventName === 'start') {
          if (parsed.conversation) {
            activeConvId = parsed.conversation.id;
            setActiveConversationId(parsed.conversation.id);
            setConversations((prev) => {
              const without = prev.filter((c) => c.id !== parsed!.conversation!.id);
              return [parsed!.conversation!, ...without];
            });
          }
          if (parsed.userMessage) {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempUserId ? parsed!.userMessage! : m))
            );
          }
          return;
        }

        if (eventName === 'chunk' && typeof parsed.text === 'string') {
          const streamedText = parsed.text;
          if (!createdStreamingBubble) {
            createdStreamingBubble = true;
            setStreamingMessageId(tempAssistantId);
            setMessages((prev) => [
              ...prev,
              {
                id: tempAssistantId,
                conversationId: activeConvId,
                role: 'assistant',
                content: streamedText,
                mode: targetMode,
                createdAt: new Date().toISOString(),
              },
            ]);
          } else {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId ? { ...m, content: streamedText } : m
              )
            );
          }
          return;
        }

        if (eventName === 'done' && parsed.assistantMessage) {
          streamDone = true;
          setStreamingMessageId(null);
          if (parsed.conversation) {
            setActiveConversationId(parsed.conversation.id);
            setConversations((prev) => {
              const without = prev.filter((c) => c.id !== parsed!.conversation!.id);
              return [parsed!.conversation!, ...without];
            });
          }
          setMessages((prev) => {
            const withoutTemps = prev.filter(
              (m) =>
                m.id !== tempUserId &&
                m.id !== tempAssistantId &&
                m.id !== parsed!.userMessage?.id &&
                m.id !== parsed!.assistantMessage?.id
            );
            const next = [...withoutTemps];
            if (parsed!.userMessage) next.push(parsed!.userMessage);
            next.push(parsed!.assistantMessage!);
            return next;
          });
          setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
          return;
        }

        if (eventName === 'error') {
          throw new Error(parsed.error || 'Streaming AI request failed.');
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          sseBuffer += decoder.decode();
          break;
        }
        sseBuffer += decoder.decode(value, { stream: true });
        const { events, remainder } = parseSseChunkBuffer(sseBuffer);
        sseBuffer = remainder;
        for (const ev of events) {
          handleSseEvent(ev.event, ev.data);
        }
      }

      if (sseBuffer.trim()) {
        const { events } = parseSseChunkBuffer(`${sseBuffer}\n\n`);
        for (const ev of events) {
          handleSseEvent(ev.event, ev.data);
        }
      }

      if (!streamDone) {
        throw new Error('Connection ended before MUBZ AI finished streaming. Click Retry to resend.');
      }
    } catch (err) {
      setStreamingMessageId(null);
      setMessages((prev) =>
        prev.filter((m) => m.id !== tempUserId && m.id !== tempAssistantId)
      );
      setLastFailedRequest({ prompt: text, mode: targetMode, attachment });
      const msg =
        err instanceof Error && err.message && !err.message.toLowerCase().includes('failed to fetch')
          ? err.message
          : 'Connection interrupted while streaming MUBZ AI. Click Retry to resend.';
      setErrorBanner(msg);
    } finally {
      setStreamingMessageId(null);
      setIsSending(false);
    }
  };

  const handleRegenerate = async () => {
    if (!activeConversationId || isSending) return;
    setIsSending(true);
    setErrorBanner(null);
    const tempAssistantId = `temp_regen_${Date.now()}`;
    let createdBubble = false;

    try {
      const resp = await apiFetch('/api/ai/regenerate/stream', {
        method: 'POST',
        headers: { Accept: 'text/event-stream' },
        body: JSON.stringify({ conversationId: activeConversationId, mode }),
      });

      const contentType = resp.headers.get('content-type') || '';
      if (!resp.ok || !contentType.includes('text/event-stream') || !resp.body) {
        const { json: data } = await parseResponsePayload<{
          messages?: ChatMessage[];
          error?: string;
        }>(resp);
        setErrorBanner(data?.error || 'Failed to regenerate response.');
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';
      let streamDone = false;

      const handleEvent = (eventName: string, rawData: string) => {
        let parsed: {
          text?: string;
          messages?: ChatMessage[];
          error?: string;
        } | null = null;
        try {
          parsed = JSON.parse(rawData);
        } catch {
          return;
        }
        if (!parsed) return;

        if (eventName === 'chunk' && typeof parsed.text === 'string') {
          if (!createdBubble) {
            createdBubble = true;
            setStreamingMessageId(tempAssistantId);
            setMessages((prev) => [
              ...prev.filter((m, idx) => !(idx === prev.length - 1 && m.role === 'assistant')),
              {
                id: tempAssistantId,
                conversationId: activeConversationId,
                role: 'assistant',
                content: parsed!.text!,
                mode,
                createdAt: new Date().toISOString(),
              },
            ]);
          } else {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantId ? { ...m, content: parsed!.text! } : m
              )
            );
          }
          return;
        }

        if (eventName === 'done' && parsed.messages) {
          streamDone = true;
          setStreamingMessageId(null);
          setMessages(parsed.messages);
          return;
        }

        if (eventName === 'error') {
          throw new Error(parsed.error || 'Failed to regenerate response.');
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          sseBuffer += decoder.decode();
          break;
        }
        sseBuffer += decoder.decode(value, { stream: true });
        const { events, remainder } = parseSseChunkBuffer(sseBuffer);
        sseBuffer = remainder;
        for (const ev of events) {
          handleEvent(ev.event, ev.data);
        }
      }

      if (sseBuffer.trim()) {
        const { events } = parseSseChunkBuffer(`${sseBuffer}\n\n`);
        for (const ev of events) {
          handleEvent(ev.event, ev.data);
        }
      }

      if (!streamDone) {
        throw new Error('Regenerate stream ended unexpectedly.');
      }
    } catch (err) {
      setStreamingMessageId(null);
      setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
      setErrorBanner(err instanceof Error ? err.message : 'Failed to regenerate response.');
    } finally {
      setStreamingMessageId(null);
      setIsSending(false);
    }
  };

  const handleExportChat = () => {
    if (messages.length === 0) return;
    const convTitle =
      conversations.find((c) => c.id === activeConversationId)?.title || 'MUBZ-AI-Chat';
    const md = messages
      .map((m) => `### ${m.role === 'user' ? 'User' : 'MUBZ AI'}\n\n${m.content}\n`)
      .join('\n---\n\n');
    const blob = new Blob([`# ${convTitle}\n\n${md}`], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${convTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Conversation sidebar mutations
  const handleRenameConversation = async (id: string, title: string) => {
    const resp = await apiFetch(`/api/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
    if (resp.ok) {
      const { conversation } = (await resp.json()) as { conversation: Conversation };
      setConversations((prev) => prev.map((c) => (c.id === id ? conversation : c)));
    }
  };

  const handleTogglePin = async (id: string, isPinned: boolean) => {
    const resp = await apiFetch(`/api/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isPinned }),
    });
    if (resp.ok) {
      const { conversation } = (await resp.json()) as { conversation: Conversation };
      setConversations((prev) => prev.map((c) => (c.id === id ? conversation : c)));
    }
  };

  const handleChangeFolder = async (id: string, folder: string) => {
    const resp = await apiFetch(`/api/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ folder }),
    });
    if (resp.ok) {
      const { conversation } = (await resp.json()) as { conversation: Conversation };
      setConversations((prev) => prev.map((c) => (c.id === id ? conversation : c)));
    }
  };

  const handleDeleteConversation = async (id: string) => {
    const resp = await apiFetch(`/api/conversations/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        handleNewChat();
      }
    }
  };

  // Ideas Workspace mutations
  const handleSaveIdeaFromMessage = async (msg: ChatMessage) => {
    const convTitle =
      conversations.find((c) => c.id === msg.conversationId)?.title || 'AI Insight';
    const resp = await apiFetch('/api/ideas', {
      method: 'POST',
      body: JSON.stringify({
        title: convTitle,
        content: msg.content.slice(0, 4000),
        category: msg.mode === 'code' ? 'Engineering' : 'General',
        tags: msg.relatedTopics?.slice(0, 4) ?? [msg.mode],
        sourceConversationId: msg.conversationId,
      }),
    });
    if (resp.ok) {
      const { idea } = (await resp.json()) as { idea: SavedIdea };
      setIdeas((prev) => [idea, ...prev]);
    }
  };

  const handleCreateIdea = async (data: {
    title: string;
    content: string;
    category: string;
    tags: string[];
  }) => {
    const resp = await apiFetch('/api/ideas', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    if (resp.ok) {
      const { idea } = (await resp.json()) as { idea: SavedIdea };
      setIdeas((prev) => [idea, ...prev]);
    }
  };

  const handleDeleteIdea = async (id: string) => {
    const resp = await apiFetch(`/api/ideas/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      setIdeas((prev) => prev.filter((i) => i.id !== id));
    }
  };

  // Version Control & Code Lab handlers
  const handleCreateCheckpoint = async (
    label: string,
    source: 'manual' | 'auto-pre-ai' | 'ai-edit',
    files: WorkspaceFile[]
  ) => {
    const resp = await apiFetch('/api/checkpoints', {
      method: 'POST',
      body: JSON.stringify({ label, source, files }),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { history: VersionHistoryState };
      setHistory(data.history);
    }
  };

  const handleUndo = useCallback(async () => {
    const resp = await apiFetch('/api/checkpoints/undo', { method: 'POST' });
    if (resp.ok) {
      const data = (await resp.json()) as { history: VersionHistoryState };
      setHistory(data.history);
    }
  }, [apiFetch]);

  const handleRedo = useCallback(async () => {
    const resp = await apiFetch('/api/checkpoints/redo', { method: 'POST' });
    if (resp.ok) {
      const data = (await resp.json()) as { history: VersionHistoryState };
      setHistory(data.history);
    }
  }, [apiFetch]);

  const handleRestoreCheckpoint = async (id: string) => {
    const resp = await apiFetch(`/api/checkpoints/restore/${id}`, { method: 'POST' });
    if (resp.ok) {
      const data = (await resp.json()) as { history: VersionHistoryState };
      setHistory(data.history);
    }
  };

  const handleAnalyzeCodeInLab = async (
    code: string,
    language: string
  ): Promise<CodeAnalysisResult> => {
    const resp = await apiFetch('/api/ai/query', {
      method: 'POST',
      body: JSON.stringify({
        prompt: `Analyze this ${language} code for syntax errors, logical mistakes, line-by-line explanation, and improvements:\n\`\`\`${language}\n${code}\n\`\`\``,
        mode: 'code',
      }),
    });
    const { json: data } = await parseResponsePayload<{
      assistantMessage?: ChatMessage;
      conversation?: Conversation;
      error?: string;
    }>(resp);
    if (data?.conversation) {
      setConversations((prev) => {
        const without = prev.filter((c) => c.id !== data.conversation!.id);
        return [data.conversation!, ...without];
      });
    }
    if (!resp.ok || !data?.assistantMessage?.codeAnalysis) {
      throw new Error(data?.error || 'Could not analyze code.');
    }
    return data.assistantMessage.codeAnalysis;
  };

  const handleProposeEdit = async (
    instruction: string,
    filePath: string,
    files: WorkspaceFile[]
  ) => {
    const resp = await apiFetch('/api/checkpoints/ai-propose', {
      method: 'POST',
      body: JSON.stringify({ instruction, filePath, files }),
    });
    const { json: data } = await parseResponsePayload<{
      targetPath?: string;
      beforeContent?: string;
      afterContent?: string;
      label?: string;
      explanation?: string;
      error?: string;
    }>(resp);
    if (!resp.ok || !data?.afterContent) {
      throw new Error(data?.error || 'Could not generate AI edit proposal.');
    }
    return {
      targetPath: data.targetPath!,
      beforeContent: data.beforeContent!,
      afterContent: data.afterContent!,
      label: data.label || 'AI Code Edit',
      explanation: data.explanation || 'Updated file.',
    };
  };

  // Global keyboard shortcuts for checkpoint Undo/Redo when outside text fields
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setAuthToken(null);
    handleNewChat();
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#090B10] dark:text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={handleRenameConversation}
        onTogglePinConversation={handleTogglePin}
        onChangeFolderConversation={handleChangeFolder}
        onDeleteConversation={handleDeleteConversation}
        user={user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenDeveloper={() => setDeveloperModalOpen(true)}
        onLogout={handleLogout}
        isCollapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full mubz-ambient-glow">
        <TopBar
          mode={mode}
          onChangeMode={setMode}
          onNewChat={handleNewChat}
          onExportChat={handleExportChat}
          canExport={messages.length > 0}
          canUndo={history.undoStack.length > 1}
          canRedo={history.redoStack.length > 0}
          onUndo={handleUndo}
          onRedo={handleRedo}
          sidebarCollapsed={sidebarCollapsed}
          onExpandSidebar={() => setSidebarCollapsed(false)}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          user={user}
          onOpenAuth={() => setAuthModalOpen(true)}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        />

        <main className="flex-1 overflow-y-auto flex flex-col">
          {errorBanner && (
            <div className="max-w-4xl mx-auto w-full px-4 pt-2">
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300"
              >
                <span>{errorBanner}</span>
                <div className="flex items-center gap-3 shrink-0">
                  {lastFailedRequest && (
                    <button
                      type="button"
                      onClick={() =>
                        sendPrompt(
                          lastFailedRequest.prompt,
                          lastFailedRequest.mode,
                          lastFailedRequest.attachment
                        )
                      }
                      className="font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                    >
                      Retry
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setErrorBanner(null);
                      setLastFailedRequest(null);
                    }}
                    className="font-semibold hover:underline"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'home' && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto">
                {messages.length === 0 ? (
                  <div className="min-h-full flex items-center justify-center py-3 sm:py-6">
                    <HomeHero
                      userName={user?.name}
                      onQuickPrompt={(p, m) => sendPrompt(p, m)}
                      onOpenCodeLab={() => setActiveTab('codelab')}
                    />
                  </div>
                ) : (
                  <>
                    <MessageView
                      messages={messages}
                      isLoading={isSending}
                      streamingMessageId={streamingMessageId}
                      onFollowUp={(p, m) => sendPrompt(p, m)}
                      onRegenerate={handleRegenerate}
                      onSaveIdea={handleSaveIdeaFromMessage}
                      onSendCodeToLab={(code, language) => {
                        setPendingCodeInjection({ code, language });
                        setActiveTab('codelab');
                      }}
                    />
                    <div ref={messagesEndRef} />
                  </>
                )}
              </div>

              <div className="shrink-0 pt-2">
                <Composer
                  value={promptInput}
                  onChange={setPromptInput}
                  mode={mode}
                  onChangeMode={setMode}
                  onSubmit={(att, directPrompt) =>
                    sendPrompt(directPrompt, undefined, att)
                  }
                  isLoading={isSending}
                  onOpenDeveloper={() => setDeveloperModalOpen(true)}
                />
              </div>
            </div>
          )}

          {activeTab === 'explore' && (
            <ExploreView
              onLaunchPrompt={(p, m) => {
                sendPrompt(p, m);
              }}
            />
          )}

          {activeTab === 'library' && (
            <LibraryView
              ideas={ideas}
              onCreateIdea={handleCreateIdea}
              onDeleteIdea={handleDeleteIdea}
            />
          )}

          {activeTab === 'codelab' && (
            <CodeLabView
              history={history}
              onCreateCheckpoint={handleCreateCheckpoint}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onAnalyzeCode={handleAnalyzeCodeInLab}
              onProposeEdit={handleProposeEdit}
              pendingCodeInjection={pendingCodeInjection}
              onClearInjection={() => setPendingCodeInjection(null)}
            />
          )}

          {activeTab === 'versions' && (
            <VersionsView
              history={history}
              gitInfo={gitInfo}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onRestore={handleRestoreCheckpoint}
            />
          )}
        </main>
      </div>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(u, token) => {
          setUser(u);
          setAuthToken(token);
          handleNewChat();
        }}
      />

      <DeveloperModal
        open={developerModalOpen}
        onClose={() => setDeveloperModalOpen(false)}
        onAskAboutDeveloper={() =>
          sendPrompt('Who is Syed Mohammad Kaif, the founder and developer of MUBZ AI?', 'chat')
        }
      />
    </div>
  );
}
