import React, { useState } from 'react';
import { GitBranch, History, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import type { GitStatusInfo, VersionHistoryState } from '../types';
import { getActiveCheckpoint, summarizeFileChanges } from '../utils/versionHistory';

interface VersionsViewProps {
  history: VersionHistoryState;
  gitInfo: GitStatusInfo | null;
  onUndo: () => Promise<void>;
  onRedo: () => Promise<void>;
  onRestore: (checkpointId: string) => Promise<void>;
}

export const VersionsView: React.FC<VersionsViewProps> = ({
  history,
  gitInfo,
  onUndo,
  onRedo,
  onRestore,
}) => {
  const activeCp = getActiveCheckpoint(history);
  const [compareId, setCompareId] = useState<string>(history.activeCheckpointId);

  const reversedCheckpoints = [...history.checkpoints].reverse();
  const selectedCp =
    history.checkpoints.find((c) => c.id === compareId) || activeCp || history.checkpoints[0];
  const parentCp = selectedCp?.parentId
    ? history.checkpoints.find((c) => c.id === selectedCp.parentId)
    : undefined;

  const diffReport = selectedCp
    ? summarizeFileChanges(parentCp ? parentCp.files : [], selectedCp.files)
    : null;

  return (
    <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-white/[0.07]">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
            Version Control &amp; Checkpoint Timeline
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {history.checkpoints.length} preserved checkpoint{history.checkpoints.length === 1 ? '' : 's'} · Non-destructive undo/redo history
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onUndo}
            disabled={history.undoStack.length <= 1}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141722] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Back (Undo)</span>
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={history.redoStack.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141722] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span>Forward (Redo)</span>
          </button>
        </div>
      </div>

      {/* Git Status Summary */}
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11141E] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <GitBranch className="w-4 h-4 text-sky-500 shrink-0" />
          <div className="text-xs">
            <span className="font-semibold text-slate-900 dark:text-white">
              {gitInfo?.isGitRepo
                ? `Git Repository Connected (Branch: ${gitInfo.branch})`
                : 'Local SQLite Checkpoint History Active'}
            </span>
            <span className="block text-slate-500 dark:text-slate-400 mt-0.5">
              {gitInfo?.isGitRepo
                ? `${gitInfo.changedFiles.length} uncommitted file(s) · ${gitInfo.commits.length} recent commit(s)`
                : 'Initialize a local Git repository with "git init" to sync commits alongside checkpoints.'}
            </span>
          </div>
        </div>
        {gitInfo?.isGitRepo && gitInfo.commits.length > 0 && (
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Latest: {gitInfo.commits[0].hash} — {gitInfo.commits[0].message}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Timeline */}
        <div className="lg:col-span-5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <History className="w-4 h-4 text-sky-500" />
            <span>Saved Checkpoints</span>
          </div>
          <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
            {reversedCheckpoints.map((cp) => {
              const isActive = cp.id === history.activeCheckpointId;
              const isSelected = cp.id === selectedCp?.id;
              return (
                <div
                  key={cp.id}
                  className={`rounded-xl border p-3.5 transition-colors ${
                    isSelected
                      ? 'border-sky-500/60 bg-sky-500/[0.06]'
                      : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#11141E]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setCompareId(cp.id)}
                      className="text-left flex-1 min-w-0"
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {cp.label}
                        {isActive && (
                          <span className="ml-2 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                            (Active)
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{cp.source}</span>
                        <span aria-hidden="true">·</span>
                        <time dateTime={cp.createdAt}>
                          {new Date(cp.createdAt).toLocaleString()}
                        </time>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                        {cp.summary}
                      </div>
                    </button>

                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => onRestore(cp.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-white/[0.05] text-slate-700 dark:text-slate-200 hover:border-sky-500 shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Diff Inspector */}
        <div className="lg:col-span-7">
          {selectedCp && diffReport ? (
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11141E] p-4 space-y-4">
              <div className="pb-3 border-b border-slate-100 dark:border-white/[0.06]">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Changes in &ldquo;{selectedCp.label}&rdquo;
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {parentCp ? `Compared against "${parentCp.label}"` : 'Initial checkpoint snapshot'} · {diffReport.summary}
                </p>
              </div>

              <div className="space-y-4 max-h-[450px] overflow-y-auto">
                {diffReport.diffs.map((fileDiff) => (
                  <div key={fileDiff.path} className="rounded-lg border border-slate-200 dark:border-white/10 overflow-hidden">
                    <div className="flex items-center justify-between px-3 py-2 bg-slate-50 dark:bg-white/[0.04] text-xs font-mono">
                      <span className="text-slate-900 dark:text-slate-100">{fileDiff.path}</span>
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {fileDiff.status} (+{fileDiff.addedLines} / -{fileDiff.removedLines})
                      </span>
                    </div>
                    {fileDiff.lines.length > 0 ? (
                      <div className="bg-slate-950 p-2 font-mono text-[11px] overflow-x-auto">
                        {fileDiff.lines.map((line, idx) => (
                          <div
                            key={idx}
                            className={`px-2 py-0.5 whitespace-pre ${
                              line.type === 'add'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : line.type === 'remove'
                                  ? 'bg-rose-500/15 text-rose-300'
                                  : 'text-slate-400'
                            }`}
                          >
                            <span className="inline-block w-4 select-none opacity-65">
                              {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
                            </span>
                            {line.content}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="px-3 py-2 text-xs text-slate-500">Unchanged in this checkpoint.</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
