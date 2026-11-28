import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AssistantMode,
  ChatMessage,
  CodeAnalysisResult,
  DiscoveredImage,
  GroundingSource,
  KnowledgeCard,
  WorkspaceFile,
} from '../src/types.ts';
import {
  cleanImageSearchQuery,
  detectSmartIntent,
  extractJsonObject,
  isSafeHttpUrl,
  stripStreamingMetaTrailer,
} from '../src/utils/workspaceLogic.ts';
import {
  FOUNDER_DISCOVERED_IMAGES,
  FOUNDER_KNOWLEDGE_CARD,
  FOUNDER_PROFILE,
} from '../src/data/founderProfile.ts';

let googleSearchBlockedUntil = 0;
const primaryQuotaUntilByModel = new Map<string, number>();

function parseRetryDelayMs(err: unknown): number {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const match = raw.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  if (match?.[1]) {
    const sec = Number(match[1]);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.min(Math.max(sec * 1000, 60_000), 60 * 60_000);
    }
  }
  return 15 * 60_000;
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      fetch: globalThis.fetch,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('"code":429') || raw.includes('429')) {
    return 'Gemini API quota reached (429). Please check your plan or select a billing-enabled API key in Settings > Secrets, then try again.';
  }
  if (raw.includes('UNAVAILABLE') || raw.includes('"code":503') || lower.includes('high demand')) {
    return 'MUBZ AI model is experiencing temporary high demand (503). Please click Retry in a few seconds.';
  }
  if (raw.includes('DEADLINE_EXCEEDED') || raw.includes('504') || lower.includes('timeout') || lower.includes('aborted')) {
    return 'MUBZ AI took too long to respond. Please click Retry.';
  }
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return 'Gemini API key was rejected. Please verify your key in Settings > Secrets.';
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return 'Requested Gemini model is unavailable. Please verify model configuration.';
  }
  return raw.length > 220 ? `${raw.slice(0, 217)}...` : raw || 'AI request failed.';
}

function isQuotaError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  return raw.includes('RESOURCE_EXHAUSTED') || raw.includes('"code":429') || raw.includes('429');
}

