'use client';

import { useEffect, useRef, useState } from 'react';
import { Home } from '@/components/run/home';
import { RunView } from '@/components/run/run-view';
import { ErrorBoundary } from '@/components/error-boundary';
import { ThemeToggle } from '@/components/theme-toggle';
import { UserMenu } from '@/components/auth/user-menu';
import type { OrionUser } from '@/auth';
import {
  initialRunState,
  reduceRunEvent,
  stopRun,
  type Priority,
  type RunState,
} from '@/lib/orion/client/run-state';

/** Parse an SSE byte stream into (event, data) pairs. */
async function readSSE(body: ReadableStream<Uint8Array>, onEvent: (event: string, data: unknown) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() ?? '';
    for (const frame of frames) {
      let event = 'message';
      let data = '';
      for (const line of frame.split('\n')) {
        if (line.startsWith('event: ')) event = line.slice(7).trim();
        else if (line.startsWith('data: ')) data += line.slice(6);
      }
      if (!data) continue;
      try {
        onEvent(event, JSON.parse(data));
      } catch {
        // skip a malformed frame rather than killing the run view
      }
    }
  }
}

export function OrionIDE({ user }: { user: OrionUser }) {
  const [objective, setObjective] = useState('');
  const [priority, setPriority] = useState<Priority>('balanced');
  const [run, setRun] = useState<RunState | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function start(customObjective?: string) {
    const text = (customObjective ?? objective).trim();
    if (text.length < 10) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const startedAt = Date.now();
    setRun(initialRunState(text, priority, startedAt));
    const apply = (event: string, data: unknown) =>
      setRun((prev) => (prev && prev.startedAt === startedAt ? reduceRunEvent(prev, event, data, Date.now()) : prev));

    try {
      const response = await fetch('/api/orion/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ objective: text, priority }),
        signal: controller.signal,
      });
      if (response.status === 401) {
        // Session expired or access was revoked: go back to the sign-in screen.
        window.location.reload();
        return;
      }
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        const msg =
          response.status === 429
            ? `Too many runs. Try again in ${err.retryAfter ?? 60}s.`
            : err.error || `Request failed (HTTP ${response.status})`;
        apply('error', { error: msg });
        return;
      }
      if (!response.body) throw new Error('No response body');
      await readSSE(response.body, apply);
      // Stream ended without a result or error frame (e.g. function timeout).
      setRun((prev) =>
        prev && prev.startedAt === startedAt && (prev.phase === 'planning' || prev.phase === 'running')
          ? reduceRunEvent(prev, 'error', { error: 'The connection closed before the run finished.' }, Date.now())
          : prev,
      );
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      apply('error', { error: error instanceof Error ? error.message : 'Unknown error' });
    }
  }

  function stop() {
    abortRef.current?.abort();
    setRun((prev) => (prev ? stopRun(prev, Date.now()) : prev));
  }

  function newRun() {
    abortRef.current?.abort();
    if (run) setObjective(run.objective);
    setRun(null);
  }

  async function downloadZip() {
    const vfs = run?.artifacts?.vfs;
    if (!vfs || Object.keys(vfs).length === 0) return;
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    for (const [path, file] of Object.entries(vfs)) zip.file(path.replace(/^\//, ''), file.content ?? '');
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'orion-project.zip';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  const account = (
    <div className="flex items-center gap-2">
      <ThemeToggle />
      <UserMenu user={user} />
    </div>
  );

  return (
    <ErrorBoundary>
      {run ? (
        <RunView run={run} onStop={stop} onNewRun={newRun} onDownload={downloadZip} account={account} />
      ) : (
        <Home
          objective={objective}
          priority={priority}
          onObjectiveChange={setObjective}
          onPriorityChange={setPriority}
          onRun={start}
          account={account}
        />
      )}
    </ErrorBoundary>
  );
}
