import type { Checkpoint, VersionHistoryState, WorkspaceFile } from '../types';

export interface DiffLine {
  type: 'same' | 'add' | 'remove';
  lineBefore: number | null;
  lineAfter: number | null;
  content: string;
}

export interface FileDiffSummary {
  path: string;
  status: 'added' | 'removed' | 'modified' | 'unchanged';
  addedLines: number;
  removedLines: number;
  lines: DiffLine[];
}

export function cloneFiles(files: WorkspaceFile[]): WorkspaceFile[] {
  return files.map((f) => ({ ...f }));
}

export function createInitialHistory(
  initialFiles: WorkspaceFile[],
  nowIso = new Date().toISOString(),
  id = 'cp_init'
): VersionHistoryState {
  const initialCp: Checkpoint = {
    id,
    label: 'Initial Workspace',
    source: 'init',
    files: cloneFiles(initialFiles),
    summary: `${initialFiles.length} starter file${initialFiles.length === 1 ? '' : 's'} initialized`,
    parentId: null,
    createdAt: nowIso,
  };
  return {
    checkpoints: [initialCp],
    activeCheckpointId: initialCp.id,
    undoStack: [initialCp.id],
    redoStack: [],
  };
}

export function getActiveCheckpoint(state: VersionHistoryState): Checkpoint | undefined {
  return state.checkpoints.find((c) => c.id === state.activeCheckpointId);
}

/**
 * Computes a clean line-by-line diff between two strings using LCS.
 */
export function computeLineDiff(beforeText: string, afterText: string): DiffLine[] {
  const a = beforeText === '' ? [] : beforeText.split('\n');
  const b = afterText === '' ? [] : afterText.split('\n');
  const m = a.length;
  const n = b.length;

  // Guard huge files with simple fallback
  if (m * n > 250000) {
    const out: DiffLine[] = [];
    a.forEach((line, idx) => out.push({ type: 'remove', lineBefore: idx + 1, lineAfter: null, content: line }));
    b.forEach((line, idx) => out.push({ type: 'add', lineBefore: null, lineAfter: idx + 1, content: line }));
    return out;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({ type: 'same', lineBefore: i + 1, lineAfter: j + 1, content: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ type: 'remove', lineBefore: i + 1, lineAfter: null, content: a[i] });
      i++;
    } else {
      result.push({ type: 'add', lineBefore: null, lineAfter: j + 1, content: b[j] });
      j++;
    }
  }
  while (i < m) {
    result.push({ type: 'remove', lineBefore: i + 1, lineAfter: null, content: a[i] });
    i++;
  }
  while (j < n) {
    result.push({ type: 'add', lineBefore: null, lineAfter: j + 1, content: b[j] });
    j++;
  }
  return result;
}

export function summarizeFileChanges(
  beforeFiles: WorkspaceFile[],
  afterFiles: WorkspaceFile[]
): { summary: string; diffs: FileDiffSummary[] } {
  const beforeMap = new Map(beforeFiles.map((f) => [f.path, f]));
  const afterMap = new Map(afterFiles.map((f) => [f.path, f]));
  const allPaths = Array.from(new Set([...beforeMap.keys(), ...afterMap.keys()]));

  const diffs: FileDiffSummary[] = [];
  let changedCount = 0;
  let totalAdded = 0;
  let totalRemoved = 0;

  for (const filePath of allPaths) {
    const prev = beforeMap.get(filePath);
    const next = afterMap.get(filePath);
    if (!prev && next) {
      const lines = computeLineDiff('', next.content);
      const addedLines = lines.filter((l) => l.type === 'add').length;
      changedCount++;
      totalAdded += addedLines;
      diffs.push({ path: filePath, status: 'added', addedLines, removedLines: 0, lines });
    } else if (prev && !next) {
      const lines = computeLineDiff(prev.content, '');
      const removedLines = lines.filter((l) => l.type === 'remove').length;
      changedCount++;
      totalRemoved += removedLines;
      diffs.push({ path: filePath, status: 'removed', addedLines: 0, removedLines, lines });
    } else if (prev && next) {
      if (prev.content === next.content) {
        diffs.push({ path: filePath, status: 'unchanged', addedLines: 0, removedLines: 0, lines: [] });
      } else {
        const lines = computeLineDiff(prev.content, next.content);
        const addedLines = lines.filter((l) => l.type === 'add').length;
        const removedLines = lines.filter((l) => l.type === 'remove').length;
        changedCount++;
        totalAdded += addedLines;
        totalRemoved += removedLines;
        diffs.push({ path: filePath, status: 'modified', addedLines, removedLines, lines });
      }
    }
  }

  if (changedCount === 0) {
    return { summary: 'No file changes', diffs };
  }
  return {
    summary: `${changedCount} file${changedCount === 1 ? '' : 's'} changed (+${totalAdded} / -${totalRemoved} lines)`,
    diffs,
  };
}

