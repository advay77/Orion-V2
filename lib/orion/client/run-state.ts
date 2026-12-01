/**
 * Client-side model of one Orion run, built from the SSE events of
 * POST /api/orion/execute. Pure and framework-free so it can be unit tested.
 *
 * Timing (for the timeline) uses the browser's receive time of each event,
 * so it works live without the server sending clocks.
 */
import type { AgentType, ArtifactsPayload, Plan, TaskMetadata } from '../types';

export type Priority = 'balanced' | 'quality' | 'speed' | 'cost';
export type TaskStatus = 'queued' | 'running' | 'done' | 'failed' | 'skipped';
export type RunPhase = 'idle' | 'planning' | 'running' | 'done' | 'error' | 'stopped';

export interface Segment {
  start: number;
  end?: number;
  status: 'running' | 'done' | 'failed';
  model?: string;
}

export interface TaskView {
  id: string;
  agent: AgentType;
  description: string;
  wave: number;
  status: TaskStatus;
  model?: string;
  reason?: string;
  attempts: number;
  failedModels: string[];
  alternatives: { model: string; cost: number }[];
  cost?: number;
  premiumCost?: number;
  tokens?: number;
  latency?: number;
  confidence?: number;
  error?: string;
  result?: string;
  segments: Segment[];
}

export interface ActivityItem {
  at: number;
  agent?: AgentType;
  tone: 'info' | 'ok' | 'warn' | 'error';
  text: string;
}

export interface RunMetrics {
  totalTasks: number;
  completedTasks: number;
  failedTasks: number;
  totalCost: number;
  premiumCost?: number;
  averageConfidence: number;
  totalLatency: number;
}

export interface RunState {
  phase: RunPhase;
  objective: string;
  priority: Priority;
  startedAt: number;
  finishedAt?: number;
  planStartedAt?: number;
  planReadyAt?: number;
  tasks: TaskView[];
  activity: ActivityItem[];
  artifacts: ArtifactsPayload | null;
  metrics: RunMetrics | null;
  warnings: string[];
  error?: string;
}

export const AGENT_ORDER: AgentType[] = ['planner', 'research', 'engineering', 'marketing'];

export function initialRunState(objective = '', priority: Priority = 'balanced', now = 0): RunState {
  return {
    phase: objective ? 'planning' : 'idle',
    objective,
    priority,
    startedAt: now,
    tasks: [],
    activity: [],
    artifacts: null,
    metrics: null,
    warnings: [],
  };
}

const SKIP_MARKER = 'Task skipped';

function shortModel(model?: string): string {
  return model ? model.split('/').pop() || model : 'model';
}

/** Same grouping the orchestrator uses: research → engineering → marketing → anything else. */
function assignWaves(agents: AgentType[]): Map<AgentType, number> {
  const order: AgentType[] = ['research', 'engineering', 'marketing'];
  const present = order.filter((a) => agents.includes(a));
  const waves = new Map<AgentType, number>();
  present.forEach((a, i) => waves.set(a, i + 1));
  let next = present.length + 1;
  for (const a of agents) if (!waves.has(a)) waves.set(a, next++);
  return waves;
}

function taskFromPlan(task: Plan['tasks'][number], wave: number): TaskView {
  return {
    id: task.id,
    agent: task.assignedTo ?? 'engineering',
    description: task.description,
    wave,
    status: 'queued',
    attempts: 0,
    failedModels: [],
    alternatives: [],
    segments: [],
  };
}

function closeRunning(segments: Segment[], at: number, status: 'done' | 'failed'): Segment[] {
  return segments.map((s) => (s.status === 'running' ? { ...s, end: at, status } : s));
}

function updateTask(state: RunState, id: string, fn: (t: TaskView) => TaskView): RunState {
  return { ...state, tasks: state.tasks.map((t) => (t.id === id ? fn(t) : t)) };
}

function log(state: RunState, item: ActivityItem): RunState {
  return { ...state, activity: [item, ...state.activity] };
}

function agentOf(state: RunState, taskId: string): AgentType | undefined {
  return state.tasks.find((t) => t.id === taskId)?.agent;
}

function label(agent?: AgentType): string {
  return agent ? agent[0].toUpperCase() + agent.slice(1) : 'Task';
}

// SSE payloads are JSON from our own API route.
type EventData = Record<string, unknown> & {
  taskId?: string;
  model?: string;
  reason?: string;
  error?: string;
  metadata?: TaskMetadata;
  result?: unknown;
};

