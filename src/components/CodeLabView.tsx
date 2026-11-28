import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Code2,
  FilePlus2,
  Loader2,
  Redo2,
  Save,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import type { CodeAnalysisResult, VersionHistoryState, WorkspaceFile } from '../types';
import { computeLineDiff, getActiveCheckpoint } from '../utils/versionHistory';

interface CodeLabViewProps {
  history: VersionHistoryState;
  onCreateCheckpoint: (label: string, source: 'manual' | 'auto-pre-ai' | 'ai-edit', files: WorkspaceFile[]) => Promise<void>;
  onUndo: () => Promise<void>;
  onRedo: () => Promise<void>;
  onAnalyzeCode: (code: string, language: string) => Promise<CodeAnalysisResult>;
  onProposeEdit: (instruction: string, filePath: string, files: WorkspaceFile[]) => Promise<{
    targetPath: string;
    beforeContent: string;
    afterContent: string;
    label: string;
    explanation: string;
  }>;
  pendingCodeInjection?: { code: string; language: string } | null;
  onClearInjection?: () => void;
}

export const CodeLabView: React.FC<CodeLabViewProps> = ({
  history,
  onCreateCheckpoint,
  onUndo,
  onRedo,
  onAnalyzeCode,
  onProposeEdit,
  pendingCodeInjection,
  onClearInjection,
}) => {
  const activeCp = getActiveCheckpoint(history);
  const [files, setFiles] = useState<WorkspaceFile[]>(activeCp?.files ?? []);
  const [selectedPath, setSelectedPath] = useState<string>(activeCp?.files[0]?.path ?? 'main.py');
  const [newFileName, setNewFileName] = useState('');
  const [showNewFile, setShowNewFile] = useState(false);

  const [aiInstruction, setAiInstruction] = useState('');
  const [isProposing, setIsProposing] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [proposal, setProposal] = useState<{
    targetPath: string;
    beforeContent: string;
    afterContent: string;
    label: string;
    explanation: string;
  } | null>(null);

  const [analysis, setAnalysis] = useState<CodeAnalysisResult | null>(null);
  const [checkpointLabel, setCheckpointLabel] = useState('');

  useEffect(() => {
    if (activeCp) {
      setFiles(activeCp.files.map((f) => ({ ...f })));
      if (!activeCp.files.some((f) => f.path === selectedPath)) {
        setSelectedPath(activeCp.files[0]?.path ?? '');
      }
    }
  }, [history.activeCheckpointId]);

  useEffect(() => {
    if (pendingCodeInjection) {
      const extMap: Record<string, string> = {
        python: 'py',
        typescript: 'ts',
        javascript: 'js',
        html: 'html',
        css: 'css',
        java: 'java',
        cpp: 'cpp',
        c: 'c',
      };
      const ext = extMap[pendingCodeInjection.language.toLowerCase()] || 'txt';
      const targetName = `snippet.${ext}`;
      setFiles((prev) => {
        const exists = prev.some((f) => f.path === targetName);
        if (exists) {
          return prev.map((f) =>
            f.path === targetName
              ? { ...f, language: pendingCodeInjection.language, content: pendingCodeInjection.code }
              : f
          );
        }
        return [
          ...prev,
          { path: targetName, language: pendingCodeInjection.language, content: pendingCodeInjection.code },
        ];
      });
      setSelectedPath(targetName);
      onClearInjection?.();
    }
  }, [pendingCodeInjection]);

  const currentFile = files.find((f) => f.path === selectedPath) ?? files[0];

  const updateCurrentContent = (content: string) => {
    if (!currentFile) return;
    setFiles((prev) => prev.map((f) => (f.path === currentFile.path ? { ...f, content } : f)));
  };

  const handleAddFile = () => {
    const clean = newFileName.trim();
    if (!clean) return;
    if (files.some((f) => f.path === clean)) {
      setError('A file with that name already exists.');
      return;
    }
    const ext = clean.split('.').pop()?.toLowerCase() || 'txt';
    const langMap: Record<string, string> = {
      py: 'python',
      ts: 'typescript',
      js: 'javascript',
      html: 'html',
      css: 'css',
      java: 'java',
      c: 'c',
      cpp: 'cpp',
    };
    setFiles((prev) => [...prev, { path: clean, language: langMap[ext] || 'plaintext', content: '' }]);
    setSelectedPath(clean);
    setNewFileName('');
    setShowNewFile(false);
    setError(null);
  };

  const handlePropose = async () => {
    if (!aiInstruction.trim() || !currentFile) return;
    setError(null);
    setIsProposing(true);
    try {
      const result = await onProposeEdit(aiInstruction.trim(), currentFile.path, files);
      setProposal(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate edit preview.');
    } finally {
      setIsProposing(false);
    }
  };

  const handleAcceptProposal = async () => {
    if (!proposal) return;
    setError(null);
    try {
      // 1. Automatically create a pre-AI safety checkpoint if current edits differ from active checkpoint
      const activeJson = JSON.stringify(activeCp?.files ?? []);
      const currentJson = JSON.stringify(files);
      if (activeJson !== currentJson) {
        await onCreateCheckpoint(`Pre-AI Backup (${proposal.targetPath})`, 'auto-pre-ai', files);
      }
      // 2. Apply AI changes and record new checkpoint
      const updatedFiles = files.map((f) =>
        f.path === proposal.targetPath ? { ...f, content: proposal.afterContent } : f
      );
      setFiles(updatedFiles);
      await onCreateCheckpoint(proposal.label, 'ai-edit', updatedFiles);
      setProposal(null);
      setAiInstruction('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply AI edit.');
    }
  };

  const handleAnalyze = async () => {
    if (!currentFile?.content.trim()) {
      setError('Paste or write some code first to analyze.');
      return;
    }
    setError(null);
    setIsAnalyzing(true);
    try {
      const res = await onAnalyzeCode(currentFile.content, currentFile.language);
      setAnalysis(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleManualSave = async () => {
    const label = checkpointLabel.trim() || `Manual Save (${currentFile?.path || 'workspace'})`;
    await onCreateCheckpoint(label, 'manual', files);
    setCheckpointLabel('');
  };

  const diffLines = proposal
    ? computeLineDiff(proposal.beforeContent, proposal.afterContent)
    : [];

  return (
    <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-6 space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-white/[0.07]">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
            AI Code Lab &amp; Safe Editor
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Active checkpoint: <span className="font-medium text-slate-800 dark:text-slate-200">{activeCp?.label || 'Initial'}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onUndo}
            disabled={history.undoStack.length <= 1}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141722] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 whitespace-nowrap"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={history.redoStack.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141722] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 whitespace-nowrap"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span>Forward</span>
          </button>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={checkpointLabel}
              onChange={(e) => setCheckpointLabel(e.target.value)}
              placeholder="Checkpoint label..."
              aria-label="Checkpoint label"
              className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#141722] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-sky-500 w-36 sm:w-44"
            />
            <button
              type="button"
              onClick={handleManualSave}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white dark:bg-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Checkpoint</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* File Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {files.map((f) => (
          <button
            key={f.path}
            type="button"
            onClick={() => setSelectedPath(f.path)}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono border ${
              currentFile?.path === f.path
                ? 'bg-sky-600 border-sky-600 text-white'
                : 'bg-white dark:bg-[#141722] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-sky-500/40'
            }`}
          >
            {f.path}
          </button>
        ))}

        {showNewFile ? (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddFile();
                if (e.key === 'Escape') setShowNewFile(false);
              }}
              placeholder="script.py"
              aria-label="New file name"
              className="rounded-lg border border-sky-500 bg-white dark:bg-[#141722] px-2.5 py-1 text-xs font-mono text-slate-900 dark:text-white outline-none w-32"
              autoFocus
            />
            <button
              type="button"
              onClick={handleAddFile}
              className="px-2.5 py-1 rounded-lg text-xs bg-sky-600 text-white"
            >
              Add
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowNewFile(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 border border-dashed border-slate-300 dark:border-white/20 hover:border-sky-500"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>New File</span>
          </button>
        )}
      </div>

      {/* Main Editor + AI Actions Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-3">
          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-950">
            <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-b border-slate-800 text-xs text-slate-300">
              <span className="font-mono">{currentFile?.path}</span>
              <span className="text-slate-400">{currentFile?.language}</span>
            </div>
            <label htmlFor="codelab-editor" className="sr-only">
              Code editor
            </label>
            <textarea
              id="codelab-editor"
              value={currentFile?.content ?? ''}
              onChange={(e) => updateCurrentContent(e.target.value)}
              rows={16}
              spellCheck={false}
              className="w-full bg-slate-950 text-slate-100 p-4 font-mono text-xs sm:text-[13px] leading-relaxed outline-none resize-y"
            />
          </div>

          {/* AI Edit Request Bar */}
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11141E] p-3.5 space-y-2.5">
            <label htmlFor="ai-edit-instruction" className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
              AI Code Modifier (Preview Changes Before Accepting)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="ai-edit-instruction"
                type="text"
                value={aiInstruction}
                onChange={(e) => setAiInstruction(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handlePropose();
                }}
                placeholder="e.g., Fix division by zero and add type hints"
                className="flex-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171B26] px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500"
              />
              <button
                type="button"
                onClick={handlePropose}
                disabled={isProposing || !aiInstruction.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-sky-600 text-white hover:bg-sky-500 disabled:opacity-40 whitespace-nowrap"
              >
                {isProposing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>Preview AI Edit</span>
              </button>
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={isAnalyzing}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/15 bg-white dark:bg-[#171B26] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 whitespace-nowrap"
              >
                {isAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Code2 className="w-3.5 h-3.5" />}
                <span>Analyze Bugs</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Panel: Diff Preview OR Code Diagnosis */}
        <div className="lg:col-span-5 space-y-4">
          {proposal ? (
            <div className="rounded-xl border border-sky-500/40 bg-white dark:bg-[#11141E] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Preview Proposed Changes
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {proposal.explanation}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setProposal(null)}
                  aria-label="Discard proposed changes"
                  className="p-1 text-slate-400 hover:text-rose-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 dark:border-white/10 bg-slate-950 p-2 font-mono text-[11px]">
                {diffLines.map((line, i) => (
                  <div
                    key={i}
                    className={`px-2 py-0.5 whitespace-pre-wrap ${
                      line.type === 'add'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : line.type === 'remove'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'text-slate-400'
                    }`}
                  >
                    <span className="inline-block w-4 select-none opacity-70">
                      {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
                    </span>
                    {line.content}
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setProposal(null)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-300"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={handleAcceptProposal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-500"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Accept &amp; Checkpoint</span>
                </button>
              </div>
            </div>
          ) : analysis ? (
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11141E] p-4 space-y-3 max-h-[540px] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Code Diagnosis ({analysis.language})
                </h2>
                <button
                  type="button"
                  onClick={() => setAnalysis(null)}
                  aria-label="Close analysis panel"
                  className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  Close
                </button>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {analysis.summary}
              </p>

              {analysis.syntaxErrors.length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-rose-500">Syntax Errors</div>
                  {analysis.syntaxErrors.map((e, i) => (
                    <div key={i} className="text-xs rounded bg-rose-500/10 p-2 text-slate-700 dark:text-slate-200">
                      {e.line ? `Line ${e.line}: ` : ''}{e.issue}
                    </div>
                  ))}
                </div>
              )}

              {analysis.logicalErrors.length > 0 && (
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-amber-500">Logical Issues</div>
                  {analysis.logicalErrors.map((e, i) => (
                    <div key={i} className="text-xs rounded bg-amber-500/10 p-2 text-slate-700 dark:text-slate-200">
                      {e.issue}
                    </div>
                  ))}
                </div>
              )}

              {analysis.correctedCode && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-500">Corrected Code</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentFile) return;
                        setProposal({
                          targetPath: currentFile.path,
                          beforeContent: currentFile.content,
                          afterContent: analysis.correctedCode,
                          label: `Fix ${currentFile.path}`,
                          explanation: analysis.summary,
                        });
                      }}
                      className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
                    >
                      Preview Diff &amp; Apply
                    </button>
                  </div>
                  <pre className="rounded-lg bg-slate-950 p-3 text-[11px] font-mono text-slate-100 overflow-x-auto">
                    {analysis.correctedCode}
                  </pre>
                </div>
              )}

              {analysis.expectedOutput && (
                <div>
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Expected Output
                  </div>
                  <pre className="rounded-lg bg-slate-100 dark:bg-black/40 p-2.5 text-[11px] font-mono text-slate-800 dark:text-slate-200">
                    {analysis.expectedOutput}
                  </pre>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#11141E] p-5 text-xs text-slate-600 dark:text-slate-400 space-y-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Safe AI Editing Workflow
              </h2>
              <p>
                1. Edit your code or paste a buggy snippet in Python, JavaScript, TypeScript, Java, C++, HTML, or CSS.
              </p>
              <p>
                2. Click <strong>Analyze Bugs</strong> to inspect syntax and logic issues line-by-line, or enter an instruction and click <strong>Preview AI Edit</strong>.
              </p>
              <p>
                3. Every accepted AI change automatically creates a pre-edit safety checkpoint so you can step Back/Forward or restore any earlier version.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
