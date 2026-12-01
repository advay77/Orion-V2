import { describe, expect, it } from 'vitest';
import {
  initialRunState,
  reduceRunEvent,
  stopRun,
  spentSoFar,
  premiumTotal,
  formatCost,
  type RunState,
} from './run-state';
import type { Plan } from '../types';

const now = '2026-01-01T00:00:00.000Z';
const plan: Plan = {
  id: 'p1',
  objective: 'Build a landing page',
  status: 'executing',
  createdAt: now,
  updatedAt: now,
  tasks: [
    { id: 't-eng', description: 'Build it', priority: 'high', status: 'pending', assignedTo: 'engineering', createdAt: now, updatedAt: now },
    { id: 't-res', description: 'Research it', priority: 'high', status: 'pending', assignedTo: 'research', createdAt: now, updatedAt: now },
    { id: 't-mkt', description: 'Write copy', priority: 'low', status: 'pending', assignedTo: 'marketing', createdAt: now, updatedAt: now },
  ],
};

function run(events: [string, unknown, number][]): RunState {
  return events.reduce((s, [e, d, at]) => reduceRunEvent(s, e, d, at), initialRunState('Build a landing page', 'balanced', 1000));
}

describe('run-state reducer', () => {
  it('orders waves research → engineering → marketing regardless of plan order', () => {
    const s = run([['planning', {}, 1000], ['plan_created', plan, 1500]]);
    const wave = Object.fromEntries(s.tasks.map((t) => [t.agent, t.wave]));
    expect(wave).toEqual({ research: 1, engineering: 2, marketing: 3 });
    expect(s.phase).toBe('running');
    expect(s.planReadyAt).toBe(500);
  });

  it('records a failed segment on retry and the fallback model on completion', () => {
    const s = run([
      ['plan_created', plan, 1500],
      ['task_start', { taskId: 't-eng', model: 'qwen/qwen3-coder', reason: 'coder' }, 2000],
      ['task_retry', { taskId: 't-eng', error: '429' }, 3000],
      ['task_start', { taskId: 't-eng', model: 'deepseek/deepseek-chat' }, 4000],
      [
        'task_complete',
        {
          taskId: 't-eng',
          result: '```html path="index.html"\n<p/>\n```',
          metadata: {
            selectedModel: 'deepseek/deepseek-chat',
            actualCost: 0.0064,
            premiumCost: 0.05,
            alternatives: [{ model: 'qwen/qwen3-coder', cost: 0.008 }],
            tokens: 2400,
            latency: 3000,
            confidence: 0.86,
          },
        },
        7000,
      ],
    ]);
    const eng = s.tasks.find((t) => t.id === 't-eng')!;
    expect(eng.status).toBe('done');
    expect(eng.attempts).toBe(2);
    expect(eng.failedModels).toEqual(['qwen/qwen3-coder']);
    expect(eng.segments.map((x) => x.status)).toEqual(['failed', 'done']);
    expect(eng.segments[1]).toMatchObject({ start: 3000, end: 6000 });
    expect(spentSoFar(s)).toBeCloseTo(0.0064);
    expect(premiumTotal(s)).toBeCloseTo(0.05);
    expect(s.activity[0].text).toContain('$0.0064');
  });

  it('marks agent-skipped tasks as skipped, not done', () => {
    const s = run([
      ['plan_created', plan, 1500],
      ['task_complete', { taskId: 't-mkt', result: 'Task skipped - agent not required for this intent' }, 2000],
    ]);
    expect(s.tasks.find((t) => t.id === 't-mkt')!.status).toBe('skipped');
  });

  it('prefers server metrics once the result arrives', () => {
    const s = run([
      ['plan_created', plan, 1500],
      ['result', { plan, metrics: { totalCost: 0.01, premiumCost: 0.05, totalTasks: 3, completedTasks: 3, failedTasks: 0, averageConfidence: 0.8, totalLatency: 1 }, artifacts: null }, 9000],
    ]);
    expect(s.phase).toBe('done');
    expect(spentSoFar(s)).toBe(0.01);
    expect(premiumTotal(s)).toBe(0.05);
  });

  it('stop closes running work as failed', () => {
    let s = run([['plan_created', plan, 1500], ['task_start', { taskId: 't-res', model: 'x/y' }, 2000]]);
    s = stopRun(s, 2500);
    expect(s.phase).toBe('stopped');
    expect(s.tasks.find((t) => t.id === 't-res')!.segments[0]).toMatchObject({ status: 'failed', end: 1500 });
  });

  it('formats costs readably', () => {
    expect(formatCost(0)).toBe('$0');
    expect(formatCost(0.00001)).toBe('<$0.0001');
    expect(formatCost(0.0103)).toBe('$0.0103');
    expect(formatCost(1.234)).toBe('$1.23');
    expect(formatCost(null)).toBe('—');
  });
});