function isTransientError(err: unknown): boolean {
  const name = err instanceof Error ? err.name : '';
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  return (
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('"code":503') ||
    lower.includes('high demand') ||
    raw.includes('504') ||
    lower.includes('timeout') ||
    lower.includes('aborted') ||
    raw.includes('DEADLINE_EXCEEDED') ||
    raw.includes('ECONNRESET') ||
    raw.includes('ETIMEDOUT') ||
    lower.includes('fetch failed')
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timeout after ${ms}ms`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function generateContentResilient(
  ai: GoogleGenAI,
  params: {
    model: string;
    contents: unknown;
    config?: Record<string, unknown>;
    timeoutMs?: number;
  }
) {
  const primaryTimeout = params.timeoutMs ?? 7000;
  let lastErr: unknown = null;

  const quotaUntil = primaryQuotaUntilByModel.get(params.model) ?? 0;
  const skipPrimary =
    Date.now() < quotaUntil &&
    params.model !== 'gemini-3.1-flash-lite' &&
    !params.config?.tools;

  if (!skipPrimary) {
    try {
      return await withTimeout(
        ai.models.generateContent({
          model: params.model,
          contents: params.contents as never,
          config: {
            ...(params.config ?? {}),
            abortSignal: AbortSignal.timeout(primaryTimeout + 1000),
          } as never,
        }),
        primaryTimeout,
        params.model
      );
    } catch (err) {
      lastErr = err;
      if (isQuotaError(err)) {
        primaryQuotaUntilByModel.set(params.model, Date.now() + parseRetryDelayMs(err));
      }
    }
  } else {
    lastErr = new Error('PRIMARY_COOLDOWN_ACTIVE');
  }

  // Fall back immediately to fast non-paid gemini-3.1-flash-lite on quota (429), cooldown, high demand (503), or timeout/abort
  if (
    (skipPrimary || isQuotaError(lastErr) || isTransientError(lastErr)) &&
    params.model !== 'gemini-3.1-flash-lite' &&
    !params.config?.tools
  ) {
    const fallbackConfig: Record<string, unknown> = { ...(params.config ?? {}) };
    delete fallbackConfig.thinkingConfig;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await withTimeout(
          ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: params.contents as never,
            config: {
              ...fallbackConfig,
              abortSignal: AbortSignal.timeout(10000),
            } as never,
          }),
          9000,
          'gemini-3.1-flash-lite'
        );
      } catch (err) {
        lastErr = err;
        if (isTransientError(err) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 300));
          continue;
        }
        break;
      }
    }
  } else if (isTransientError(lastErr)) {
    await new Promise((r) => setTimeout(r, 350));
    return await withTimeout(
      ai.models.generateContent({
        model: params.model,
        contents: params.contents as never,
        config: {
          ...(params.config ?? {}),
          abortSignal: AbortSignal.timeout(primaryTimeout + 2000),
        } as never,
      }),
      primaryTimeout + 1500,
      params.model
    );
  }

  throw lastErr;
}

interface StreamCollectedResult {
  text: string;
  groundingChunks: Array<{ web?: { uri?: string; title?: string } }>;
}

async function consumeStreamWithFirstChunkTimeout(
  ai: GoogleGenAI,
  params: {
    model: string;
    contents: unknown;
    config?: Record<string, unknown>;
    firstChunkTimeoutMs?: number;
    signal?: AbortSignal;
    onRawText: (fullRawTextSoFar: string) => void;
  }
): Promise<StreamCollectedResult> {
  const firstChunkTimeoutMs = params.firstChunkTimeoutMs ?? 7000;
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (params.signal) {
    if (params.signal.aborted) {
      controller.abort();
    } else {
      params.signal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  let stage = 'init';
  let receivedAnyChunk = false;
  const firstChunkTimer = setTimeout(() => {
    if (!receivedAnyChunk) {
      controller.abort(
        new Error(`${params.model} first-chunk timeout at ${stage} after ${firstChunkTimeoutMs}ms`)
      );
    }
  }, firstChunkTimeoutMs);

  // Generous 120s hard ceiling so multi-paragraph long-form answers never drop
  const hardTimeoutTimer = setTimeout(() => {
    controller.abort(new Error(`${params.model} stream exceeded 120000ms`));
  }, 120000);

  let fullText = '';
  const groundingChunks: Array<{ web?: { uri?: string; title?: string } }> = [];

  try {
    stage = 'opening_stream';
    const stream = await ai.models.generateContentStream({
      model: params.model,
      contents: params.contents as never,
      config: {
        ...(params.config ?? {}),
        abortSignal: controller.signal,
      } as never,
    });

    stage = 'reading_chunks';
    for await (const chunk of stream) {
      if (!receivedAnyChunk) {
        receivedAnyChunk = true;
        clearTimeout(firstChunkTimer);
      }
      const delta = chunk.text ?? '';
      if (delta) {
        fullText += delta;
        params.onRawText(fullText);
      }
      const chunkGrounding = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (Array.isArray(chunkGrounding) && chunkGrounding.length > 0) {
        groundingChunks.push(...chunkGrounding);
      }
    }

    return { text: fullText, groundingChunks };
  } finally {
    clearTimeout(firstChunkTimer);
    clearTimeout(hardTimeoutTimer);
    if (params.signal) {
      params.signal.removeEventListener('abort', onParentAbort);
    }
  }
}

async function generateContentStreamResilient(
  ai: GoogleGenAI,
  params: {
    model: string;
    contents: unknown;
    config?: Record<string, unknown>;
    firstChunkTimeoutMs?: number;
    signal?: AbortSignal;
    onRawText: (fullRawTextSoFar: string) => void;
  }
): Promise<StreamCollectedResult> {
  let lastErr: unknown = null;
  let emittedText = false;

  const trackAndEmit = (fullText: string) => {
    if (fullText.length > 0) emittedText = true;
    params.onRawText(fullText);
  };

  const quotaUntil = primaryQuotaUntilByModel.get(params.model) ?? 0;
  const skipPrimary =
    Date.now() < quotaUntil &&
    params.model !== 'gemini-3.1-flash-lite' &&
    !params.config?.tools;

  if (!skipPrimary) {
    try {
      return await consumeStreamWithFirstChunkTimeout(ai, {
        ...params,
        onRawText: trackAndEmit,
      });
    } catch (err) {
      lastErr = err;
      if (isQuotaError(err)) {
        primaryQuotaUntilByModel.set(params.model, Date.now() + parseRetryDelayMs(err));
      }
      // If chunks already streamed to the user and client disconnected, stop immediately
      if (emittedText || params.signal?.aborted) {
        throw err;
      }
    }
  } else {
    lastErr = new Error('PRIMARY_COOLDOWN_ACTIVE');
  }

  // Fallback to fast gemini-3.1-flash-lite stream before any tokens are emitted
  if (
    !emittedText &&
    !params.signal?.aborted &&
    (skipPrimary || isQuotaError(lastErr) || isTransientError(lastErr)) &&
    params.model !== 'gemini-3.1-flash-lite' &&
    !params.config?.tools
  ) {
    const fallbackConfig: Record<string, unknown> = { ...(params.config ?? {}) };
    delete fallbackConfig.thinkingConfig;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await consumeStreamWithFirstChunkTimeout(ai, {
          model: 'gemini-3.1-flash-lite',
          contents: params.contents,
          config: fallbackConfig,
          firstChunkTimeoutMs: 9000,
          signal: params.signal,
          onRawText: trackAndEmit,
        });
      } catch (err) {
        lastErr = err;
        if (!emittedText && !params.signal?.aborted && isTransientError(err) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 300));
          continue;
        }
        break;
      }
    }
  }

  throw lastErr;
}

export interface AiQueryResult {
  effectiveMode: AssistantMode;
  content: string;
  sources: GroundingSource[];
  images: DiscoveredImage[];
  relatedTopics: string[];
  suggestedQuestions: string[];
  codeAnalysis: CodeAnalysisResult | null;
  knowledgeCard: KnowledgeCard | null;
}

export async function fetchSearchSuggestions(query: string): Promise<string[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  try {
    const url = new URL('https://en.wikipedia.org/w/api.php');
    url.searchParams.set('action', 'opensearch');
    url.searchParams.set('search', clean);
    url.searchParams.set('limit', '5');
    url.searchParams.set('namespace', '0');
    url.searchParams.set('format', 'json');

    const resp = await fetch(url.toString(), {
      headers: { 'User-Agent': 'MUBZ-AI-Search/1.0 (educational-assistant)' },
      signal: AbortSignal.timeout(1200),
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as unknown;
    if (Array.isArray(data) && Array.isArray(data[1])) {
      return data[1].filter((item): item is string => typeof item === 'string').slice(0, 5);
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Fetches real, verified web/encyclopedia extracts and source links from Wikipedia & DuckDuckGo
 * when Google Search grounding tool quota is unavailable. Never fabricates URLs or facts.
 */
async function fetchVerifiedWebContext(query: string): Promise<{
  contextSnippets: string;
  sources: GroundingSource[];
}> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return { contextSnippets: '', sources: [] };

  const sources: GroundingSource[] = [];
  const snippets: string[] = [];
  const seenUrls = new Set<string>();

  try {
    const wikiUrl = new URL('https://en.wikipedia.org/w/api.php');
    wikiUrl.searchParams.set('action', 'query');
    wikiUrl.searchParams.set('generator', 'search');
    wikiUrl.searchParams.set('gsrsearch', cleanQuery);
    wikiUrl.searchParams.set('gsrlimit', '2');
    wikiUrl.searchParams.set('prop', 'extracts|info');
    wikiUrl.searchParams.set('exintro', '1');
    wikiUrl.searchParams.set('explaintext', '1');
    wikiUrl.searchParams.set('exsentences', '4');
    wikiUrl.searchParams.set('inprop', 'url');
    wikiUrl.searchParams.set('format', 'json');

    const wikiResp = await fetch(wikiUrl.toString(), {
      headers: { 'User-Agent': 'MUBZ-AI-Search/1.0 (educational-assistant)' },
      signal: AbortSignal.timeout(3000),
    });

    if (wikiResp.ok) {
      const data = (await wikiResp.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              title?: string;
              fullurl?: string;
              extract?: string;
              index?: number;
            }
          >;
        };
      };
      const pages = Object.values(data.query?.pages ?? {}).sort(
        (a, b) => (a.index ?? 99) - (b.index ?? 99)
      );
      for (const page of pages) {
        const pageUrl =
          page.fullurl ||
          `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title || cleanQuery)}`;
        if (page.title && isSafeHttpUrl(pageUrl) && !seenUrls.has(pageUrl)) {
          seenUrls.add(pageUrl);
          sources.push({ title: `${page.title} — Wikipedia`, url: pageUrl });
          if (page.extract) {
            snippets.push(`[Source: ${page.title} (${pageUrl})]\n${page.extract.trim()}`);
          }
        }
      }
    }
  } catch {
    // Continue to DuckDuckGo instant answer
  }

  try {
    const ddgUrl = new URL('https://api.duckduckgo.com/');
    ddgUrl.searchParams.set('q', cleanQuery);
    ddgUrl.searchParams.set('format', 'json');
    ddgUrl.searchParams.set('no_html', '1');
    ddgUrl.searchParams.set('skip_disambig', '1');

    const ddgResp = await fetch(ddgUrl.toString(), {
      headers: { 'User-Agent': 'MUBZ-AI-Search/1.0 (educational-assistant)' },
      signal: AbortSignal.timeout(2500),
    });

    if (ddgResp.ok) {
      const ddg = (await ddgResp.json()) as {
        Heading?: string;
        AbstractText?: string;
        AbstractURL?: string;
        AbstractSource?: string;
      };
      if (ddg.AbstractURL && isSafeHttpUrl(ddg.AbstractURL) && !seenUrls.has(ddg.AbstractURL)) {
        seenUrls.add(ddg.AbstractURL);
        sources.push({
          title: `${ddg.Heading || cleanQuery} — ${ddg.AbstractSource || 'Reference'}`,
          url: ddg.AbstractURL,
        });
      }
      if (ddg.AbstractText) {
        snippets.push(`[Instant Reference: ${ddg.AbstractSource || 'Web'}]\n${ddg.AbstractText}`);
      }
    }
  } catch {
    // Ignore optional DDG timeout
  }

  return {
    contextSnippets: snippets.join('\n\n'),
    sources: sources.slice(0, 5),
  };
}

/**
 * Fetches real, verified images from Wikimedia Commons & Wikipedia public REST APIs.
 * Never fabricates URLs or claims unverified images.
 */
export async function fetchVerifiedImages(query: string, limit = 6): Promise<DiscoveredImage[]> {
  const cleanQuery = cleanImageSearchQuery(query);
  if (!cleanQuery) return [];

  const results: DiscoveredImage[] = [];
  const seenUrls = new Set<string>();

  try {
    // 1. Resolve the exact Wikipedia title first. This avoids broad full-text
    // search returning a similarly named person or an unrelated topic.
    const wikiUrl = new URL('https://en.wikipedia.org/w/api.php');
    wikiUrl.searchParams.set('action', 'query');
    wikiUrl.searchParams.set('titles', cleanQuery);
    wikiUrl.searchParams.set('redirects', '1');
    wikiUrl.searchParams.set('prop', 'pageimages|info');
    wikiUrl.searchParams.set('inprop', 'url');
    wikiUrl.searchParams.set('piprop', 'thumbnail|original');
    wikiUrl.searchParams.set('pithumbsize', '640');
    wikiUrl.searchParams.set('format', 'json');

    const wikiResp = await fetch(wikiUrl.toString(), {
      headers: { 'User-Agent': 'MUBZ-AI-Search/1.0 (educational-assistant)' },
      signal: AbortSignal.timeout(2500),
    });

    if (wikiResp.ok) {
      const data = (await wikiResp.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              title?: string;
              fullurl?: string;
              thumbnail?: { source?: string };
              original?: { source?: string };
            }
          >;
        };
      };
      const pages = Object.values(data.query?.pages ?? {});
      for (const page of pages) {
        const thumb = page.thumbnail?.source;
        const orig = page.original?.source || thumb;
        const pageUrl = page.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title || cleanQuery)}`;
        if (thumb && orig && isSafeHttpUrl(thumb) && isSafeHttpUrl(pageUrl) && !seenUrls.has(thumb)) {
          seenUrls.add(thumb);
          results.push({
            title: page.title || cleanQuery,
            imageUrl: orig,
            thumbnailUrl: thumb,
            sourceUrl: pageUrl,
            sourceName: 'Wikipedia',
            license: 'Wikimedia Commons / Wikipedia',
            description: `Verified Wikipedia reference image for ${page.title || cleanQuery}`,
          });
        }
      }
    }
  } catch {
    // Continue to Wikimedia Commons fallback
  }

  if (results.length < limit) {
    try {
      const commonsUrl = new URL('https://commons.wikimedia.org/w/api.php');
      commonsUrl.searchParams.set('action', 'query');
      commonsUrl.searchParams.set('generator', 'search');
      commonsUrl.searchParams.set('gsrnamespace', '6'); // File: namespace
      commonsUrl.searchParams.set('gsrsearch', `"${cleanQuery}" filetype:bitmap`);
      commonsUrl.searchParams.set('gsrlimit', String(limit));
      commonsUrl.searchParams.set('prop', 'imageinfo');
      commonsUrl.searchParams.set('iiprop', 'url|extmetadata');
      commonsUrl.searchParams.set('iiurlwidth', '640');
      commonsUrl.searchParams.set('format', 'json');

      const commonsResp = await fetch(commonsUrl.toString(), {
        headers: { 'User-Agent': 'MUBZ-AI-Search/1.0 (educational-assistant)' },
        signal: AbortSignal.timeout(2500),
      });

      if (commonsResp.ok) {
        const data = (await commonsResp.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                title?: string;
                imageinfo?: Array<{
                  url?: string;
                  thumburl?: string;
                  descriptionurl?: string;
                  extmetadata?: {
                    LicenseShortName?: { value?: string };
                    ImageDescription?: { value?: string };
                  };
                }>;
              }
            >;
          };
        };

        for (const page of Object.values(data.query?.pages ?? {})) {
          if (results.length >= limit) break;
          const info = page.imageinfo?.[0];
          const thumb = info?.thumburl || info?.url;
          const orig = info?.url || thumb;
          const src = info?.descriptionurl;
          const rawDesc = info?.extmetadata?.ImageDescription?.value || '';
          const plainDesc = rawDesc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          const normalizedSubject = cleanQuery
            .normalize('NFKC')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();
          const subjectWords = normalizedSubject.split(' ').filter((word) => word.length > 2);
          const candidateText = `${page.title || ''} ${plainDesc}`
            .replace(/[_-]+/g, ' ')
            .normalize('NFKC')
            .toLowerCase();
          const matchesSubject =
            subjectWords.length === 0 ||
            subjectWords.every((word) => candidateText.includes(word));
          if (
            thumb &&
            orig &&
            src &&
            isSafeHttpUrl(thumb) &&
            isSafeHttpUrl(src) &&
            !seenUrls.has(thumb) &&
            matchesSubject &&
            !/\.svg$/i.test(orig)
          ) {
            seenUrls.add(thumb);
            results.push({
              title: (page.title || cleanQuery).replace(/^File:/, '').replace(/\.[^.]+$/, ''),
              imageUrl: orig,
              thumbnailUrl: thumb,
              sourceUrl: src,
              sourceName: 'Wikimedia Commons',
              license: info?.extmetadata?.LicenseShortName?.value || 'Open License',
              description: plainDesc ? plainDesc.slice(0, 140) : undefined,
            });
          }
        }
      }
    } catch {
      // Return whatever verified images were found
    }
  }

  return results.slice(0, limit);
}

