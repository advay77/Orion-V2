'use client';

import { useMemo, useState } from 'react';
import { FileExplorer } from '@/components/ide/file-explorer';
import { CodeEditor } from '@/components/ide/code-editor';
import { PreviewPanel } from '@/components/ide/preview-panel';
import { VirtualFileSystem, type VFSMap, type VFSNode } from '@/lib/orion/artifact-engine';
import type { RunState } from '@/lib/orion/client/run-state';
import { formatSeconds } from '@/lib/orion/client/run-state';
import { AGENT_META } from './brand';

type Tab = 'activity' | 'files' | 'preview' | 'copy';

interface FileNode {
  name: string;
  type: 'file' | 'folder';
  children?: FileNode[];
  language?: string;
  content?: string;
}

function toFileNodes(nodes: VFSNode[]): FileNode[] {
  return nodes.map((node) =>
    node.type === 'file'
      ? { name: node.name, type: 'file', language: node.file?.language, content: node.file?.content }
      : { name: node.name, type: 'folder', children: node.children ? toFileNodes(node.children) : [] },
  );
}

const TONE_DOT: Record<string, string> = {
  ok: 'bg-orion-ok',
  error: 'bg-orion-bad',
  warn: 'bg-orion-warn',
};

export function WorkspacePanel({ run }: { run: RunState }) {
  const vfs = useMemo(() => run.artifacts?.vfs ?? {}, [run.artifacts]);
  const paths = Object.keys(vfs);
  const previewable = Boolean(run.artifacts?.previewable);
  const copyTasks = run.tasks.filter(
    (t) => (t.agent === 'marketing' || t.agent === 'research') && t.status === 'done' && t.result,
  );

  // Panel is re-mounted when the run settles (see key in parent), so this picks the best tab once.
  const [tab, setTab] = useState<Tab>(() => {
    if (run.phase !== 'done') return 'activity';
    if (previewable) return 'preview';
    if (paths.length) return 'files';
    if (copyTasks.length) return 'copy';
    return 'activity';
  });
  const [selected, setSelected] = useState<string | null>(paths[0] ?? null);

  const tree = useMemo(
    () => toFileNodes(VirtualFileSystem.buildTree(new Map(Object.entries(vfs)) as VFSMap)),
    [vfs],
  );
  const selectedFile = selected && vfs[selected] ? vfs[selected] : null;

  const tabs: { id: Tab; label: string; count?: number; disabled?: boolean }[] = [
    { id: 'activity', label: 'Activity' },
    { id: 'files', label: 'Files', count: paths.length, disabled: paths.length === 0 },
    { id: 'preview', label: 'Preview', disabled: !previewable },
    { id: 'copy', label: 'Copy', count: copyTasks.length, disabled: copyTasks.length === 0 },
  ];

  return (
    <aside className="flex-[1_1_420px] min-w-0 flex flex-col bg-[#0d1017] border-l border-orion-hairline min-h-[480px]">
      <div role="tablist" aria-label="Workspace" className="flex gap-1 px-4 py-3 border-b border-orion-hairline">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            disabled={t.disabled}
            onClick={() => setTab(t.id)}
            className={`h-9 px-3.5 rounded-lg text-[13px] transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
              tab === t.id ? 'bg-accent text-foreground font-medium' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {t.label}
            {t.count ? <span className="ml-1.5 font-mono text-orion-dim">{t.count}</span> : null}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 overflow-auto">
        {tab === 'activity' && (
          <ol className="px-5 py-4 flex flex-col gap-4">
            {run.activity.length === 0 && <li className="text-sm text-muted-foreground">Waiting for the plan…</li>}
            {run.activity.map((item, i) => (
              <li key={`${item.at}-${i}`} className="grid grid-cols-[48px_10px_minmax(0,1fr)] gap-2.5 items-start">
                <span className="font-mono text-xs text-orion-dim tabular-nums">{formatSeconds(item.at)}</span>
                <span
                  aria-hidden="true"
                  className={`size-2 mt-[5px] rounded-[2px] ${
                    item.tone === 'info' && item.agent ? AGENT_META[item.agent].dot : TONE_DOT[item.tone] ?? 'bg-orion-dim'
                  }`}
                />
                <span className={`text-[13px] leading-normal ${item.tone === 'error' ? 'text-[#ffb4b4]' : ''}`}>{item.text}</span>
              </li>
            ))}
            {run.warnings.map((w) => (
              <li key={w} className="text-[13px] leading-normal text-[#ffcf85] border border-[#4a3a18] rounded-lg p-3">
                {w}
              </li>
            ))}
          </ol>
        )}

        {tab === 'files' && (
          <div className="h-full flex flex-col">
            <div className="max-h-[40%] overflow-auto border-b border-orion-hairline">
              <FileExplorer files={tree} selectedFile={selected} onFileSelect={setSelected} />
            </div>
            <div className="flex-1 min-h-[280px]">
              <CodeEditor
                file={
                  selectedFile
                    ? { name: selected!.split('/').pop() || selected!, type: 'file', language: selectedFile.language, content: selectedFile.content }
                    : null
                }
              />
            </div>
          </div>
        )}

        {tab === 'preview' && run.artifacts && (
          <div className="h-full min-h-[480px]">
            <PreviewPanel files={tree} vfs={vfs} manifest={run.artifacts.manifest} />
          </div>
        )}

        {tab === 'copy' && (
          <div className="px-5 py-4 flex flex-col gap-6">
            {copyTasks.map((t) => (
              <article key={t.id} className="flex flex-col gap-2">
                <h3 className={`text-xs uppercase tracking-[0.08em] font-medium ${AGENT_META[t.agent].text}`}>
                  {AGENT_META[t.agent].label} · {t.description}
                </h3>
                <pre className="whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed text-foreground/90">
                  {t.result}
                </pre>
              </article>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
