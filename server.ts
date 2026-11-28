import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  appendCheckpoint,
  authenticateUser,
  createConversation,
  createIdea,
  createSession,
  createUser,
  deleteConversation,
  deleteIdea,
  deleteLastAssistantMessage,
  deleteMessage,
  deleteSession,
  getConversation,
  getUserFromToken,
  getVersionHistory,
  insertMessage,
  listConversations,
  listIdeas,
  listMessages,
  redoVersionHistory,
  restoreVersionCheckpoint,
  undoVersionHistory,
  updateConversation,
  updateIdea,
} from './server/db.ts';
import {
  fetchSearchSuggestions,
  fetchVerifiedImages,
  formatGeminiError,
  generateAiFileEdit,
  runAiQuery,
  runAiQueryStream,
} from './server/ai.ts';
import type { AssistantMode, AuthUser, GitStatusInfo, WorkspaceFile } from './src/types.ts';
import { deriveConversationTitle as buildTitle } from './src/utils/workspaceLogic.ts';
import { getActiveCheckpoint as pickActiveCheckpoint } from './src/utils/versionHistory.ts';

dotenv.config();

const execFileAsync = promisify(execFile);
const PORT = 3000;
const ALLOWED_MODES = new Set<AssistantMode>(['search', 'chat', 'reasoning', 'code', 'text', 'image']);

// In-memory sliding window rate limiter for AI endpoints (30 requests / 60s per IP)
const rateBuckets = new Map<string, number[]>();
function rateLimitAi(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || 'local';
  const now = Date.now();
  const windowMs = 60_000;
  const maxRequests = 30;
  const timestamps = (rateBuckets.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment before sending another AI request.' });
    return;
  }
  timestamps.push(now);
  rateBuckets.set(ip, timestamps);
  next();
}

interface RequestIdentity {
  authUser: AuthUser | null;
  ownerId: string;
  rawToken?: string;
}

function attachIdentity(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const rawToken =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : undefined;
  const user = getUserFromToken(rawToken);
  res.locals.identity = {
    authUser: user,
    ownerId: user ? user.id : 'guest',
    rawToken,
  } satisfies RequestIdentity;
  next();
}

function getIdentity(res: Response): RequestIdentity {
  return (res.locals.identity as RequestIdentity | undefined) ?? {
    authUser: null,
    ownerId: 'guest',
  };
}