function parseMetaTrailer(rawText: string): {
  cleanedText: string;
  relatedTopics: string[];
  suggestedQuestions: string[];
  knowledgeCard: KnowledgeCard | null;
} {
  const startTag = '<<<MUBZ_META>>>';
  const endTag = '<<<END_MUBZ_META>>>';
  const startIdx = rawText.indexOf(startTag);
  const endIdx = rawText.indexOf(endTag);

  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return {
      cleanedText: rawText.trim(),
      relatedTopics: [],
      suggestedQuestions: [],
      knowledgeCard: null,
    };
  }

  const jsonBlock = rawText.slice(startIdx + startTag.length, endIdx).trim();
  const cleanedText = (rawText.slice(0, startIdx) + rawText.slice(endIdx + endTag.length)).trim();

  try {
    const parsed = JSON.parse(jsonBlock) as {
      relatedTopics?: unknown;
      suggestedQuestions?: unknown;
      knowledgeCard?: KnowledgeCard | null;
    };
    const relatedTopics = Array.isArray(parsed.relatedTopics)
      ? parsed.relatedTopics.filter((x): x is string => typeof x === 'string').slice(0, 6)
      : [];
    const suggestedQuestions = Array.isArray(parsed.suggestedQuestions)
      ? parsed.suggestedQuestions.filter((x): x is string => typeof x === 'string').slice(0, 4)
      : [];
    const knowledgeCard =
      parsed.knowledgeCard && typeof parsed.knowledgeCard.title === 'string'
        ? {
            title: parsed.knowledgeCard.title,
            subtitle: parsed.knowledgeCard.subtitle,
            summary: parsed.knowledgeCard.summary || '',
            facts: Array.isArray(parsed.knowledgeCard.facts)
              ? parsed.knowledgeCard.facts.slice(0, 6)
              : [],
          }
        : null;
    return { cleanedText, relatedTopics, suggestedQuestions, knowledgeCard };
  } catch {
    return {
      cleanedText: cleanedText || rawText.trim(),
      relatedTopics: [],
      suggestedQuestions: [],
      knowledgeCard: null,
    };
  }
}

