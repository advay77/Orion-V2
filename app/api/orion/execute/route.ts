import { z } from 'zod';
import {
  createOrionSystem,
  ArtifactEngine,
  VirtualFileSystem,
  hasExtractableCode,
  isSkippedTaskResult,
  type TaskMetadata,
} from '@/lib/orion';
import { NextRequest } from 'next/server';
import { currentUser } from '@/auth';

export const runtime = 'nodejs';
export const maxDuration = 300;

const ExecuteBodySchema = z.object({
  objective: z
    .string()
    .trim()
    .min(10, 'objective must be at least 10 characters')
    .max(3000, 'objective must be under 3000 characters'),
  priority: z.enum(['speed', 'quality', 'cost', 'balanced']).default('balanced'),
});

function jsonError(status: number, error: string, code: string, retryAfter?: number) {
  const body: Record<string, unknown> = { error, code };
  if (retryAfter != null) body.retryAfter = retryAfter;
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...(retryAfter != null ? { 'Retry-After': String(retryAfter) } : {}),
    },
  });
}

function encodeSSE(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

function toResultString(result: unknown): string {
  return typeof result === 'string' ? result : JSON.stringify(result);
}

/**
 * Reject cross-site requests. Session cookies are SameSite=Lax already; this
 * also blocks text/plain form posts that smuggle a JSON body.
 */
function isSameOriginJson(request: NextRequest): boolean {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().startsWith('application/json')) return false;
  const origin = request.headers.get('origin');
  if (!origin) return request.headers.get('sec-fetch-site') !== 'cross-site';
  try {
    return new URL(origin).host === request.headers.get('host');
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginJson(request)) {
    return jsonError(403, 'Cross-site requests are not allowed', 'FORBIDDEN');
  }
  const user = await currentUser();
  if (!user) {
    return jsonError(401, 'Sign in with an allowed GitHub account to run Orion', 'UNAUTHORIZED');
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonError(400, 'Invalid JSON body', 'INVALID_JSON');
  }

  const parsed = ExecuteBodySchema.safeParse(raw);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message || 'Invalid request body';
    return jsonError(422, msg, 'VALIDATION_ERROR');
  }

  const { objective: safeObjective, priority: safePriority } = parsed.data;

  const stream = new TransformStream<Uint8Array, Uint8Array>();
  const writer = stream.writable.getWriter();
  const encoder = new TextEncoder();

  const write = async (event: string, data: unknown) => {
    try {
      await writer.write(encoder.encode(encodeSSE(event, data)));
    } catch {
      // client disconnected
    }
  };

  (async () => {
    try {
      // Stop paying for LLM calls as soon as the browser disconnects or presses Stop.
      const orion = createOrionSystem({ signal: request.signal });
      const artifactEngine = new ArtifactEngine();

      orion.onExecutionUpdate(async (status: string, data: unknown) => {
        await write(status, data);
      });

      await write('connected', { message: 'Orion AI stream connected', objective: safeObjective });

      const plan = await orion.executePlan(safeObjective, safePriority);
      const executionState = orion.getExecutionState();
      const summary = orion.getPlanSummary();
      const memory = orion.getSharedMemory();
      const taskLogs = (memory.taskExecutionLog as TaskMetadata[] | undefined) ?? [];

      const engineResults: ReturnType<ArtifactEngine['process']>[] = [];
      const taskResults: Record<string, unknown> = {};
      const warnings: string[] = [];

      if (memory.research_degraded_note) {
        warnings.push(String(memory.research_degraded_note));
      }

      for (const task of plan.tasks) {
        if (!task.result) continue;
        const resultStr = toResultString(task.result);
        if (isSkippedTaskResult(resultStr)) {
          taskResults[task.id] = {
            description: task.description,
            status: task.status,
            agent: task.assignedTo,
            result: resultStr.substring(0, 500),
            fullResult: task.result,
            artifacts: [],
            skipped: true,
          };
          continue;
        }

        // Engineering always goes through the parser (pathless fences get stable paths).
        // Other agents only when output looks like extractable code.
        const shouldProcess =
          task.assignedTo === 'engineering' ||
          (task.assignedTo !== 'research' &&
            task.assignedTo !== 'marketing' &&
            hasExtractableCode(resultStr));

        let engineResult: ReturnType<ArtifactEngine['process']> | null = null;
        if (shouldProcess) {
          engineResult = artifactEngine.process(resultStr);
          if (engineResult.vfs.size > 0) {
            if (task.assignedTo === 'engineering') engineResults.unshift(engineResult);
            else engineResults.push(engineResult);
          }
        }

        taskResults[task.id] = {
          description: task.description,
          status: task.status,
          agent: task.assignedTo,
          result: resultStr.substring(0, 500),
          fullResult: task.result,
          artifacts: engineResult ? Array.from(engineResult.vfs.keys()) : [],
        };
      }

      // Fallback: engineering wrote to shared memory but task.result was empty/stripped
      if (engineResults.length === 0 && typeof memory.engineering_task_result === 'string') {
        const fallback = String(memory.engineering_task_result);
        if (hasExtractableCode(fallback) || fallback.includes('```')) {
          const engineResult = artifactEngine.process(fallback);
          if (engineResult.vfs.size > 0) {
            engineResults.push(engineResult);
            warnings.push('Recovered project files from engineering shared memory fallback.');
          }
        }
      }

      let finalResult: ReturnType<ArtifactEngine['merge']> | null = null;
      if (engineResults.length > 0) {
        finalResult = artifactEngine.merge(engineResults);
      } else {
        const engineeringRan = plan.tasks.some(
          (t) =>
            t.assignedTo === 'engineering' &&
            t.status === 'completed' &&
            t.result &&
            !isSkippedTaskResult(toResultString(t.result)),
        );
        if (engineeringRan) {
          warnings.push(
            'Engineering completed but no structured files were parsed. Models must return code fences (ideally path-tagged like ```tsx path="src/App.tsx").',
          );
        }
      }

      const sum = (pick: (log: TaskMetadata) => number) =>
        taskLogs.reduce((total, log) => total + (pick(log) || 0), 0);
      const totalCost = sum((log) => log.actualCost);
      const estimatedCost = sum((log) => log.estimatedCost);
      const premiumCost = sum((log) => log.premiumCost ?? log.actualCost);
      const avgConfidence = taskLogs.length > 0 ? sum((log) => log.confidence) / taskLogs.length : 0;
      const totalLatency = sum((log) => log.latency);

      await write('result', {
        success: true,
        plan,
        executionState,
        summary,
        taskResults,
        warnings,
        artifacts: finalResult
          ? {
              manifest: finalResult.manifest,
              vfs: VirtualFileSystem.toFlatRecord(finalResult.vfs),
              validation: {
                ...finalResult.validation,
                warnings: [...(finalResult.validation.warnings || []), ...warnings],
              },
              framework: finalResult.framework.id,
              previewable: finalResult.previewable,
            }
          : null,
        metrics: {
          totalTasks: plan.tasks.length,
          completedTasks: summary.completed,
          failedTasks: summary.failed,
          totalCost: Number(totalCost.toFixed(4)),
          estimatedCost: Number(estimatedCost.toFixed(4)),
          premiumCost: Number(premiumCost.toFixed(4)),
          averageConfidence: Number(avgConfidence.toFixed(2)),
          totalLatency,
          tasksPerSecond:
            totalLatency > 0
              ? Number(((plan.tasks.length / totalLatency) * 1000).toFixed(2))
              : 0,
        },
        executionLog: taskLogs,
      });
    } catch (error) {
      if (request.signal.aborted) return; // client is gone; nothing to report to
      await write('error', {
        error: error instanceof Error ? error.message : 'Failed to execute plan',
        code: 'EXECUTION_ERROR',
      });
    } finally {
      try {
        await writer.close();
      } catch {
        // already closed
      }
    }
  })();

  return new Response(stream.readable, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
