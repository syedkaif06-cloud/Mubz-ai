import Database from 'better-sqlite3';
import crypto from 'crypto';
import path from 'path';
import type {
  AssistantMode,
  AuthUser,
  ChatMessage,
  Checkpoint,
  Conversation,
  SavedIdea,
  VersionHistoryState,
  WorkspaceFile,
} from '../src/types.ts';
import {
  createInitialHistory,
  pushCheckpoint,
  redoCheckpoint,
  restoreCheckpoint,
  undoCheckpoint,
} from '../src/utils/versionHistory.ts';

const DB_PATH = path.resolve(process.cwd(), 'mubz_ai.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    title TEXT NOT NULL,
    folder TEXT NOT NULL DEFAULT 'General',
    is_pinned INTEGER NOT NULL DEFAULT 0,
    mode TEXT NOT NULL DEFAULT 'search',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    mode TEXT NOT NULL,
    sources_json TEXT,
    images_json TEXT,
    related_json TEXT,
    suggested_questions_json TEXT,
    code_analysis_json TEXT,
    knowledge_card_json TEXT,
    attachment_name TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS ideas (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'General',
    tags_json TEXT NOT NULL DEFAULT '[]',
    source_conversation_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS version_histories (
    owner_id TEXT PRIMARY KEY,
    state_json TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function createUser(name: string, email: string, password: string): AuthUser {
  const id = newId('usr');
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);
  db.prepare(
    'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, name.trim(), email.trim().toLowerCase(), passwordHash, now);
  ensureStarterWorkspace(id);
  return { id, name: name.trim(), email: email.trim().toLowerCase() };
}

export function authenticateUser(email: string, password: string): AuthUser | null {
  const row = db
    .prepare('SELECT id, name, email, password_hash FROM users WHERE email = ?')
    .get(email.trim().toLowerCase()) as
    | { id: string; name: string; email: string; password_hash: string }
    | undefined;
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
  return { id: row.id, name: row.name, email: row.email };
}

export function createSession(userId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    tokenHash,
    userId,
    expiresAt
  );
  return rawToken;
}

export function getUserFromToken(rawToken: string | undefined): AuthUser | null {
  if (!rawToken) return null;
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as { id: string; name: string; email: string; expires_at: string } | undefined;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  return { id: row.id, name: row.name, email: row.email };
}

export function deleteSession(rawToken: string): void {
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

const STARTER_FILES: WorkspaceFile[] = [
  {
    path: 'main.py',
    language: 'python',
    content: `def calculate_average(numbers):
    total = 0
    for n in numbers:
        total += n
    return total / len(numbers)

scores = [88, 92, 95, 84]
print("Average score:", calculate_average(scores))`,
  },
  {
    path: 'search_client.ts',
    language: 'typescript',
    content: `export interface SearchQuery {
  query: string;
  limit?: number;
}

export async function runSearch(input: SearchQuery): Promise<string[]> {
  const trimmed = input.query.trim();
  if (!trimmed) return [];
  return [\`Summary for \${trimmed}\`];
}`,
  },
];

export function ensureStarterWorkspace(ownerId: string): void {
  const existingHist = db
    .prepare('SELECT owner_id FROM version_histories WHERE owner_id = ?')
    .get(ownerId);
  if (!existingHist) {
    const now = new Date().toISOString();
    const initialHistory = createInitialHistory(STARTER_FILES, now, newId('cp'));
    db.prepare(
      'INSERT INTO version_histories (owner_id, state_json, updated_at) VALUES (?, ?, ?)'
    ).run(ownerId, JSON.stringify(initialHistory), now);
  }

  const existingConvs = db
    .prepare('SELECT COUNT(*) as cnt FROM conversations WHERE owner_id = ?')
    .get(ownerId) as { cnt: number };
  if (existingConvs.cnt === 0) {
    const now = new Date().toISOString();
    const earlier = new Date(Date.now() - 1000 * 60 * 35).toISOString();
    const conv1 = newId('conv');
    const conv2 = newId('conv');

    db.prepare(
      `INSERT INTO conversations (id, owner_id, title, folder, is_pinned, mode, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(conv1, ownerId, 'Artificial Intelligence Overview', 'Research', 1, 'search', earlier, earlier);

    db.prepare(
      `INSERT INTO messages (id, conversation_id, role, content, mode, related_json, suggested_questions_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId('msg'),
      conv1,
      'user',
      'What is Artificial Intelligence and how does modern generative AI work?',
      'search',
      null,
      null,
      earlier
    );

    db.prepare(
      `INSERT INTO messages (id, conversation_id, role, content, mode, related_json, suggested_questions_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId('msg'),
      conv1,
      'assistant',
      `### Artificial Intelligence & Generative Models\n\n**Artificial Intelligence (AI)** is the field of computer science focused on building systems capable of performing tasks that typically require human intelligence—such as language understanding, visual perception, reasoning, and code synthesis.\n\n- **Machine Learning (ML)**: Algorithms that learn patterns from data instead of following explicit step-by-step rules.\n- **Deep Learning & Transformers**: Multi-layered neural networks using attention mechanisms to process long sequences of text, audio, and code.\n- **Generative AI**: Models trained to produce new content—including structured explanations, software code, and summaries—grounded in context and external search.`,
      'search',
      JSON.stringify([
        'Machine Learning',
        'Deep Learning',
        'Neural Networks',
        'Natural Language Processing',
        'Generative AI',
      ]),
      JSON.stringify([
        'How do transformer attention layers work?',
        'What is the difference between supervised and reinforcement learning?',
        'How does retrieval-augmented search prevent hallucinations?',
      ]),
      earlier
    );

    db.prepare(
      `INSERT INTO conversations (id, owner_id, title, folder, is_pinned, mode, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(conv2, ownerId, 'Python List Comprehension Guide', 'Coding', 0, 'code', now, now);

    db.prepare(
      `INSERT INTO ideas (id, owner_id, title, content, category, tags_json, source_conversation_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId('idea'),
      ownerId,
      'MUBZ AI Architecture Notes',
      'Combine grounded web search citations with a clean Code Lab diff preview and non-destructive checkpoint history.',
      'Engineering',
      JSON.stringify(['architecture', 'search', 'version-control']),
      conv1,
      earlier,
      earlier
    );

    db.prepare(
      `INSERT INTO ideas (id, owner_id, title, content, category, tags_json, source_conversation_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId('idea'),
      ownerId,
      'Study Topics: Algorithms & Python',
      'Review binary search edge cases, sliding window patterns, and FastAPI dependency injection.',
      'Study',
      JSON.stringify(['python', 'algorithms']),
      null,
      now,
      now
    );
  }
}

export function listConversations(ownerId: string): Conversation[] {
  ensureStarterWorkspace(ownerId);
  const rows = db
    .prepare(
      `SELECT id, title, folder, is_pinned, mode, created_at, updated_at
       FROM conversations WHERE owner_id = ?
       ORDER BY is_pinned DESC, updated_at DESC`
    )
    .all(ownerId) as Array<{
    id: string;
    title: string;
    folder: string;
    is_pinned: number;
    mode: string;
    created_at: string;
    updated_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    folder: r.folder,
    isPinned: Boolean(r.is_pinned),
    mode: r.mode as AssistantMode,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function createConversation(
  ownerId: string,
  title: string,
  mode: AssistantMode,
  folder = 'General'
): Conversation {
  const id = newId('conv');
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO conversations (id, owner_id, title, folder, is_pinned, mode, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, ?, ?, ?)`
  ).run(id, ownerId, title, folder, mode, now, now);
  return { id, title, folder, isPinned: false, mode, createdAt: now, updatedAt: now };
}

export function getConversation(ownerId: string, conversationId: string): Conversation | null {
  const r = db
    .prepare(
      `SELECT id, title, folder, is_pinned, mode, created_at, updated_at
       FROM conversations WHERE id = ? AND owner_id = ?`
    )
    .get(conversationId, ownerId) as
    | {
        id: string;
        title: string;
        folder: string;
        is_pinned: number;
        mode: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  if (!r) return null;
  return {
    id: r.id,
    title: r.title,
    folder: r.folder,
    isPinned: Boolean(r.is_pinned),
    mode: r.mode as AssistantMode,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function updateConversation(
  ownerId: string,
  conversationId: string,
  updates: { title?: string; folder?: string; isPinned?: boolean }
): Conversation | null {
  const existing = getConversation(ownerId, conversationId);
  if (!existing) return null;

  const title = updates.title !== undefined ? updates.title.trim() || existing.title : existing.title;
  const folder = updates.folder !== undefined ? updates.folder.trim() || existing.folder : existing.folder;
  const isPinned = updates.isPinned !== undefined ? updates.isPinned : existing.isPinned;
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE conversations SET title = ?, folder = ?, is_pinned = ?, updated_at = ?
     WHERE id = ? AND owner_id = ?`
  ).run(title, folder, isPinned ? 1 : 0, now, conversationId, ownerId);

  return { ...existing, title, folder, isPinned, updatedAt: now };
}

export function deleteConversation(ownerId: string, conversationId: string): boolean {
  const res = db
    .prepare('DELETE FROM conversations WHERE id = ? AND owner_id = ?')
    .run(conversationId, ownerId);
  return res.changes > 0;
}

export function listMessages(ownerId: string, conversationId: string): ChatMessage[] {
  const conv = getConversation(ownerId, conversationId);
  if (!conv) return [];
  const rows = db
    .prepare(
      `SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC`
    )
    .all(conversationId) as Array<{
    id: string;
    conversation_id: string;
    role: string;
    content: string;
    mode: string;
    sources_json: string | null;
    images_json: string | null;
    related_json: string | null;
    suggested_questions_json: string | null;
    code_analysis_json: string | null;
    knowledge_card_json: string | null;
    attachment_name: string | null;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    conversationId: r.conversation_id,
    role: r.role as 'user' | 'assistant',
    content: r.content,
    mode: r.mode as AssistantMode,
    sources: r.sources_json ? JSON.parse(r.sources_json) : undefined,
    images: r.images_json ? JSON.parse(r.images_json) : undefined,
    relatedTopics: r.related_json ? JSON.parse(r.related_json) : undefined,
    suggestedQuestions: r.suggested_questions_json ? JSON.parse(r.suggested_questions_json) : undefined,
    codeAnalysis: r.code_analysis_json ? JSON.parse(r.code_analysis_json) : null,
    knowledgeCard: r.knowledge_card_json ? JSON.parse(r.knowledge_card_json) : null,
    attachmentName: r.attachment_name,
    createdAt: r.created_at,
  }));
}

export function insertMessage(msg: Omit<ChatMessage, 'id' | 'createdAt'> & { createdAt?: string }): ChatMessage {
  const id = newId('msg');
  const createdAt = msg.createdAt ?? new Date().toISOString();
  db.prepare(
    `INSERT INTO messages (
      id, conversation_id, role, content, mode,
      sources_json, images_json, related_json, suggested_questions_json,
      code_analysis_json, knowledge_card_json, attachment_name, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    msg.conversationId,
    msg.role,
    msg.content,
    msg.mode,
    msg.sources ? JSON.stringify(msg.sources) : null,
    msg.images ? JSON.stringify(msg.images) : null,
    msg.relatedTopics ? JSON.stringify(msg.relatedTopics) : null,
    msg.suggestedQuestions ? JSON.stringify(msg.suggestedQuestions) : null,
    msg.codeAnalysis ? JSON.stringify(msg.codeAnalysis) : null,
    msg.knowledgeCard ? JSON.stringify(msg.knowledgeCard) : null,
    msg.attachmentName ?? null,
    createdAt
  );
  db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(createdAt, msg.conversationId);
  return { ...msg, id, createdAt };
}

export function deleteLastAssistantMessage(conversationId: string): string | null {
  const lastAssistant = db
    .prepare(
      `SELECT id FROM messages WHERE conversation_id = ? AND role = 'assistant' ORDER BY created_at DESC LIMIT 1`
    )
    .get(conversationId) as { id: string } | undefined;
  if (lastAssistant) {
    db.prepare('DELETE FROM messages WHERE id = ?').run(lastAssistant.id);
  }
  const lastUser = db
    .prepare(
      `SELECT content FROM messages WHERE conversation_id = ? AND role = 'user' ORDER BY created_at DESC LIMIT 1`
    )
    .get(conversationId) as { content: string } | undefined;
  return lastUser?.content ?? null;
}

export function deleteMessage(messageId: string): void {
  db.prepare('DELETE FROM messages WHERE id = ?').run(messageId);
}

export function listIdeas(ownerId: string): SavedIdea[] {
  ensureStarterWorkspace(ownerId);
  const rows = db
    .prepare('SELECT * FROM ideas WHERE owner_id = ? ORDER BY updated_at DESC')
    .all(ownerId) as Array<{
    id: string;
    title: string;
    content: string;
    category: string;
    tags_json: string;
    source_conversation_id: string | null;
    created_at: string;
    updated_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    content: r.content,
    category: r.category,
    tags: JSON.parse(r.tags_json || '[]'),
    sourceConversationId: r.source_conversation_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function createIdea(
  ownerId: string,
  data: { title: string; content: string; category?: string; tags?: string[]; sourceConversationId?: string | null }
): SavedIdea {
  const id = newId('idea');
  const now = new Date().toISOString();
  const category = data.category?.trim() || 'General';
  const tags = Array.isArray(data.tags) ? data.tags.slice(0, 8) : [];
  db.prepare(
    `INSERT INTO ideas (id, owner_id, title, content, category, tags_json, source_conversation_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    ownerId,
    data.title.trim(),
    data.content.trim(),
    category,
    JSON.stringify(tags),
    data.sourceConversationId ?? null,
    now,
    now
  );
  return {
    id,
    title: data.title.trim(),
    content: data.content.trim(),
    category,
    tags,
    sourceConversationId: data.sourceConversationId ?? null,
    createdAt: now,
    updatedAt: now,
  };
}

export function updateIdea(
  ownerId: string,
  ideaId: string,
  data: { title?: string; content?: string; category?: string; tags?: string[] }
): SavedIdea | null {
  const existing = db
    .prepare('SELECT * FROM ideas WHERE id = ? AND owner_id = ?')
    .get(ideaId, ownerId) as
    | {
        id: string;
        title: string;
        content: string;
        category: string;
        tags_json: string;
        source_conversation_id: string | null;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  if (!existing) return null;
  const title = data.title !== undefined ? data.title.trim() || existing.title : existing.title;
  const content = data.content !== undefined ? data.content.trim() : existing.content;
  const category = data.category !== undefined ? data.category.trim() || existing.category : existing.category;
  const tags = data.tags !== undefined ? data.tags : JSON.parse(existing.tags_json || '[]');
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE ideas SET title = ?, content = ?, category = ?, tags_json = ?, updated_at = ?
     WHERE id = ? AND owner_id = ?`
  ).run(title, content, category, JSON.stringify(tags), now, ideaId, ownerId);
  return {
    id: existing.id,
    title,
    content,
    category,
    tags,
    sourceConversationId: existing.source_conversation_id,
    createdAt: existing.created_at,
    updatedAt: now,
  };
}

export function deleteIdea(ownerId: string, ideaId: string): boolean {
  const res = db.prepare('DELETE FROM ideas WHERE id = ? AND owner_id = ?').run(ideaId, ownerId);
  return res.changes > 0;
}

export function getVersionHistory(ownerId: string): VersionHistoryState {
  ensureStarterWorkspace(ownerId);
  const row = db
    .prepare('SELECT state_json FROM version_histories WHERE owner_id = ?')
    .get(ownerId) as { state_json: string } | undefined;
  if (!row) {
    return createInitialHistory(STARTER_FILES);
  }
  return JSON.parse(row.state_json) as VersionHistoryState;
}

function saveVersionHistory(ownerId: string, state: VersionHistoryState): VersionHistoryState {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO version_histories (owner_id, state_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(owner_id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`
  ).run(ownerId, JSON.stringify(state), now);
  return state;
}

export function appendCheckpoint(
  ownerId: string,
  params: { label: string; source: Checkpoint['source']; files: WorkspaceFile[] }
): VersionHistoryState {
  const current = getVersionHistory(ownerId);
  const next = pushCheckpoint(current, {
    id: newId('cp'),
    label: params.label,
    source: params.source,
    files: params.files,
  });
  return saveVersionHistory(ownerId, next);
}

export function undoVersionHistory(ownerId: string): VersionHistoryState {
  const current = getVersionHistory(ownerId);
  return saveVersionHistory(ownerId, undoCheckpoint(current));
}

export function redoVersionHistory(ownerId: string): VersionHistoryState {
  const current = getVersionHistory(ownerId);
  return saveVersionHistory(ownerId, redoCheckpoint(current));
}

export function restoreVersionCheckpoint(ownerId: string, targetId: string): VersionHistoryState {
  const current = getVersionHistory(ownerId);
  const next = restoreCheckpoint(current, targetId, newId('cp'));
  return saveVersionHistory(ownerId, next);
}