export function reduceRunEvent(state: RunState, event: string, raw: unknown, at: number): RunState {
  const data = (raw ?? {}) as EventData;
  const t = at - state.startedAt;

  switch (event) {
    case 'planning':
      return { ...state, phase: 'planning', planStartedAt: t };

    case 'plan_created': {
      const plan = raw as Plan;
      const waves = assignWaves(plan.tasks.map((x) => x.assignedTo ?? 'engineering'));
      const tasks = plan.tasks.map((x) => taskFromPlan(x, waves.get(x.assignedTo ?? 'engineering') ?? 1));
      const waveCount = new Set(tasks.map((x) => x.wave)).size;
      return log(
        { ...state, phase: 'running', tasks, planReadyAt: t, planStartedAt: state.planStartedAt ?? 0 },
        {
          at: t,
          agent: 'planner',
          tone: 'info',
          text: `Plan ready · ${tasks.length} task${tasks.length === 1 ? '' : 's'} in ${waveCount} wave${waveCount === 1 ? '' : 's'}`,
        },
      );
    }

    case 'task_start': {
      if (!data.taskId) return state;
      const next = updateTask(state, data.taskId, (task) => ({
        ...task,
        status: 'running',
        model: data.model ?? task.model,
        reason: data.reason ?? task.reason,
        attempts: task.attempts + 1,
        segments: [...closeRunning(task.segments, t, 'failed'), { start: t, status: 'running', model: data.model }],
      }));
      const agent = agentOf(state, data.taskId);
      return log(next, { at: t, agent, tone: 'info', text: `${label(agent)} started on ${shortModel(data.model)}` });
    }

    case 'task_retry': {
      if (!data.taskId) return state;
      const task = state.tasks.find((x) => x.id === data.taskId);
      const next = updateTask(state, data.taskId, (x) => ({
        ...x,
        failedModels: x.model ? [...x.failedModels, x.model] : x.failedModels,
        segments: closeRunning(x.segments, t, 'failed'),
      }));
      return log(next, {
        at: t,
        agent: task?.agent,
        tone: 'error',
        text: `${shortModel(task?.model)} failed (${String(data.error ?? 'error').slice(0, 80)}), retrying`,
      });
    }

    case 'task_complete': {
      if (!data.taskId) return state;
      const meta = data.metadata;
      const skipped = typeof data.result === 'string' && data.result.startsWith(SKIP_MARKER);
      const next = updateTask(state, data.taskId, (task) => {
        const used = meta?.selectedModel ?? task.model;
        const failedModels =
          used && task.model && used !== task.model && !task.failedModels.includes(task.model)
            ? [...task.failedModels, task.model]
            : task.failedModels;
        return {
          ...task,
          status: skipped ? 'skipped' : 'done',
          model: used,
          failedModels,
          alternatives: meta?.alternatives ?? task.alternatives,
          cost: meta?.actualCost,
          premiumCost: meta?.premiumCost,
          tokens: meta?.tokens,
          latency: meta?.latency,
          confidence: meta?.confidence,
          result: typeof data.result === 'string' ? data.result : JSON.stringify(data.result ?? ''),
          segments: closeRunning(task.segments, t, 'done'),
        };
      });
      const agent = agentOf(state, data.taskId);
      const cost = meta?.actualCost != null ? ` · $${meta.actualCost.toFixed(4)}` : '';
      return log(next, { at: t, agent, tone: 'ok', text: `${label(agent)} finished${cost}` });
    }

    case 'task_failed': {
      if (!data.taskId) return state;
      const next = updateTask(state, data.taskId, (task) => ({
        ...task,
        status: 'failed',
        error: data.error,
        segments: closeRunning(task.segments, t, 'failed'),
      }));
      const agent = agentOf(state, data.taskId);
      return log(next, { at: t, agent, tone: 'error', text: `${label(agent)} failed: ${String(data.error ?? '').slice(0, 120)}` });
    }

    case 'result': {
      const plan = data.plan as Plan | undefined;
      let tasks = state.tasks;
      if (plan) {
        tasks = tasks.map((task) => {
          const final = plan.tasks.find((x) => x.id === task.id);
          const text = typeof final?.result === 'string' ? final.result : undefined;
          if (text?.startsWith(SKIP_MARKER)) return { ...task, status: 'skipped' };
          return task.result || !text ? task : { ...task, result: text };
        });
      }
      const artifacts = (data.artifacts as ArtifactsPayload | null) ?? null;
      const fileCount = artifacts ? Object.keys(artifacts.vfs).length : 0;
      const next: RunState = {
        ...state,
        phase: 'done',
        finishedAt: t,
        tasks,
        artifacts,
        metrics: (data.metrics as RunMetrics | undefined) ?? null,
        warnings: (data.warnings as string[] | undefined) ?? [],
      };
      return fileCount > 0
        ? log(next, { at: t, agent: 'engineering', tone: 'ok', text: `${fileCount} file${fileCount === 1 ? '' : 's'} ready in the workspace` })
        : next;
    }

    case 'error':
      return log(
        { ...state, phase: 'error', finishedAt: t, error: String(data.error ?? 'Run failed') },
        { at: t, tone: 'error', text: String(data.error ?? 'Run failed') },
      );

    default:
      return state;
  }
}

export function stopRun(state: RunState, at: number): RunState {
  const t = at - state.startedAt;
  return {
    ...state,
    phase: 'stopped',
    finishedAt: t,
    tasks: state.tasks.map((task) =>
      task.status === 'running'
        ? { ...task, status: 'failed', error: 'Stopped', segments: closeRunning(task.segments, t, 'failed') }
        : task,
    ),
  };
}

/** Money spent so far: completed task costs (planner is rule-based and free). */
export function spentSoFar(state: RunState): number {
  return state.metrics?.totalCost ?? state.tasks.reduce((sum, t) => sum + (t.cost ?? 0), 0);
}

export function premiumTotal(state: RunState): number | null {
  if (state.metrics?.premiumCost != null) return state.metrics.premiumCost;
  const done = state.tasks.filter((t) => t.premiumCost != null);
  return done.length ? done.reduce((s, t) => s + (t.premiumCost ?? 0), 0) : null;
}

export function formatCost(value: number | null | undefined): string {
  if (value == null) return '—';
  if (value === 0) return '$0';
  if (value < 0.0001) return '<$0.0001';
  return `$${value < 0.1 ? value.toFixed(4) : value.toFixed(2)}`;
}

export function formatSeconds(ms: number | null | undefined): string {
  if (ms == null) return '—';
  return `${(ms / 1000).toFixed(1)}s`;
}

export function formatTokens(n: number | null | undefined): string {
  if (n == null) return '—';
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k tok` : `${n} tok`;
}

export { shortModel };