function formatHistoryForGemini(history: ChatMessage[]) {
  return history.slice(-10).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
}

export async function runAiQuery(params: {
  prompt: string;
  mode: AssistantMode;
  history: ChatMessage[];
  attachmentText?: string;
  attachmentName?: string;
}): Promise<AiQueryResult> {
  const ai = getAiClient();
  const effectiveMode = params.attachmentText
    ? params.mode
    : detectSmartIntent(params.prompt, params.mode);

  const userMessageText = params.attachmentText
    ? `${params.prompt}\n\n[Attached File: ${params.attachmentName || 'file'}]\n\`\`\`\n${params.attachmentText.slice(0, 12000)}\n\`\`\``
    : params.prompt;

  // Dedicated structured Code Analysis mode
  if (effectiveMode === 'code') {
    const response = await generateContentResilient(ai, {
      model: 'gemini-4-hydrogen',
      timeoutMs: 6500,
      contents: [
        ...formatHistoryForGemini(params.history),
        { role: 'user', parts: [{ text: userMessageText }] },
      ],
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction: `You are MUBZ AI Coding Assistant (developed by Syed Mohammad Kaif).
Be concise and directly answer what the user asked—avoid unnecessary filler or unrelated commentary.
Analyze the user code or programming question accurately and return ONLY valid JSON matching this exact structure:
{
  "language": "string (detected programming language)",
  "summary": "string (concise, direct explanation of the exact issue and fix)",
  "syntaxErrors": [{"line": 1, "issue": "string", "fix": "string"}],
  "logicalErrors": [{"issue": "string", "fix": "string"}],
  "correctedCode": "string (complete working corrected code)",
  "lineByLineExplanation": [{"lines": "1-2", "explanation": "string"}],
  "performanceImprovements": ["string"],
  "expectedOutput": "string",
  "relatedTopics": ["string"],
  "suggestedQuestions": ["string"]
}`,
        responseMimeType: 'application/json',
      },
    });

    const parsed =
      extractJsonObject<
        CodeAnalysisResult & {
          relatedTopics?: string[];
          suggestedQuestions?: string[];
        }
      >(response.text ?? '') ?? ({} as Partial<CodeAnalysisResult> & {
        relatedTopics?: string[];
        suggestedQuestions?: string[];
      });

    const analysis: CodeAnalysisResult = {
      language: parsed.language || 'code',
      summary: parsed.summary || (response.text?.trim() || 'Code analysis complete.'),
      syntaxErrors: Array.isArray(parsed.syntaxErrors) ? parsed.syntaxErrors : [],
      logicalErrors: Array.isArray(parsed.logicalErrors) ? parsed.logicalErrors : [],
      correctedCode: parsed.correctedCode || '',
      lineByLineExplanation: Array.isArray(parsed.lineByLineExplanation)
        ? parsed.lineByLineExplanation
        : [],
      performanceImprovements: Array.isArray(parsed.performanceImprovements)
        ? parsed.performanceImprovements
        : [],
      expectedOutput: parsed.expectedOutput || '',
    };

    return {
      effectiveMode,
      content: analysis.summary,
      sources: [],
      images: [],
      relatedTopics: Array.isArray(parsed.relatedTopics) ? parsed.relatedTopics.slice(0, 5) : [],
      suggestedQuestions: Array.isArray(parsed.suggestedQuestions)
        ? parsed.suggestedQuestions.slice(0, 3)
        : [],
      codeAnalysis: analysis,
      knowledgeCard: null,
    };
  }

  // Image Discovery mode or Search mode both fetch verified Wikimedia/Wikipedia images
  const shouldFetchImages = effectiveMode === 'search' || effectiveMode === 'image';
  const useGoogleSearch = effectiveMode === 'search' || effectiveMode === 'image';

  const isFounderQuery =
    /\b(syed\s+mohammad\s+kaif|who\s+(is\s+the\s+)?(developer|creator|founder|author|maker|owner)\s+(of\s+)?mubz|founder\s+(and\s+developer\s+)?(details|bio|profile)?\s*(of\s+)?mubz|who\s+(developed|built|created|founded|made)\s+(mubz|you))\b/i.test(
      params.prompt
    );

  const identityRule = `Identity & Founder Bio:
MUBZ AI was founded, designed, and developed by ${FOUNDER_PROFILE.name} (${FOUNDER_PROFILE.location}, email: ${FOUNDER_PROFILE.email}).
- Education: ${FOUNDER_PROFILE.education.degree} (${FOUNDER_PROFILE.education.status}).
- Summary: ${FOUNDER_PROFILE.summary}
- Experience: ${FOUNDER_PROFILE.experience.join(' ')}
- Technical Skills: ${FOUNDER_PROFILE.technicalSkills.join(', ')}.
- Professional Skills: ${FOUNDER_PROFILE.professionalSkills.join(', ')}.
- Goal: ${FOUNDER_PROFILE.goal}
If asked briefly who developed MUBZ AI, answer concisely (${FOUNDER_PROFILE.name}). If asked for founder/developer bio or full details, present these exact verified details cleanly.`;

  const concisenessRule =
    'Precision Rule: Give direct, point-to-point ("what-to-what") answers tailored strictly to what the user asked. Do NOT add unnecessary filler intros, unwanted background stories, or tangential details the user did not ask for. Keep formatting crisp and scannable unless the user explicitly asks for a deep dive.';

  const systemInstruction =
    effectiveMode === 'search' || effectiveMode === 'image'
      ? `You are MUBZ AI, an Intelligent Search & Knowledge Assistant.
${identityRule}
${concisenessRule}
Rules:
1. Answer strictly using verified grounded search results or reference extracts provided, distinguishing verified facts from general AI explanations. Never invent URLs, sources, or citations.
2. Focus strictly on the exact subject the user asked about—skip unrelated side topics or trivia.
3. For people or entity queries (e.g., "Who is Virat Kohli?"), give only key direct facts: concise bio/role, career highlights, major achievements, and main teams/affiliations.
4. At the very end of your response, append a single metadata block wrapped EXACTLY in <<<MUBZ_META>>> and <<<END_MUBZ_META>>> containing valid JSON with:
   - "relatedTopics": array of 4 short clickable related topics
   - "suggestedQuestions": array of 3 concise clickable follow-up questions
   - "knowledgeCard": object or null. For a specific person, place, or entity, provide {"title": "...", "subtitle": "...", "summary": "1 crisp sentence", "facts": [{"label": "...", "value": "..."}]} (max 4 concise facts).`
      : effectiveMode === 'text'
        ? `You are MUBZ AI Text & Writing Studio. ${identityRule} ${concisenessRule} Help the user draft, fix grammar, rewrite, summarize, or translate directly without extra preamble. Append <<<MUBZ_META>>>{"relatedTopics":[...],"suggestedQuestions":[...],"knowledgeCard":null}<<<END_MUBZ_META>>> at the end.`
        : `You are MUBZ AI Assistant. ${identityRule} ${concisenessRule} Maintain conversation context and format cleanly in Markdown only when helpful. At the very end, append <<<MUBZ_META>>>{"relatedTopics":[...],"suggestedQuestions":[...],"knowledgeCard":null}<<<END_MUBZ_META>>> with 3-4 related topics and 2-3 follow-up questions.`;

  const baseConfig: Record<string, unknown> = {
    systemInstruction,
    thinkingConfig: {
      thinkingLevel:
        effectiveMode === 'reasoning' ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
    },
  };

  const imagesPromise = shouldFetchImages ? fetchVerifiedImages(params.prompt, 6) : Promise.resolve([]);
  const webCtxPromise = useGoogleSearch
    ? fetchVerifiedWebContext(params.prompt)
    : Promise.resolve({ contextSnippets: '', sources: [] as GroundingSource[] });
  const sources: GroundingSource[] = [];
  const seenUrls = new Set<string>();
  let aiResponse;

  const runGroundedFallbackSearch = async () => {
    const webCtx = await webCtxPromise;
    for (const src of webCtx.sources) {
      if (!seenUrls.has(src.url)) {
        seenUrls.add(src.url);
        sources.push(src);
      }
    }
    const groundedPrompt = webCtx.contextSnippets
      ? `${userMessageText}\n\n[Verified Reference Extracts Retrieved From Wikipedia & Web Knowledge Base]:\n${webCtx.contextSnippets}\n\nUse the verified extracts above alongside your knowledge, and clearly distinguish verified reference facts from general AI explanations.`
      : userMessageText;

    return generateContentResilient(ai, {
      model: 'gemini-4-hydrogen',
      contents: [
        ...formatHistoryForGemini(params.history),
        { role: 'user', parts: [{ text: groundedPrompt }] },
      ],
      config: baseConfig,
    });
  };

  if (useGoogleSearch) {
    const primaryCooldown = primaryQuotaUntilByModel.get('gemini-4-hydrogen') ?? 0;
    if (Date.now() < googleSearchBlockedUntil || Date.now() < primaryCooldown) {
      // Fast path: skip known-exhausted/timed-out googleSearch tool and use verified web context directly
      aiResponse = await runGroundedFallbackSearch();
    } else {
      try {
        aiResponse = await withTimeout(
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: [
              ...formatHistoryForGemini(params.history),
              { role: 'user', parts: [{ text: userMessageText }] },
            ],
            config: {
              ...baseConfig,
              tools: [{ googleSearch: {} }],
              abortSignal: AbortSignal.timeout(4500),
            } as never,
          }),
          4800,
          'googleSearch'
        );
      } catch (err) {
        if (isQuotaError(err)) {
          const delayMs = parseRetryDelayMs(err);
          googleSearchBlockedUntil = Date.now() + delayMs;
          primaryQuotaUntilByModel.set('gemini-4-hydrogen', Date.now() + delayMs);
        } else if (isTransientError(err)) {
          googleSearchBlockedUntil = Date.now() + 5 * 60_000;
        }
        aiResponse = await runGroundedFallbackSearch();
      }
    }
  } else {
    aiResponse = await generateContentResilient(ai, {
      model: 'gemini-4-hydrogen',
      contents: [
        ...formatHistoryForGemini(params.history),
        { role: 'user', parts: [{ text: userMessageText }] },
      ],
      config: baseConfig,
    });
  }

  const verifiedImages = isFounderQuery
    ? FOUNDER_DISCOVERED_IMAGES
    : await imagesPromise;
  const rawText = aiResponse.text ?? '';
  const { cleanedText, relatedTopics, suggestedQuestions, knowledgeCard } =
    parseMetaTrailer(rawText);

  if (!cleanedText) {
    throw new Error('MUBZ AI returned an empty answer. Please click Retry.');
  }

  const groundingChunks = aiResponse.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  for (const chunk of groundingChunks) {
    const uri = chunk.web?.uri;
    const title = chunk.web?.title;
    if (uri && isSafeHttpUrl(uri) && !seenUrls.has(uri)) {
      seenUrls.add(uri);
      sources.push({
        title: title || new URL(uri).hostname,
        url: uri,
      });
    }
  }

  return {
    effectiveMode,
    content: cleanedText,
    sources,
    images: verifiedImages,
    relatedTopics,
    suggestedQuestions,
    codeAnalysis: null,
    knowledgeCard: isFounderQuery ? FOUNDER_KNOWLEDGE_CARD : knowledgeCard,
  };
}

