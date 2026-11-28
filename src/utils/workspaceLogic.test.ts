import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanImageSearchQuery,
  deriveConversationTitle,
  detectSmartIntent,
  extractFirstCodeBlock,
  extractJsonObject,
  filterAndSortConversations,
  filterIdeas,
  isSafeAssetUrl,
  isSafeHttpUrl,
  parseSseChunkBuffer,
  stripStreamingMetaTrailer,
} from './workspaceLogic';
import type { Conversation, SavedIdea } from '../types';

test('isSafeHttpUrl and isSafeAssetUrl allow safe URLs and block javascript/data/traversal', () => {
  assert.equal(isSafeHttpUrl('https://en.wikipedia.org/wiki/Virat_Kohli'), true);
  assert.equal(isSafeHttpUrl('http://example.com'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl('not a url'), false);
  assert.equal(isSafeAssetUrl('/assets/aistudio/photo.jpeg'), true);
  assert.equal(isSafeAssetUrl('/assets/../secret'), false);
  assert.equal(isSafeAssetUrl('javascript:alert(1)'), false);
});

test('filterAndSortConversations puts pinned chats first and filters by folder & query', () => {
  const items: Conversation[] = [
    {
      id: '1',
      title: 'Python Debugging',
      folder: 'Coding',
      isPinned: false,
      mode: 'code',
      createdAt: '2026-11-24T08:00:00Z',
      updatedAt: '2026-11-24T10:00:00Z',
    },
    {
      id: '2',
      title: 'Virat Kohli Biography',
      folder: 'Research',
      isPinned: true,
      mode: 'search',
      createdAt: '2026-11-24T07:00:00Z',
      updatedAt: '2026-11-24T09:00:00Z',
    },
  ];

  const allSorted = filterAndSortConversations(items, '', 'All');
  assert.equal(allSorted[0].id, '2'); // pinned comes first even with older timestamp

  const codingOnly = filterAndSortConversations(items, 'python', 'Coding');
  assert.equal(codingOnly.length, 1);
  assert.equal(codingOnly[0].id, '1');
});

test('filterIdeas searches title, content, and tags', () => {
  const ideas: SavedIdea[] = [
    {
      id: 'i1',
      title: 'FastAPI Auth Note',
      content: 'Use salted scrypt hashing on server.',
      category: 'Engineering',
      tags: ['security', 'python'],
      createdAt: '2026-11-24T09:00:00Z',
      updatedAt: '2026-11-24T09:00:00Z',
    },
  ];
  assert.equal(filterIdeas(ideas, 'scrypt', 'All').length, 1);
  assert.equal(filterIdeas(ideas, 'python', 'Engineering').length, 1);
  assert.equal(filterIdeas(ideas, 'python', 'Writing').length, 0);
});

test('deriveConversationTitle and extractFirstCodeBlock work cleanly', () => {
  assert.equal(deriveConversationTitle('   Who is Virat Kohli?  '), 'Who is Virat Kohli?');
  assert.equal(cleanImageSearchQuery('Who is Virat Kohli?'), 'Virat Kohli');
  assert.equal(cleanImageSearchQuery('show me photos of Virat Kohli'), 'Virat Kohli');
  assert.equal(cleanImageSearchQuery('Virat Kohli photos'), 'Virat Kohli');
  const block = extractFirstCodeBlock('Here is the fix:\n```python\nprint("ok")\n```');
  assert.deepEqual(block, { language: 'python', code: 'print("ok")' });
});

test('detectSmartIntent routes pasted code to code mode and greetings/developer queries to fast chat', () => {
  assert.equal(detectSmartIntent('def add(a, b):\n  return a + b', 'search'), 'code');
  assert.equal(detectSmartIntent('Fix this code: console.log(x', 'chat'), 'code');
  assert.equal(detectSmartIntent('hello!', 'search'), 'chat');
  assert.equal(detectSmartIntent('who is the developer of mubz ai?', 'search'), 'chat');
  assert.equal(detectSmartIntent('who developed you?', 'search'), 'chat');
  assert.equal(detectSmartIntent('Who is Virat Kohli?', 'search'), 'search');
  assert.equal(detectSmartIntent('def add(a,b): return a', 'reasoning'), 'reasoning');
});

test('extractJsonObject handles raw JSON and markdown-fenced JSON', () => {
  assert.deepEqual(extractJsonObject<{ a: number }>('{"a":1}'), { a: 1 });
  assert.deepEqual(extractJsonObject<{ a: number }>('```json\n{"a":2}\n```'), { a: 2 });
  assert.equal(extractJsonObject('not json at all'), null);
});

test('stripStreamingMetaTrailer hides full and partial metadata tags during live streaming', () => {
  assert.equal(stripStreamingMetaTrailer('Hello world'), 'Hello world');
  assert.equal(stripStreamingMetaTrailer('Answer text\n\n<<<MUBZ_'), 'Answer text');
  assert.equal(stripStreamingMetaTrailer('Answer text\n<<<'), 'Answer text');
  assert.equal(
    stripStreamingMetaTrailer('Answer text\n<<<MUBZ_META>>>{"relatedTopics":[]}<<<END_MUBZ_META>>>'),
    'Answer text'
  );
});

test('parseSseChunkBuffer parses complete events and preserves split remainder across chunks', () => {
  const first = parseSseChunkBuffer(
    ': keepalive\n\nevent: chunk\ndata: {"text":"Hi"}\n\nevent: do'
  );
  assert.deepEqual(first.events, [{ event: 'chunk', data: '{"text":"Hi"}' }]);
  assert.equal(first.remainder, 'event: do');

  const second = parseSseChunkBuffer(`${first.remainder}ne\ndata: {"ok":true}\n\n`);
  assert.deepEqual(second.events, [{ event: 'done', data: '{"ok":true}' }]);
  assert.equal(second.remainder, '');
});
