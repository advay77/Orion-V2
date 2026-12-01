'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, Check, Download, Square } from 'lucide-react';
import type { AgentType } from '@/lib/orion/types';
import {
  type RunState,
  type TaskView,
  formatCost,
  formatSeconds,
  formatTokens,
  premiumTotal,
  shortModel,
  spentSoFar,
} from '@/lib/orion/client/run-state';
import { AGENT_META, AgentDot, Wordmark } from './brand';
import { PRIORITIES } from './home';
import { WorkspacePanel } from './workspace-panel';

const isLive = (run: RunState) => run.phase === 'planning' || run.phase === 'running';

/** Milliseconds since the run started, ticking while it is live. */
function useElapsed(run: RunState): number {
  const [now, setNow] = useState(() => Date.now());
  const live = isLive(run);
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [live]);
  return live ? Math.max(0, now - run.startedAt) : (run.finishedAt ?? 0);
}

interface RunViewProps {
  run: RunState;
  onStop: () => void;
  onNewRun: () => void;
  onDownload: () => void;
  account?: ReactNode;
}

export function RunView({ run, onStop, onNewRun, onDownload, account }: RunViewProps) {
  const elapsed = useElapsed(run);
  const live = isLive(run);

  return (
    <div className="min-h-screen flex flex-col">
      <RunHeader run={run} elapsed={elapsed} onStop={onStop} onNewRun={onNewRun} onDownload={onDownload} account={account} />

      {run.error && (
        <div role="alert" className="px-7 py-3 border-b border-bad-border bg-bad-bg text-sm text-bad-fg">
          {run.error}
        </div>
      )}

      <div className="flex-1 flex flex-wrap min-h-0">
        <main className="flex-[999_1_680px] min-w-0 p-5 sm:p-7 flex flex-col gap-7">
          {live || run.phase === 'stopped' || run.phase === 'error' ? <StageStrip run={run} /> : <Summary run={run} />}

          <section className="flex flex-col gap-3.5" aria-labelledby="crew-heading">
            <h2 id="crew-heading" className="font-display text-lg font-semibold">
              {run.phase === 'done' ? 'Who did what, and why that model' : "Who's doing what"}
            </h2>
            <div className="grid gap-3.5 grid-cols-[repeat(auto-fill,minmax(220px,1fr))]">
              <PlannerCard run={run} />
              {run.tasks.map((task) => (
                <TaskCard key={task.id} task={task} run={run} />
              ))}
            </div>
          </section>

          {run.planReadyAt != null && <Timeline run={run} elapsed={elapsed} />}
        </main>

        <WorkspacePanel key={run.phase === 'done' ? 'settled' : 'live'} run={run} />
      </div>
    </div>
  );
}

function RunHeader({
  run,
  elapsed,
  onStop,
  onNewRun,
  onDownload,
  account,
}: { run: RunState; elapsed: number } & Omit<RunViewProps, 'run'>) {
  const live = isLive(run);
  const priority = PRIORITIES.find((p) => p.id === run.priority)?.label ?? run.priority;
  const hasFiles = Boolean(run.artifacts && Object.keys(run.artifacts.vfs).length);

  return (
    <header className="md:sticky md:top-0 z-20 flex flex-wrap items-center gap-x-5 gap-y-3 px-5 sm:px-7 py-3.5 border-b border-orion-hairline bg-background/90 backdrop-blur">
      <button type="button" onClick={onNewRun} aria-label="Orion home" className="rounded-md">
        <Wordmark />
      </button>
      <div className="flex-[1_1_320px] min-w-0 flex flex-col gap-0.5">
        <span className="text-[11px] tracking-[0.08em] uppercase text-orion-dim">Objective · {priority}</span>
        <span className="text-[15px] truncate" title={run.objective}>
          {run.objective}
        </span>
      </div>

      <StatusChip run={run} elapsed={elapsed} />

      {live && (
        <div className="flex flex-col gap-0.5 font-mono text-xs">
          <span className="text-orion-dim font-sans text-[11px]">Spent so far</span>
          <span className="text-foreground tabular-nums">{formatCost(spentSoFar(run))}</span>
        </div>
      )}

      {live ? (
        <button
          type="button"
          onClick={onStop}
          className="h-10 px-4 rounded-[10px] border border-bad-border text-bad-fg text-sm font-medium flex items-center gap-2 hover:bg-bad-bg"
        >
          <Square className="size-3.5" aria-hidden="true" />
          Stop
        </button>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onNewRun}
            className="h-10 px-4 rounded-[10px] border border-input text-sm font-medium hover:bg-orion-elevated"
          >
            New run
          </button>
          {hasFiles && (
            <button
              type="button"
              onClick={onDownload}
              className="h-10 px-4 rounded-[10px] bg-orion-ink text-primary-foreground text-sm font-semibold flex items-center gap-2 hover:brightness-110"
            >
              <Download className="size-4" aria-hidden="true" />
              Download ZIP
            </button>
          )}
        </div>
      )}
      {account}
    </header>
  );
}

