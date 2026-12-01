import type { AgentContext, AgentResponse, AgentType, Plan, Task } from './types';
import type { IntentClassification } from './intent-classifier';
import { SharedMemory } from './shared-memory';
import { OpenRouterClient } from './openrouter-client';

export interface AgentRuntimeConfig {
  model: string;
  maxTokens?: number;
  temperature?: number;
}

export abstract class BaseAgent {
  protected agentType: AgentType;
  protected model: string;
  protected openRouterClient: OpenRouterClient;
  protected sharedMemory: SharedMemory;
  protected maxTokens: number = 3072;
  protected temperature: number = 0.4;

  constructor(
    agentType: AgentType,
    model: string,
    openRouterClient: OpenRouterClient,
    sharedMemory: SharedMemory,
  ) {
    this.agentType = agentType;
    this.model = model;
    this.openRouterClient = openRouterClient;
    this.sharedMemory = sharedMemory;
  }

  abstract getSystemPrompt(): string;

  /** Intent written to shared memory by the planner (undefined before planning). */
  protected getIntent(): IntentClassification | undefined {
    return this.sharedMemory.get('intent_classification') as IntentClassification | undefined;
  }

  /** The user's objective for the current run. */
  protected getObjective(): string {
    return (this.sharedMemory.get('last_plan') as Plan | undefined)?.objective ?? '';
  }

  protected getTask(taskId: string): (Partial<Task> & { skill?: string }) | undefined {
    return this.sharedMemory.get(`task_${taskId}`) as Partial<Task> | undefined;
  }

  /**
   * Return a per-task copy of this agent configured with the router's selection.
   * Tasks in the same wave run concurrently, so mutating a shared agent instance
   * would let one task overwrite another task's model / token budget mid-flight.
   */
  withRuntime(config: AgentRuntimeConfig): this {
    const copy = Object.assign(Object.create(Object.getPrototypeOf(this)), this) as this;
    copy.model = config.model;
    if (config.maxTokens != null) copy.maxTokens = config.maxTokens;
    if (config.temperature != null) copy.temperature = config.temperature;
    return copy;
  }

  getAgentConfidence(): number {
    const confidenceMap: Record<AgentType, number> = {
      engineering: 0.85,
      research: 0.9,
      marketing: 0.8,
      planner: 0.88,
    };
    return confidenceMap[this.agentType] || 0.85;
  }

  /** Chat using the runtime-selected model + token/temperature budget. */
  protected async chatForTask(
    messages: { role: 'user' | 'assistant'; content: string }[],
    systemPrompt: string,
  ) {
    return this.openRouterClient.chat(
      this.model,
      messages,
      systemPrompt,
      this.maxTokens,
      this.temperature,
    );
  }

  async execute(context: AgentContext): Promise<AgentResponse> {
    try {
      const systemPrompt = this.getSystemPrompt();
      const userMessage = {
        role: 'user' as const,
        content: this.buildPrompt(context),
      };

      const response = await this.chatForTask([userMessage], systemPrompt);

      if (response.usage) {
        this.sharedMemory.set(`task_${context.taskId}_usage`, response.usage);
      }

      const parsedResponse = this.parseResponse(response.content, context.taskId);
      this.sharedMemory.set(`task_${context.taskId}_result`, parsedResponse.result);
      this.sharedMemory.set(`task_${context.taskId}_reasoning`, parsedResponse.reasoning);
      this.sharedMemory.set(`task_${context.taskId}_model`, this.model);

      return parsedResponse;
    } catch (error) {
      return {
        taskId: context.taskId,
        result: `Failed to complete task: ${error instanceof Error ? error.message : 'Unknown error'}`,
        reasoning: 'Task execution failed',
        success: false,
      };
    }
  }

  protected buildPrompt(context: AgentContext): string {
    return `Task: ${context.taskId}

Complete this task concisely. Prefer short, structured output.
Return JSON:
{
  "result": "result here",
  "reasoning": "brief reasoning",
  "success": true
}`;
  }

  protected parseResponse(response: string, taskId: string): AgentResponse {
    if (!response.trim()) {
      return {
        taskId,
        result: 'Task completed successfully',
        reasoning: 'No additional content returned',
        success: true,
      };
    }

    try {
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        return {
          taskId,
          result: response,
          reasoning: 'Parsed as plain text',
          success: true,
        };
      }

      const parsed = JSON.parse(jsonMatch[0]);
      return {
        taskId,
        result: parsed.result || response,
        reasoning: parsed.reasoning || '',
        nextSteps: parsed.nextSteps,
        success: parsed.success !== false,
      };
    } catch {
      return {
        taskId,
        result: response,
        reasoning: 'Response parsed as plain text',
        success: true,
      };
    }
  }
}
