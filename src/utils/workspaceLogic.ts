import type { AssistantMode, Conversation, SavedIdea } from '../types';

/**
 * Validates external URLs to strictly allow http: and https: protocols.
 * Blocks javascript:, data:, vbscript:, and malformed URLs.
 */
export function isSafeHttpUrl(rawUrl: string | undefined | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isSafeAssetUrl(rawUrl: string | undefined | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/assets/') && !trimmed.includes('..')) {
    return true;
  }
  return isSafeHttpUrl(trimmed);
}

/**
 * Filters conversations by folder and search query, keeping pinned chats first
 * and sorting newest updated first.
 */
export function filterAndSortConversations(
  conversations: Conversation[],
  searchQuery: string,
  folderFilter: string
): Conversation[] {
  const q = searchQuery.trim().toLowerCase();
  const folder = folderFilter.trim();

  return conversations
    .filter((c) => {
      if (folder && folder !== 'All' && c.folder !== folder) {
        return false;
      }
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.folder.toLowerCase().includes(q) ||
        c.mode.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (a.isPinned !== b.isPinned) {
        return a.isPinned ? -1 : 1;
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
}

export function filterIdeas(
  ideas: SavedIdea[],
  searchQuery: string,
  categoryFilter: string
): SavedIdea[] {
  const q = searchQuery.trim().toLowerCase();
  const cat = categoryFilter.trim();

  return ideas
    .filter((idea) => {
      if (cat && cat !== 'All' && idea.category !== cat) {
        return false;
      }
      if (!q) return true;
      return (
        idea.title.toLowerCase().includes(q) ||
        idea.content.toLowerCase().includes(q) ||
        idea.tags.some((t) => t.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

/**
 * Generates a concise title from a user prompt.
 */
export function deriveConversationTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New Conversation';
  if (cleaned.length <= 46) return cleaned;
  return `${cleaned.slice(0, 44).trimEnd()}...`;
}

/**
 * Converts a natural-language image request into the exact subject used for
 * Wikipedia and Wikimedia searches.
 */
export function cleanImageSearchQuery(prompt: string): string {
  let cleaned = prompt
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  cleaned = cleaned
    .replace(
      /^(?:please\s+)?(?:show|find|get|search|give)\s+(?:me\s+)?(?:some\s+)?(?:photos?|pictures?|images?|verified\s+photos?)\s+(?:of|for)\s+/i,
      ''
    )
    .replace(
      /^(?:please\s+)?(?:who\s+is|what\s+is|tell\s+me\s+(?:about|who))\s+/i,
      ''
    )
    .replace(/\s+(?:photos?|pictures?|images?)$/i, '')
    .replace(/^[?!.:\s]+|[?!.:\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned.slice(0, 160);
}

/**
 * Extracts the first fenced code block from markdown text if present.
 */
export function extractFirstCodeBlock(markdown: string): { language: string; code: string } | null {
  const match = markdown.match(/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/);
  if (!match) return null;
  return {
    language: (match[1] || 'plaintext').toLowerCase(),
    code: match[2].trimEnd(),
  };
}

/**
 * Smart Intent Router: upgrades pasted code / debugging requests to 'code' mode,
 * and skips unnecessary web/image scraping for short casual greetings so replies feel instant.
 */
export function detectSmartIntent(
  prompt: string,
  selectedMode: AssistantMode
): AssistantMode {
  const trimmed = prompt.trim();
  if (!trimmed) return selectedMode;

  // Respect explicit specialized modes chosen by the user
  if (selectedMode !== 'search' && selectedMode !== 'chat') {
    return selectedMode;
  }

  // Detect pasted code or explicit debugging/code-fix requests
  const looksLikeCode =
    /```[\s\S]+```/.test(trimmed) ||
    /\b(def\s+\w+\(|function\s+\w+\(|const\s+\w+\s*=|let\s+\w+\s*=|public\s+static\s+void|#include\s*<|console\.log\(|System\.out\.println)\b/.test(
      trimmed
    ) ||
    (/\b(print\(|for\s+\w+\s+in\s+|while\s*\(|if\s*\(|return\s+)/.test(trimmed) &&
      /[{};:=]/.test(trimmed) &&
      trimmed.includes('\n')) ||
    /\b(fix this code|debug this|syntax error|logical error|find the bug in)\b/i.test(trimmed);

  if (looksLikeCode) {
    return 'code';
  }

  // Fast conversational path for casual greetings or MUBZ AI identity/developer questions in search mode
  const isCasualGreeting =
    /^(hi|hello|hey|yo|good morning|good afternoon|good evening|how are you|thanks|thank you|who are you|what can you do)[!?. ]*$/i.test(
      trimmed
    );
  const isMubzIdentityQuery =
    /\b(who\s+(is\s+the\s+)?(developer|creator|founder|author|maker|owner)\s+(of\s+)?mubz|who\s+(developed|built|created|made)\s+(mubz|you)|syed\s+mohammad\s+kaif)\b/i.test(
      trimmed
    );
  if ((isCasualGreeting || isMubzIdentityQuery) && selectedMode === 'search') {
    return 'chat';
  }

  return selectedMode;
}

/**
 * Safely parses JSON even if wrapped in markdown code fences or surrounded by prose.
 */
export function extractJsonObject<T>(rawText: string): T | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim()) as T;
      } catch {
        // continue
      }
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

const META_START_TAG = '<<<MUBZ_META>>>';

/**
 * Strips complete or partially streamed <<<MUBZ_META>>> trailer markers
 * from live assistant output so raw metadata JSON never flickers in the UI.
 */
export function stripStreamingMetaTrailer(rawText: string): string {
  const fullIdx = rawText.indexOf(META_START_TAG);
  if (fullIdx !== -1) {
    return rawText.slice(0, fullIdx).trimEnd();
  }
  for (let len = META_START_TAG.length - 1; len >= 1; len--) {
    const prefix = META_START_TAG.slice(0, len);
    if (rawText.endsWith(prefix)) {
      return rawText.slice(0, rawText.length - len).trimEnd();
    }
  }
  return rawText;
}

export interface ParsedSseEvent {
  event: string;
  data: string;
}

/**
 * Parses buffered SSE text frames across arbitrary network chunk boundaries.
 */
export function parseSseChunkBuffer(buffer: string): {
  events: ParsedSseEvent[];
  remainder: string;
} {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const frames = normalized.split('\n\n');
  const remainder = frames.pop() ?? '';
  const events: ParsedSseEvent[] = [];

  for (const frame of frames) {
    if (!frame.trim()) continue;
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of frame.split('\n')) {
      if (line.startsWith(':')) continue; // SSE comment / keepalive
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim() || 'message';
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).replace(/^ /, ''));
      }
    }

    if (dataLines.length > 0) {
      events.push({ event: eventName, data: dataLines.join('\n') });
    }
  }

  return { events, remainder };
}