function StatusChip({ run, elapsed }: { run: RunState; elapsed: number }) {
  if (isLive(run)) {
    return (
      <span className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-warn-bg border border-warn-border" role="status">
        <span className="size-2 rounded-full bg-orion-warn orion-pulse" aria-hidden="true" />
        <span className="text-[13px] font-medium text-warn-fg tabular-nums">
          {run.phase === 'planning' ? 'Planning' : 'Running'} · {formatSeconds(elapsed)}
        </span>
      </span>
    );
  }
  if (run.phase === 'done') {
    return (
      <span className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-ok-bg border border-ok-border" role="status">
        <Check className="size-3.5 text-orion-ok" aria-hidden="true" />
        <span className="text-[13px] font-medium text-ok-fg">Done in {formatSeconds(elapsed)}</span>
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-bad-bg border border-bad-border" role="status">
      <span className="size-2 rounded-full bg-orion-bad" aria-hidden="true" />
      <span className="text-[13px] font-medium text-bad-fg">
        {run.phase === 'stopped' ? 'Stopped' : 'Failed'} after {formatSeconds(elapsed)}
      </span>
    </span>
  );
}

/** Plan → wave 1 → wave 2 … with a fill showing how far each stage got. */
function StageStrip({ run }: { run: RunState }) {
  const waves = [...new Set(run.tasks.map((t) => t.wave))].sort((a, b) => a - b);
  const stages = [
    {
      key: 'plan',
      agent: 'planner' as AgentType,
      label: 'Plan',
      fill: run.planReadyAt != null ? 1 : isLive(run) ? 0.4 : 0,
      state: run.planReadyAt != null ? 'done' : isLive(run) ? 'working' : 'ended',
    },
    ...waves.map((w) => {
      const tasks = run.tasks.filter((t) => t.wave === w);
      const finished = tasks.filter((t) => ['done', 'skipped', 'failed'].includes(t.status)).length;
      const running = tasks.some((t) => t.status === 'running');
      const agents = [...new Set(tasks.map((t) => t.agent))];
      return {
        key: `w${w}`,
        agent: agents[0],
        label: `Wave ${w} · ${agents.map((a) => AGENT_META[a].label).join(', ')}`,
        fill: tasks.length ? Math.max(finished / tasks.length, running ? 0.5 : 0) : 0,
        state: finished === tasks.length ? 'done' : running ? 'working' : 'queued',
      };
    }),
  ];

  return (
    <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }} aria-label="Progress">
      {stages.map((s) => (
        <li key={s.key} className="flex flex-col gap-2 min-w-0">
          <span className="h-[3px] rounded-sm bg-orion-hairline flex overflow-hidden">
            <span
              className={`${AGENT_META[s.agent].bar} ${s.state === 'working' ? 'orion-stripes' : ''} transition-[width] duration-500`}
              style={{ width: `${s.fill * 100}%` }}
            />
          </span>
          <span className={`text-xs truncate ${s.state === 'working' ? 'text-foreground font-medium' : s.state === 'done' ? 'text-muted-foreground' : 'text-orion-dim'}`}>
            {s.label} · {s.state === 'done' ? 'done' : s.state === 'working' ? 'working' : s.state === 'ended' ? 'not finished' : isLive(run) ? 'queued' : 'not started'}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Summary({ run }: { run: RunState }) {
  const spent = spentSoFar(run);
  const premium = premiumTotal(run);
  const saved = premium && premium > spent ? Math.round((1 - spent / premium) * 100) : null;
  const done = run.tasks.filter((t) => t.status === 'done').length;
  const counted = run.tasks.filter((t) => t.status !== 'skipped').length;
  const retries = run.tasks.reduce((n, t) => n + Math.max(t.attempts - 1, t.failedModels.length, 0), 0);
  const conf = run.metrics?.averageConfidence;

  const tile = 'p-[18px] rounded-[14px] border flex flex-col gap-1.5';
  return (
    <section className="grid gap-3.5 grid-cols-2 lg:grid-cols-4" aria-label="Run summary">
      <div className={`${tile} bg-ok-bg border-ok-border`}>
        <span className="text-[13px] text-ok-fg">Spent</span>
        <span className="font-display text-[34px] font-semibold tabular-nums leading-tight">{formatCost(spent)}</span>
        <span className="text-xs text-ok-fg">{saved != null ? `${saved}% less than premium-only` : 'Routing cost'}</span>
      </div>
      <div className={`${tile} bg-orion-elevated border-orion-hairline`}>
        <span className="text-[13px] text-muted-foreground">Premium-only would cost</span>
        <span className="font-display text-[34px] font-semibold tabular-nums leading-tight text-muted-foreground">{formatCost(premium)}</span>
        <span className="text-xs text-orion-dim">same tokens, top model per role</span>
      </div>
      <div className={`${tile} bg-orion-elevated border-orion-hairline`}>
        <span className="text-[13px] text-muted-foreground">Tasks</span>
        <span className="font-display text-[34px] font-semibold tabular-nums leading-tight">
          {done} / {counted}
        </span>
        <span className="text-xs text-orion-dim">{retries ? `${retries} automatic retr${retries === 1 ? 'y' : 'ies'}` : 'no retries needed'}</span>
      </div>
      <div className={`${tile} bg-orion-elevated border-orion-hairline`}>
        <span className="text-[13px] text-muted-foreground">Confidence</span>
        <span className="font-display text-[34px] font-semibold tabular-nums leading-tight">{conf != null ? `${Math.round(conf * 100)}%` : '—'}</span>
        <span className="text-xs text-orion-dim">average across tasks</span>
      </div>
    </section>
  );
}

function ModelChip({ agent, model, dashed, struck }: { agent: AgentType; model: string; dashed?: boolean; struck?: boolean }) {
  return (
    <span
      title={model}
      className={`font-mono text-xs px-2 py-1 rounded-md border truncate max-w-full ${
        struck ? 'border-bad-border text-orion-dim line-through' : `${AGENT_META[agent].border} ${AGENT_META[agent].text}`
      } ${dashed ? 'border-dashed' : ''}`}
    >
      {shortModel(model)}
    </span>
  );
}

function PlannerCard({ run }: { run: RunState }) {
  const ready = run.planReadyAt != null;
  const ended = !ready && !isLive(run);
  const counted = run.tasks.length;
  return (
    <article className="p-4 rounded-[14px] bg-orion-elevated border border-orion-hairline flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 font-semibold">
          <AgentDot agent="planner" />
          Planner
        </span>
        <span className={`text-xs ${ready ? 'text-orion-ok' : ended ? 'text-bad-fg' : 'text-warn-fg'}`}>
          {ready ? 'Done' : ended ? 'Not finished' : 'Working'}
        </span>
      </div>
      <span className="text-[13px] leading-normal text-muted-foreground">
        {ready
          ? `Split the objective into ${counted} task${counted === 1 ? '' : 's'} and picked the agents it needs.`
          : ended
            ? 'The run ended before a plan was made.'
            : 'Reading the objective…'}
      </span>
      <span className="self-start font-mono text-xs px-2 py-1 rounded-md border border-agent-planner/40 text-agent-planner">rule-based</span>
      <span className="mt-auto font-mono text-xs text-orion-dim">
        {ready ? `${formatSeconds((run.planReadyAt ?? 0) - (run.planStartedAt ?? 0))} · $0` : ended ? '$0' : '…'}
      </span>
    </article>
  );
}

function TaskCard({ task, run }: { task: TaskView; run: RunState }) {
  const meta = AGENT_META[task.agent];
  const running = task.status === 'running';
  const queued = task.status === 'queued';
  const earlierWave = run.tasks.find((t) => t.wave === task.wave - 1);
  // A model that already failed on this task is shown struck-through above, not as a choice we passed on.
  const passedOver = task.alternatives.filter((a) => !task.failedModels.includes(a.model));

  const frame = running
    ? 'bg-warn-bg border-warn-border'
    : queued
      ? 'border-dashed border-input'
      : task.status === 'failed'
        ? 'bg-orion-elevated border-bad-border'
        : task.status === 'skipped'
          ? 'border-orion-hairline opacity-60'
          : 'bg-orion-elevated border-orion-hairline';

  const status = {
    queued: ['Queued', 'text-orion-dim'],
    running: ['Working', 'text-warn-fg'],
    done: ['Done', 'text-orion-ok'],
    failed: ['Failed', 'text-bad-fg'],
    skipped: ['Skipped', 'text-orion-dim'],
  }[task.status];

  return (
    <article className={`p-4 rounded-[14px] border flex flex-col gap-3 min-w-0 ${frame}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`flex items-center gap-2 font-semibold ${queued ? 'text-orion-subtle' : ''}`}>
          <AgentDot agent={task.agent} />
          {meta.label}
        </span>
        <span className={`text-xs ${status[1]}`}>{status[0]}</span>
      </div>
      <span className={`text-[13px] leading-normal ${queued ? 'text-orion-dim' : 'text-muted-foreground'}`}>{task.description}</span>

      {task.status === 'skipped' ? (
        <span className="text-xs text-orion-dim">Not needed for this objective</span>
      ) : (
        <>
          {(task.model || task.failedModels.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              {task.failedModels.map((m) => (
                <span key={m} className="flex items-center gap-1.5 min-w-0">
                  <ModelChip agent={task.agent} model={m} struck />
                  <ArrowRight className="size-3.5 text-orion-dim shrink-0" aria-label="switched to" />
                </span>
              ))}
              {task.model && <ModelChip agent={task.agent} model={task.model} dashed={queued} />}
            </div>
          )}

          {task.failedModels.length > 0 && task.status !== 'failed' && (
            <span className="text-xs leading-snug text-bad-fg">First model failed, switched automatically</span>
          )}
          {task.reason && !queued && task.status !== 'failed' && (
            <span className="text-xs leading-snug text-muted-foreground">{task.reason}</span>
          )}
          {task.status === 'failed' && <span className="text-xs leading-snug text-bad-fg">{task.error}</span>}

          {task.status === 'done' && passedOver.length > 0 && (
            <div className="flex flex-col gap-1 font-mono text-[11.5px] text-orion-dim">
              <span>passed over</span>
              {passedOver.map((a) => (
                <span key={a.model} className="truncate" title={a.model}>
                  {shortModel(a.model)} · {formatCost(a.cost)}
                </span>
              ))}
            </div>
          )}

          {running && <span className={`h-1.5 rounded-full ${meta.bar} orion-stripes`} aria-hidden="true" />}

          <span className="mt-auto font-mono text-xs text-muted-foreground">
            {queued
              ? earlierWave
                ? `Starts after ${AGENT_META[earlierWave.agent].label}`
                : 'Waiting to start'
              : running
                ? `attempt ${task.attempts}`
                : [formatSeconds(task.latency), task.tokens != null ? formatTokens(task.tokens) : null, formatCost(task.cost)]
                    .filter(Boolean)
                    .join(' · ')}
          </span>
        </>
      )}
    </article>
  );
}

function Timeline({ run, elapsed }: { run: RunState; elapsed: number }) {
  const live = isLive(run);
  const span = Math.max(live ? elapsed * 1.25 : elapsed, 5000);
  const pct = (ms: number) => `${Math.min(100, (ms / span) * 100)}%`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const sec = (span * f) / 1000;
    return `${span < 20_000 && sec % 1 !== 0 ? sec.toFixed(1) : Math.round(sec)}s`;
  });

  const lanes: { key: string; label: string; agent: AgentType; segments: { start: number; end: number; status: string }[]; queued?: boolean }[] = [
    {
      key: 'planner',
      label: 'Planner',
      agent: 'planner',
      segments: [{ start: run.planStartedAt ?? 0, end: run.planReadyAt ?? elapsed, status: 'done' }],
    },
    ...run.tasks
      .filter((t) => t.status !== 'skipped')
      .map((t, i, arr) => ({
        key: t.id,
        label: arr.filter((x) => x.agent === t.agent).length > 1 ? `${AGENT_META[t.agent].label} ${i + 1}` : AGENT_META[t.agent].label,
        agent: t.agent,
        queued: t.status === 'queued',
        segments: t.segments.map((s) => ({ start: s.start, end: s.end ?? elapsed, status: s.status })),
      })),
  ];

  return (
    <section className="flex flex-col gap-3.5" aria-labelledby="timeline-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="timeline-heading" className="font-display text-lg font-semibold">
          Timeline
        </h2>
        <span className="text-xs text-orion-dim">Striped = in progress · red hatch = failed attempt</span>
      </div>
      <div className="overflow-x-auto p-[18px] rounded-[14px] bg-orion-elevated border border-orion-hairline">
        <div className="min-w-[560px] flex flex-col gap-2.5">
          <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3.5 font-mono text-[11px] text-orion-dim">
            <span />
            <div className="flex justify-between">
              {ticks.map((t, i) => (
                <span key={i}>{t}</span>
              ))}
            </div>
          </div>
          {lanes.map((lane) => (
            <div key={lane.key} className="grid grid-cols-[110px_minmax(0,1fr)] gap-3.5 items-center">
              <span className="text-[13px] text-orion-subtle truncate">{lane.label}</span>
              <div className="relative h-[22px] rounded-md bg-orion-raised">
                {lane.queued && <span className="absolute inset-y-1 left-1 right-1 rounded border border-dashed border-input" aria-label="queued" />}
                {lane.segments.map((s, i) => (
                  <span
                    key={i}
                    title={`${formatSeconds(s.start)} – ${formatSeconds(s.end)}`}
                    className={`absolute top-1 bottom-1 rounded ${
                      s.status === 'failed' ? 'orion-hatch' : `${AGENT_META[lane.agent].bar} ${s.status === 'running' ? 'orion-stripes' : ''}`
                    }`}
                    style={{ left: pct(s.start), width: `max(3px, ${pct(Math.max(0, s.end - s.start))})` }}
                  />
                ))}
                {live && <span className="absolute -top-1 -bottom-1 w-0.5 bg-orion-warn" style={{ left: pct(elapsed) }} aria-hidden="true" />}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
