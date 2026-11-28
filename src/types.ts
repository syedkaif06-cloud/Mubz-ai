export type AssistantMode = 'search' | 'chat' | 'reasoning' | 'code' | 'text' | 'image';

export type ActiveTab = 'home' | 'explore' | 'library' | 'codelab' | 'versions';

export interface GroundingSource {
  title: string;
  url: string;
  snippet?: string;
}

export interface DiscoveredImage {
  title: string;
  imageUrl: string;
  thumbnailUrl: string;
  sourceUrl: string;
  sourceName: string;
  license?: string;
  description?: string;
}

export interface CodeErrorItem {
  line?: number;
  issue: string;
  fix: string;
}

export interface CodeLineExplanation {
  lines: string;
  explanation: string;
}

export interface CodeAnalysisResult {
  language: string;
  summary: string;
  syntaxErrors: CodeErrorItem[];
  logicalErrors: CodeErrorItem[];
  correctedCode: string;
  lineByLineExplanation: CodeLineExplanation[];
  performanceImprovements: string[];
  expectedOutput: string;
}

export interface KnowledgeCard {
  title: string;
  subtitle?: string;
  summary: string;
  facts: Array<{ label: string; value: string }>;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  mode: AssistantMode;
  sources?: GroundingSource[];
  images?: DiscoveredImage[];
  relatedTopics?: string[];
  suggestedQuestions?: string[];
  codeAnalysis?: CodeAnalysisResult | null;
  knowledgeCard?: KnowledgeCard | null;
  attachmentName?: string | null;
  createdAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  folder: string;
  isPinned: boolean;
  mode: AssistantMode;
  createdAt: string;
  updatedAt: string;
}

export interface SavedIdea {
  id: string;
  title: string;
  content: string;
  category: string;
  tags: string[];
  sourceConversationId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceFile {
  path: string;
  language: string;
  content: string;
}

export interface Checkpoint {
  id: string;
  label: string;
  source: 'manual' | 'auto-pre-ai' | 'ai-edit' | 'restore' | 'init';
  files: WorkspaceFile[];
  summary: string;
  parentId: string | null;
  createdAt: string;
}

export interface VersionHistoryState {
  checkpoints: Checkpoint[];
  activeCheckpointId: string;
  undoStack: string[];
  redoStack: string[];
}

export interface GitStatusInfo {
  isGitRepo: boolean;
  branch?: string;
  commits: Array<{ hash: string; message: string; date: string }>;
  changedFiles: string[];
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
}