/**
 * Appends a new checkpoint without deleting any previously saved checkpoints,
 * even when branching from an older checkpoint after an Undo.
 */
export function pushCheckpoint(
  state: VersionHistoryState,
  params: {
    id: string;
    label: string;
    source: Checkpoint['source'];
    files: WorkspaceFile[];
    nowIso?: string;
  }
): VersionHistoryState {
  const active = getActiveCheckpoint(state);
  const { summary } = summarizeFileChanges(active ? active.files : [], params.files);

  const nextCheckpoint: Checkpoint = {
    id: params.id,
    label: params.label,
    source: params.source,
    files: cloneFiles(params.files),
    summary,
    parentId: state.activeCheckpointId || null,
    createdAt: params.nowIso ?? new Date().toISOString(),
  };

  return {
    // Preserve all historical checkpoints (never prune future ones on branch!)
    checkpoints: [...state.checkpoints, nextCheckpoint],
    activeCheckpointId: nextCheckpoint.id,
    undoStack: [...state.undoStack, nextCheckpoint.id],
    redoStack: [],
  };
}

export function undoCheckpoint(state: VersionHistoryState): VersionHistoryState {
  if (state.undoStack.length <= 1) {
    return state;
  }
  const currentId = state.undoStack[state.undoStack.length - 1];
  const nextUndoStack = state.undoStack.slice(0, -1);
  const previousId = nextUndoStack[nextUndoStack.length - 1];

  return {
    ...state,
    activeCheckpointId: previousId,
    undoStack: nextUndoStack,
    redoStack: [currentId, ...state.redoStack],
  };
}

export function redoCheckpoint(state: VersionHistoryState): VersionHistoryState {
  if (state.redoStack.length === 0) {
    return state;
  }
  const [nextId, ...remainingRedo] = state.redoStack;
  return {
    ...state,
    activeCheckpointId: nextId,
    undoStack: [...state.undoStack, nextId],
    redoStack: remainingRedo,
  };
}

/**
 * Restores a specific checkpoint safely: preserves all existing checkpoints
 * and records the restore point in undoStack so the user can still undo/redo.
 */
export function restoreCheckpoint(
  state: VersionHistoryState,
  targetCheckpointId: string,
  restoreId: string,
  nowIso = new Date().toISOString()
): VersionHistoryState {
  const target = state.checkpoints.find((c) => c.id === targetCheckpointId);
  if (!target) {
    return state;
  }
  const active = getActiveCheckpoint(state);
  const { summary } = summarizeFileChanges(active ? active.files : [], target.files);

  const restoredCp: Checkpoint = {
    id: restoreId,
    label: `Restored: ${target.label}`,
    source: 'restore',
    files: cloneFiles(target.files),
    summary: summary === 'No file changes' ? `Restored state from ${target.label}` : summary,
    parentId: state.activeCheckpointId || null,
    createdAt: nowIso,
  };

  return {
    checkpoints: [...state.checkpoints, restoredCp],
    activeCheckpointId: restoredCp.id,
    undoStack: [...state.undoStack, restoredCp.id],
    redoStack: [],
  };
}