export async function runAiQueryStream(params: {
  prompt: string;
  mode: AssistantMode;
  history: ChatMessage[];
  attachmentText?: string;
  attachmentName?: string;
  onDelta?: (cleanTextSoFar: string) => void;
  signal?: AbortSignal;
}): Promise<AiQueryResult> {
  const ai = getAiClient();
  const effectiveMode = params.attachmentText
    ? params.mode
    : detectSmartIntent(params.prompt, params.mode);

  // Code mode outputs structured JSON; run standard analysis and emit summary cleanly on completion
  if (effectiveMode === 'code') {
    const result = await runAiQuery(params);
    if (result.content) {
      params.onDelta?.(result.content);
    }
    return result;
  }

  const userMessageText = params.attachmentText
    ? `${params.prompt}\n\n[Attached File: ${params.attachmentName || 'file'}]\n\`\`\`\n${params.attachmentText.slice(0, 12000)}\n\`\`\``
    : params.prompt;

  const shouldFetchImages = effectiveMode === 'search' || effectiveMode === 'image';
  const useGoogleSearch = effectiveMode === 'search' || effectiveMode === 'image';

  const isFounderQuery =
    /\b(syed\s+mohammad\s+kaif|who\s+(is\s+the\s+)?(developer|creator|founder|author|maker|owner)\s+(of\s+)?mubz|founder\s+(and\s+developer\s+)?(details|bio|profile)?\s*(of\s+)?mubz|who\s+(developed|built|created|founded|made)\s+(mubz|you))\b/i.test(
      params.prompt
    );

  const identityRule = `Identity & Founder Bio:
MUBZ AI was founded, designed, and developed by ${FOUNDER_PROFILE.name} (${FOUNDER_PROFILE.location}, email: ${FOUNDER_PROFILE.email}).
- Education: ${FOUNDER_PROFILE.education.degree} (${FOUNDER_PROFILE.education.status}).
- Summary: ${FOUNDER_PROFILE.summary}
- Experience: ${FOUNDER_PROFILE.experience.join(' ')}
- Technical Skills: ${FOUNDER_PROFILE.technicalSkills.join(', ')}.
- Professional Skills: ${FOUNDER_PROFILE.professionalSkills.join(', ')}.
- Goal: ${FOUNDER_PROFILE.goal}
If asked briefly who developed MUBZ AI, answer concisely (${FOUNDER_PROFILE.name}). If asked for founder/developer bio or full details, present these exact verified details cleanly.`;

  const concisenessRule =
    'Precision Rule: Give direct, point-to-point ("what-to-what") answers tailored strictly to what the user asked. Do NOT add unnecessary filler intros, unwanted background stories, or tangential details the user did not ask for. Keep formatting crisp and scannable unless the user explicitly asks for a deep dive.';

  const systemInstruction =
    effectiveMode === 'search' || effectiveMode === 'image'
      ? `You are MUBZ AI, an Intelligent Search & Knowledge Assistant.
${identityRule}
${concisenessRule}
Rules:
1. Answer strictly using verified grounded search results or reference extracts provided, distinguishing verified facts from general AI explanations. Never invent URLs, sources, or citations.
2. Focus strictly on the exact subject the user asked about—skip unrelated side topics or trivia.
3. For people or entity queries (e.g., "Who is Virat Kohli?"), give only key direct facts: concise bio/role, career highlights, major achievements, and main teams/affiliations.
4. At the very end of your response, append a single metadata block wrapped EXACTLY in <<<MUBZ_META>>> and <<<END_MUBZ_META>>> containing valid JSON with:
   - "relatedTopics": array of 4 short clickable related topics
   - "suggestedQuestions": array of 3 concise clickable follow-up questions
   - "knowledgeCard": object or null. For a specific person, place, or entity, provide {"title": "...", "subtitle": "...", "summary": "1 crisp sentence", "facts": [{"label": "...", "value": "..."}]} (max 4 concise facts).`
      : effectiveMode === 'text'
        ? `You are MUBZ AI Text & Writing Studio. ${identityRule} ${concisenessRule} Help the user draft, fix grammar, rewrite, summarize, or translate directly without extra preamble. Append <<<MUBZ_META>>>{"relatedTopics":[...],"suggestedQuestions":[...],"knowledgeCard":null}<<<END_MUBZ_META>>> at the end.`
        : `You are MUBZ AI Assistant. ${identityRule} ${concisenessRule} Maintain conversation context and format cleanly in Markdown only when helpful. At the very end, append <<<MUBZ_META>>>{"relatedTopics":[...],"suggestedQuestions":[...],"knowledgeCard":null}<<<END_MUBZ_META>>> with 3-4 related topics and 2-3 follow-up questions.`;

  const baseConfig: Record<string, unknown> = {
    systemInstruction,
    thinkingConfig: {
      thinkingLevel:
        effectiveMode === 'reasoning' ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
    },
  };

  const imagesPromise = shouldFetchImages ? fetchVerifiedImages(params.prompt, 6) : Promise.resolve([]);
  const webCtxPromise = useGoogleSearch
    ? fetchVerifiedWebContext(params.prompt)
    : Promise.resolve({ contextSnippets: '', sources: [] as GroundingSource[] });
  const sources: GroundingSource[] = [];
  const seenUrls = new Set<string>();
  let lastVisibleText = '';

  const emitVisibleDelta = (rawTextSoFar: string) => {
    const cleanVisible = stripStreamingMetaTrailer(rawTextSoFar);
    if (cleanVisible !== lastVisibleText) {
      lastVisibleText = cleanVisible;
      params.onDelta?.(cleanVisible);
    }
  };

  const runGroundedFallbackStream = async (): Promise<StreamCollectedResult> => {
    const webCtx = await webCtxPromise;
    for (const src of webCtx.sources) {
      if (!seenUrls.has(src.url)) {
        seenUrls.add(src.url);
        sources.push(src);
      }
    }
    const groundedPrompt = webCtx.contextSnippets
      ? `${userMessageText}\n\n[Verified Reference Extracts Retrieved From Wikipedia & Web Knowledge Base]:\n${webCtx.contextSnippets}\n\nUse the verified extracts above alongside your knowledge, and clearly distinguish verified reference facts from general AI explanations.`
      : userMessageText;

    return generateContentStreamResilient(ai, {
      model: 'gemini-4-hydrogen',
      contents: [
        ...formatHistoryForGemini(params.history),
        { role: 'user', parts: [{ text: groundedPrompt }] },
      ],
      config: baseConfig,
      signal: params.signal,
      onRawText: emitVisibleDelta,
    });
  };

  let streamResult: StreamCollectedResult;

  if (useGoogleSearch) {
    const primaryCooldown = primaryQuotaUntilByModel.get('gemini-4-hydrogen') ?? 0;
    if (Date.now() < googleSearchBlockedUntil || Date.now() < primaryCooldown) {
      streamResult = await runGroundedFallbackStream();
    } else {
      try {
        streamResult = await consumeStreamWithFirstChunkTimeout(ai, {
          model: 'gemini-4-hydrogen',
          contents: [
            ...formatHistoryForGemini(params.history),
            { role: 'user', parts: [{ text: userMessageText }] },
          ],
          config: {
            ...baseConfig,
            tools: [{ googleSearch: {} }],
          },
          firstChunkTimeoutMs: 5000,
          signal: params.signal,
          onRawText: emitVisibleDelta,
        });
      } catch (err) {
        if (params.signal?.aborted) {
          throw err;
        }
        if (isQuotaError(err)) {
          const delayMs = parseRetryDelayMs(err);
          googleSearchBlockedUntil = Date.now() + delayMs;
          primaryQuotaUntilByModel.set('gemini-4-hydrogen', Date.now() + delayMs);
        } else if (isTransientError(err)) {
          googleSearchBlockedUntil = Date.now() + 5 * 60_000;
        }
        streamResult = await runGroundedFallbackStream();
      }
    }
  } else {
    streamResult = await generateContentStreamResilient(ai, {
      model: 'gemini-4-hydrogen',
      contents: [
        ...formatHistoryForGemini(params.history),
        { role: 'user', parts: [{ text: userMessageText }] },
      ],
      config: baseConfig,
      signal: params.signal,
      onRawText: emitVisibleDelta,
    });
  }

  const verifiedImages = isFounderQuery
    ? FOUNDER_DISCOVERED_IMAGES
    : await imagesPromise;
  const { cleanedText, relatedTopics, suggestedQuestions, knowledgeCard } =
    parseMetaTrailer(streamResult.text);

  if (!cleanedText) {
    throw new Error('MUBZ AI returned an empty answer. Please click Retry.');
  }

  for (const chunk of streamResult.groundingChunks) {
    const uri = chunk.web?.uri;
    const title = chunk.web?.title;
    if (uri && isSafeHttpUrl(uri) && !seenUrls.has(uri)) {
      seenUrls.add(uri);
      sources.push({
        title: title || new URL(uri).hostname,
        url: uri,
      });
    }
  }

  return {
    effectiveMode,
    content: cleanedText,
    sources,
    images: verifiedImages,
    relatedTopics,
    suggestedQuestions,
    codeAnalysis: null,
    knowledgeCard: isFounderQuery ? FOUNDER_KNOWLEDGE_CARD : knowledgeCard,
  };
}