async function readGitInfo(): Promise<GitStatusInfo> {
  try {
    const { stdout: branchOut } = await execFileAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      cwd: process.cwd(),
      timeout: 2000,
    });
    const { stdout: logOut } = await execFileAsync(
      'git',
      ['log', '-n', '5', '--pretty=format:%h|%s|%ci'],
      { cwd: process.cwd(), timeout: 2000 }
    );
    const { stdout: statusOut } = await execFileAsync('git', ['status', '--short'], {
      cwd: process.cwd(),
      timeout: 2000,
    });

    const commits = logOut
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [hash, message, date] = line.split('|');
        return { hash: hash || '', message: message || '', date: date || '' };
      });
    const changedFiles = statusOut
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    return {
      isGitRepo: true,
      branch: branchOut.trim(),
      commits,
      changedFiles,
    };
  } catch {
    return { isGitRepo: false, commits: [], changedFiles: [] };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(attachIdentity);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  // Auth routes
  app.get('/api/auth/me', (req, res) => {
    const ar = getIdentity(res);
    res.json({ user: ar.authUser ?? null });
  });

  app.post('/api/auth/register', (req, res) => {
    const { name, email, password } = req.body ?? {};
    if (
      typeof name !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      name.trim().length < 2 ||
      !email.includes('@') ||
      password.length < 6
    ) {
      res.status(400).json({
        error: 'Provide a valid name (2+ chars), email address, and password (6+ chars).',
      });
      return;
    }
    try {
      const user = createUser(name, email, password);
      const token = createSession(user.id);
      res.status(201).json({ user, token });
    } catch {
      res.status(409).json({ error: 'An account with that email already exists.' });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const user = authenticateUser(email, password);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = createSession(user.id);
    res.json({ user, token });
  });

  app.post('/api/auth/logout', (req, res) => {
    const ar = getIdentity(res);
    if (ar.rawToken) {
      deleteSession(ar.rawToken);
    }
    res.json({ ok: true });
  });

  // Conversations & Messages
  app.get('/api/conversations', (req, res) => {
    const ar = getIdentity(res);
    res.json({ conversations: listConversations(ar.ownerId) });
  });

  app.post('/api/conversations', (req, res) => {
    const ar = getIdentity(res);
    const { title, mode, folder } = req.body ?? {};
    const safeMode: AssistantMode = ALLOWED_MODES.has(mode) ? mode : 'search';
    const conv = createConversation(
      ar.ownerId,
      typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : 'New Conversation',
      safeMode,
      typeof folder === 'string' && folder.trim() ? folder.trim().slice(0, 40) : 'General'
    );
    res.status(201).json({ conversation: conv });
  });

  app.patch('/api/conversations/:id', (req, res) => {
    const ar = getIdentity(res);
    const { title, folder, isPinned } = req.body ?? {};
    const updated = updateConversation(ar.ownerId, req.params.id, {
      title: typeof title === 'string' ? title.slice(0, 120) : undefined,
      folder: typeof folder === 'string' ? folder.slice(0, 40) : undefined,
      isPinned: typeof isPinned === 'boolean' ? isPinned : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ conversation: updated });
  });

  app.delete('/api/conversations/:id', (req, res) => {
    const ar = getIdentity(res);
    const ok = deleteConversation(ar.ownerId, req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/conversations/:id/messages', (req, res) => {
    const ar = getIdentity(res);
    const conv = getConversation(ar.ownerId, req.params.id);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ conversation: conv, messages: listMessages(ar.ownerId, req.params.id) });
  });

  // Main AI Query (Search, Chat, Reasoning, Code, Text, Image)
  app.post('/api/ai/query', rateLimitAi, async (req, res) => {
    const ar = getIdentity(res);
    const { conversationId, prompt, mode, attachmentText, attachmentName, folder } = req.body ?? {};

    if (typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Prompt cannot be empty.' });
      return;
    }
    if (prompt.length > 24000) {
      res.status(400).json({ error: 'Prompt is too long (maximum 24,000 characters).' });
      return;
    }

    const safeMode: AssistantMode = ALLOWED_MODES.has(mode) ? mode : 'search';
    let conv =
      typeof conversationId === 'string' && conversationId
        ? getConversation(ar.ownerId, conversationId)
        : null;
    const isNewConv = !conv;

    if (!conv) {
      const autoFolder =
        typeof folder === 'string' && folder.trim()
          ? folder.trim()
          : safeMode === 'code'
            ? 'Coding'
            : safeMode === 'search' || safeMode === 'image'
              ? 'Research'
              : 'General';
      conv = createConversation(ar.ownerId, buildTitle(prompt), safeMode, autoFolder);
    }

    const existingHistory = listMessages(ar.ownerId, conv.id);
    const userMsg = insertMessage({
      conversationId: conv.id,
      role: 'user',
      content: prompt.trim(),
      mode: safeMode,
      attachmentName: typeof attachmentName === 'string' ? attachmentName.slice(0, 120) : null,
    });

    try {
      const result = await runAiQuery({
        prompt: prompt.trim(),
        mode: safeMode,
        history: existingHistory,
        attachmentText: typeof attachmentText === 'string' ? attachmentText : undefined,
        attachmentName: typeof attachmentName === 'string' ? attachmentName : undefined,
      });

      const assistantMsg = insertMessage({
        conversationId: conv.id,
        role: 'assistant',
        content: result.content,
        mode: result.effectiveMode,
        sources: result.sources,
        images: result.images,
        relatedTopics: result.relatedTopics,
        suggestedQuestions: result.suggestedQuestions,
        codeAnalysis: result.codeAnalysis,
        knowledgeCard: result.knowledgeCard,
      });

      res.json({
        conversation: conv,
        userMessage: userMsg,
        assistantMessage: assistantMsg,
      });
    } catch (err) {
      deleteMessage(userMsg.id);
      if (isNewConv) {
        deleteConversation(ar.ownerId, conv.id);
      }
      res.status(502).json({
        error: formatGeminiError(err),
      });
    }
  });

  app.post('/api/ai/regenerate', rateLimitAi, async (req, res) => {
    const ar = getIdentity(res);
    const { conversationId, mode } = req.body ?? {};
    if (typeof conversationId !== 'string') {
      res.status(400).json({ error: 'conversationId is required.' });
      return;
    }
    const conv = getConversation(ar.ownerId, conversationId);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const lastUserPrompt = deleteLastAssistantMessage(conv.id);
    if (!lastUserPrompt) {
      res.status(400).json({ error: 'No user prompt found to regenerate.' });
      return;
    }
    const safeMode: AssistantMode = ALLOWED_MODES.has(mode) ? mode : conv.mode;
    const historyBeforeLast = listMessages(ar.ownerId, conv.id).slice(0, -1);

    try {
      const result = await runAiQuery({
        prompt: lastUserPrompt,
        mode: safeMode,
        history: historyBeforeLast,
      });
      const assistantMsg = insertMessage({
        conversationId: conv.id,
        role: 'assistant',
        content: result.content,
        mode: result.effectiveMode,
        sources: result.sources,
        images: result.images,
        relatedTopics: result.relatedTopics,
        suggestedQuestions: result.suggestedQuestions,
        codeAnalysis: result.codeAnalysis,
        knowledgeCard: result.knowledgeCard,
      });
      res.json({ assistantMessage: assistantMsg, messages: listMessages(ar.ownerId, conv.id) });
    } catch (err) {
      res.status(502).json({ error: formatGeminiError(err) });
    }
  });

  // Token-by-token Server-Sent Events (SSE) AI Query
  app.post('/api/ai/query/stream', rateLimitAi, async (req, res) => {
    const ar = getIdentity(res);
    const { conversationId, prompt, mode, attachmentText, attachmentName, folder } = req.body ?? {};

    if (typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Prompt cannot be empty.' });
      return;
    }
    if (prompt.length > 24000) {
      res.status(400).json({ error: 'Prompt is too long (maximum 24,000 characters).' });
      return;
    }

    const safeMode: AssistantMode = ALLOWED_MODES.has(mode) ? mode : 'search';
    let conv =
      typeof conversationId === 'string' && conversationId
        ? getConversation(ar.ownerId, conversationId)
        : null;
    const isNewConv = !conv;

    if (!conv) {
      const autoFolder =
        typeof folder === 'string' && folder.trim()
          ? folder.trim()
          : safeMode === 'code'
            ? 'Coding'
            : safeMode === 'search' || safeMode === 'image'
              ? 'Research'
              : 'General';
      conv = createConversation(ar.ownerId, buildTitle(prompt), safeMode, autoFolder);
    }

    const existingHistory = listMessages(ar.ownerId, conv.id);
    const userMsg = insertMessage({
      conversationId: conv.id,
      role: 'user',
      content: prompt.trim(),
      mode: safeMode,
      attachmentName: typeof attachmentName === 'string' ? attachmentName.slice(0, 120) : null,
    });

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const writeSse = (event: string, payload: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const keepalive = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 8000);

    writeSse('start', { conversation: conv, userMessage: userMsg });

    try {
      const result = await runAiQueryStream({
        prompt: prompt.trim(),
        mode: safeMode,
        history: existingHistory,
        attachmentText: typeof attachmentText === 'string' ? attachmentText : undefined,
        attachmentName: typeof attachmentName === 'string' ? attachmentName : undefined,
        signal: abortController.signal,
        onDelta: (cleanText) => {
          writeSse('chunk', { text: cleanText });
        },
      });

      const assistantMsg = insertMessage({
        conversationId: conv.id,
        role: 'assistant',
        content: result.content,
        mode: result.effectiveMode,
        sources: result.sources,
        images: result.images,
        relatedTopics: result.relatedTopics,
        suggestedQuestions: result.suggestedQuestions,
        codeAnalysis: result.codeAnalysis,
        knowledgeCard: result.knowledgeCard,
      });

      writeSse('done', {
        conversation: conv,
        userMessage: userMsg,
        assistantMessage: assistantMsg,
      });
    } catch (err) {
      deleteMessage(userMsg.id);
      if (isNewConv) {
        deleteConversation(ar.ownerId, conv.id);
      }
      if (!res.writableEnded) {
        writeSse('error', { error: formatGeminiError(err) });
      }
    } finally {
      clearInterval(keepalive);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Token-by-token Server-Sent Events (SSE) AI Regenerate
  app.post('/api/ai/regenerate/stream', rateLimitAi, async (req, res) => {
    const ar = getIdentity(res);
    const { conversationId, mode } = req.body ?? {};
    if (typeof conversationId !== 'string') {
      res.status(400).json({ error: 'conversationId is required.' });
      return;
    }
    const conv = getConversation(ar.ownerId, conversationId);
    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    const lastUserPrompt = deleteLastAssistantMessage(conv.id);
    if (!lastUserPrompt) {
      res.status(400).json({ error: 'No user prompt found to regenerate.' });
      return;
    }
    const safeMode: AssistantMode = ALLOWED_MODES.has(mode) ? mode : conv.mode;
    const historyBeforeLast = listMessages(ar.ownerId, conv.id).slice(0, -1);

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const writeSse = (event: string, payload: unknown) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    const abortController = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    const keepalive = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 8000);

    writeSse('start', { conversation: conv });

    try {
      const result = await runAiQueryStream({
        prompt: lastUserPrompt,
        mode: safeMode,
        history: historyBeforeLast,
        signal: abortController.signal,
        onDelta: (cleanText) => {
          writeSse('chunk', { text: cleanText });
        },
      });
      const assistantMsg = insertMessage({
        conversationId: conv.id,
        role: 'assistant',
        content: result.content,
        mode: result.effectiveMode,
        sources: result.sources,
        images: result.images,
        relatedTopics: result.relatedTopics,
        suggestedQuestions: result.suggestedQuestions,
        codeAnalysis: result.codeAnalysis,
        knowledgeCard: result.knowledgeCard,
      });
      writeSse('done', {
        assistantMessage: assistantMsg,
        messages: listMessages(ar.ownerId, conv.id),
      });
    } catch (err) {
      if (!res.writableEnded) {
        writeSse('error', { error: formatGeminiError(err) });
      }
    } finally {
      clearInterval(keepalive);
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Fast Google-style Search Suggestions
  app.get('/api/search/suggest', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const suggestions = await fetchSearchSuggestions(q);
    res.json({ suggestions });
  });

  // Standalone Verified Image Search
  app.get('/api/images/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    if (!q.trim()) {
      res.status(400).json({ error: 'Query parameter q is required.' });
      return;
    }
    const images = await fetchVerifiedImages(q.trim(), 8);
    res.json({ images });
  });

  // Saved Ideas & Notes Workspace
  app.get('/api/ideas', (req, res) => {
    const ar = getIdentity(res);
    res.json({ ideas: listIdeas(ar.ownerId) });
  });

  app.post('/api/ideas', (req, res) => {
    const ar = getIdentity(res);
    const { title, content, category, tags, sourceConversationId } = req.body ?? {};
    if (typeof title !== 'string' || !title.trim() || typeof content !== 'string' || !content.trim()) {
      res.status(400).json({ error: 'Idea title and content are required.' });
      return;
    }
    const idea = createIdea(ar.ownerId, {
      title,
      content,
      category: typeof category === 'string' ? category : 'General',
      tags: Array.isArray(tags) ? tags.filter((t): t is string => typeof t === 'string') : [],
      sourceConversationId: typeof sourceConversationId === 'string' ? sourceConversationId : null,
    });
    res.status(201).json({ idea });
  });

  app.patch('/api/ideas/:id', (req, res) => {
    const ar = getIdentity(res);
    const { title, content, category, tags } = req.body ?? {};
    const updated = updateIdea(ar.ownerId, req.params.id, {
      title: typeof title === 'string' ? title : undefined,
      content: typeof content === 'string' ? content : undefined,
      category: typeof category === 'string' ? category : undefined,
      tags: Array.isArray(tags) ? tags.filter((t): t is string => typeof t === 'string') : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: 'Idea not found.' });
      return;
    }
    res.json({ idea: updated });
  });

  app.delete('/api/ideas/:id', (req, res) => {
    const ar = getIdentity(res);
    const ok = deleteIdea(ar.ownerId, req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Idea not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Project-Level Version Control & Undo/Redo Checkpoints
  app.get('/api/checkpoints', async (req, res) => {
    const ar = getIdentity(res);
    const history = getVersionHistory(ar.ownerId);
    const gitInfo = await readGitInfo();
    res.json({ history, gitInfo });
  });

  app.post('/api/checkpoints', (req, res) => {
    const ar = getIdentity(res);
    const { label, source, files } = req.body ?? {};
    if (!Array.isArray(files) || files.length === 0) {
      res.status(400).json({ error: 'Valid workspace files array is required.' });
      return;
    }
    const sanitizedFiles: WorkspaceFile[] = files.map((f) => ({
      path: String(f.path || 'untitled.txt').slice(0, 120),
      language: String(f.language || 'plaintext').slice(0, 40),
      content: String(f.content ?? ''),
    }));
    const validSource =
      source === 'auto-pre-ai' || source === 'ai-edit' || source === 'manual' ? source : 'manual';
    const history = appendCheckpoint(ar.ownerId, {
      label: typeof label === 'string' && label.trim() ? label.trim().slice(0, 100) : 'Saved Checkpoint',
      source: validSource,
      files: sanitizedFiles,
    });
    res.status(201).json({ history });
  });

  app.post('/api/checkpoints/undo', (req, res) => {
    const ar = getIdentity(res);
    const history = undoVersionHistory(ar.ownerId);
    res.json({ history });
  });

  app.post('/api/checkpoints/redo', (req, res) => {
    const ar = getIdentity(res);
    const history = redoVersionHistory(ar.ownerId);
    res.json({ history });
  });

  app.post('/api/checkpoints/restore/:id', (req, res) => {
    const ar = getIdentity(res);
    const history = restoreVersionCheckpoint(ar.ownerId, req.params.id);
    res.json({ history });
  });

  // AI Code Edit Proposal (returns preview before applying, and supports auto pre-AI checkpoint!)
  app.post('/api/checkpoints/ai-propose', rateLimitAi, async (req, res) => {
    const ar = getIdentity(res);
    const { instruction, filePath, files } = req.body ?? {};
    if (typeof instruction !== 'string' || !instruction.trim()) {
      res.status(400).json({ error: 'Instruction is required.' });
      return;
    }
    const currentHistory = getVersionHistory(ar.ownerId);
    const activeCp = pickActiveCheckpoint(currentHistory);
    const workspaceFiles: WorkspaceFile[] = Array.isArray(files) && files.length > 0
      ? files
      : activeCp?.files ?? [];

    const target = workspaceFiles.find((f) => f.path === filePath) || workspaceFiles[0];
    if (!target) {
      res.status(400).json({ error: 'No workspace file found to edit.' });
      return;
    }

    try {
      const proposal = await generateAiFileEdit({
        instruction: instruction.trim(),
        targetFile: target,
        allFiles: workspaceFiles,
      });
      res.json({
        targetPath: target.path,
        beforeContent: target.content,
        afterContent: proposal.updatedContent,
        label: proposal.label,
        explanation: proposal.explanation,
      });
    } catch (err) {
      res.status(502).json({ error: formatGeminiError(err) });
    }
  });

  // Never let unmatched /api/* routes fall through to SPA index.html (prevents HTML 200 JSON errors)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Mount Vite middleware in dev or serve dist in production
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist/index.html'));
  if (isProd) {
    app.use(express.static(path.resolve('dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve('dist/index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MUBZ AI server listening on http://localhost:${PORT}`);
  });
}

startServer();
