import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLineDiff,
  createInitialHistory,
  getActiveCheckpoint,
  pushCheckpoint,
  redoCheckpoint,
  restoreCheckpoint,
  summarizeFileChanges,
  undoCheckpoint,
} from './versionHistory';

const starterFiles = [
  { path: 'main.py', language: 'python', content: 'def greet():\n    print("Hello")' },
];

test('initial history sets active checkpoint and undoStack', () => {
  const state = createInitialHistory(starterFiles, '2026-11-24T10:00:00Z', 'cp_1');
  assert.equal(state.checkpoints.length, 1);
  assert.equal(state.activeCheckpointId, 'cp_1');
  assert.deepEqual(state.undoStack, ['cp_1']);
  assert.deepEqual(state.redoStack, []);
});

test('undo and redo navigate checkpoints without losing history', () => {
  let state = createInitialHistory(starterFiles, '2026-11-24T10:00:00Z', 'cp_1');
  state = pushCheckpoint(state, {
    id: 'cp_2',
    label: 'AI Fix Greeting',
    source: 'ai-edit',
    files: [{ path: 'main.py', language: 'python', content: 'def greet(name):\n    print(f"Hello {name}")' }],
    nowIso: '2026-11-24T10:01:00Z',
  });

  assert.equal(state.activeCheckpointId, 'cp_2');
  state = undoCheckpoint(state);
  assert.equal(state.activeCheckpointId, 'cp_1');
  assert.deepEqual(state.redoStack, ['cp_2']);

  state = redoCheckpoint(state);
  assert.equal(state.activeCheckpointId, 'cp_2');
  assert.deepEqual(state.redoStack, []);
});

test('new edit after undo preserves previously saved checkpoints', () => {
  let state = createInitialHistory(starterFiles, '2026-11-24T10:00:00Z', 'cp_1');
  state = pushCheckpoint(state, {
    id: 'cp_2',
    label: 'AI Draft A',
    source: 'ai-edit',
    files: [{ path: 'main.py', language: 'python', content: 'print("A")' }],
  });
  state = undoCheckpoint(state);
  assert.equal(state.activeCheckpointId, 'cp_1');

  state = pushCheckpoint(state, {
    id: 'cp_3',
    label: 'AI Draft B',
    source: 'ai-edit',
    files: [{ path: 'main.py', language: 'python', content: 'print("B")' }],
  });

  // cp_2 is still preserved in checkpoints timeline!
  assert.equal(state.checkpoints.length, 3);
  assert.ok(state.checkpoints.some((c) => c.id === 'cp_2'));
  assert.equal(state.activeCheckpointId, 'cp_3');
});

test('restoreCheckpoint restores old files while keeping all checkpoints intact', () => {
  let state = createInitialHistory(starterFiles, '2026-11-24T10:00:00Z', 'cp_1');
  state = pushCheckpoint(state, {
    id: 'cp_2',
    label: 'Updated Script',
    source: 'ai-edit',
    files: [{ path: 'main.py', language: 'python', content: 'print("Changed")' }],
  });

  state = restoreCheckpoint(state, 'cp_1', 'cp_3');
  const active = getActiveCheckpoint(state);
  assert.equal(state.checkpoints.length, 3);
  assert.equal(active?.id, 'cp_3');
  assert.equal(active?.files[0].content, starterFiles[0].content);
});

test('computeLineDiff and summarizeFileChanges accurately count added and removed lines', () => {
  const diff = computeLineDiff('a\nb\nc', 'a\nx\nc\nd');
  assert.equal(diff.filter((d) => d.type === 'remove').length, 1);
  assert.equal(diff.filter((d) => d.type === 'add').length, 2);

  const summary = summarizeFileChanges(
    [{ path: 'app.ts', language: 'typescript', content: 'const x = 1;' }],
    [{ path: 'app.ts', language: 'typescript', content: 'const x = 2;\nexport { x };' }]
  );
  assert.equal(summary.summary, '1 file changed (+2 / -1 lines)');
});