export async function generateAiFileEdit(params: {
  instruction: string;
  targetFile: WorkspaceFile;
  allFiles: WorkspaceFile[];
}): Promise<{ updatedContent: string; explanation: string; label: string }> {
  const ai = getAiClient();
  const contextSummary = params.allFiles
    .map((f) => `--- ${f.path} (${f.language}) ---\n${f.content}`)
    .join('\n\n');

  const response = await generateContentResilient(ai, {
    model: 'gemini-4-hydrogen',
    contents: `Target file to modify: ${params.targetFile.path} (${params.targetFile.language})
User instruction: ${params.instruction}

Current workspace files:
${contextSummary}`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      systemInstruction:
        'You are MUBZ AI Code Editor. Modify the target file accurately according to the user instruction. Return the complete updated file content, a short 4-6 word checkpoint label, and a clear explanation of the changes.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          explanation: { type: Type.STRING },
          updatedContent: { type: Type.STRING },
        },
        required: ['label', 'explanation', 'updatedContent'],
      },
    },
  });

  const parsed = extractJsonObject<{
    label?: string;
    explanation?: string;
    updatedContent?: string;
  }>(response.text ?? '') ?? {};

  return {
    label: parsed.label || 'AI Code Edit',
    explanation: parsed.explanation || 'Applied requested changes.',
    updatedContent: parsed.updatedContent ?? params.targetFile.content,
  };
}
