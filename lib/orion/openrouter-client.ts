import OpenAI from 'openai';

/** Soft default — keep completion budgets modest so low OpenRouter balances still work. */
const DEFAULT_MAX_TOKENS = 3072;
const HARD_CAP_MAX_TOKENS = 8192;
const MAX_RETRIES = 4;
const REQUEST_TIMEOUT_MS = 90_000;

type ChatMessage = { role: 'user' | 'assistant'; content: string };
type AllMessage = { role: 'system' | 'user' | 'assistant'; content: string };
type ChatResult = {
  content: string;
  usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
  modelUsed?: string;
};

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function abortError(): Error {
  const err = new Error('Run cancelled');
  err.name = 'AbortError';
  return err;
}

/** Dead / redirected OpenRouter free slugs → current paid (or working) IDs */
const SLUG_ALIASES: Record<string, string> = {
  'deepseek/deepseek-r1:free': 'deepseek/deepseek-r1',
  'deepseek/deepseek-chat-v3.1:free': 'deepseek/deepseek-chat',
  'deepseek/deepseek-chat:free': 'deepseek/deepseek-chat',
  'qwen/qwen3-coder:free': 'qwen/qwen3-coder',
  'qwen/qwen3.6-plus:free': 'google/gemini-2.5-flash',
  'minimax/minimax-m2.5:free': 'google/gemini-2.5-flash',
  'glm-5-2': 'google/gemini-2.5-pro',
  'kimi/kimi-k2.7': 'google/gemini-2.5-flash',
};

export function normalizeModelSlug(model: string): string {
  const trimmed = model.trim();
  if (SLUG_ALIASES[trimmed]) return SLUG_ALIASES[trimmed];
  // Generic: deepseek/deepseek-r1:free → deepseek/deepseek-r1
  if (trimmed.endsWith(':free')) {
    return trimmed.replace(/:free$/, '');
  }
  return trimmed;
}

function extractSuggestedSlug(errorMessage: string): string | null {
  // "use this slug instead: deepseek/deepseek-r1"
  const match = errorMessage.match(/use this slug instead:\s*([a-z0-9_./:-]+)/i);
  return match ? normalizeModelSlug(match[1]) : null;
}

/** Parse OpenRouter 402: "can only afford 2383" */
export function extractAffordableMaxTokens(errorMessage: string): number | null {
  const afford = errorMessage.match(/can only afford\s+(\d+)/i);
  if (afford) {
    const n = Number(afford[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const requested = errorMessage.match(/requested up to\s+(\d+)\s+tokens/i);
  if (requested && /402|credits|afford/i.test(errorMessage)) {
    const n = Math.floor(Number(requested[1]) / 2);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

export function clampMaxTokens(requested: number, affordable?: number | null): number {
  const envCap = Number(process.env.ORION_MAX_TOKENS);
  const hardCap =
    Number.isFinite(envCap) && envCap > 0
      ? Math.min(envCap, HARD_CAP_MAX_TOKENS)
      : HARD_CAP_MAX_TOKENS;
  let tokens = Math.max(256, Math.min(Math.floor(requested), hardCap));
  if (affordable != null && Number.isFinite(affordable)) {
    // Leave a small buffer so residual credit estimate still covers the call
    tokens = Math.min(tokens, Math.max(256, Math.floor(affordable) - 16));
  }
  return tokens;
}

export interface OpenRouterClientOptions {
  /** Aborts in-flight and pending requests (e.g. when the browser disconnects). */
  signal?: AbortSignal;
}

export class OpenRouterClient {
  private client: OpenAI;
  private signal?: AbortSignal;

  constructor(apiKey: string, options: OpenRouterClientOptions = {}) {
    this.signal = options.signal;
    this.client = new OpenAI({
      baseURL: 'https://openrouter.ai/api/v1',
      apiKey: apiKey,
      timeout: REQUEST_TIMEOUT_MS,
      maxRetries: 0,
      defaultHeaders: {
        'HTTP-Referer': process.env.ORION_PUBLIC_URL || 'https://orion-v2-liart.vercel.app',
        'X-Title': 'Orion',
      },
    });
  }

  private buildMessages(messages: ChatMessage[], systemPrompt?: string): AllMessage[] {
    const allMessages: AllMessage[] = [];
    if (systemPrompt) {
      allMessages.push({ role: 'system', content: systemPrompt });
    }
    allMessages.push(...(messages as AllMessage[]));
    return allMessages;
  }

  async chat(
    model: string,
    messages: ChatMessage[],
    systemPrompt?: string,
    maxTokens: number = DEFAULT_MAX_TOKENS,
    temperature: number = 0.4,
  ): Promise<ChatResult> {
    let activeModel = normalizeModelSlug(model);
    let activeMaxTokens = clampMaxTokens(maxTokens);
    const allMessages = this.buildMessages(messages, systemPrompt);
    let lastError: Error | null = null;
    const tried = new Set<string>();
    let creditFallbackUsed = false;

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      if (this.signal?.aborted) throw abortError();
      tried.add(`${activeModel}@${activeMaxTokens}`);
      try {
        const response = await this.client.chat.completions.create({
          model: activeModel,
          max_tokens: activeMaxTokens,
          messages: allMessages,
          temperature,
        }, { signal: this.signal });

        const content = response.choices[0]?.message?.content ?? '';
        return {
          content,
          modelUsed: activeModel,
          usage: response.usage
            ? {
                prompt_tokens: response.usage.prompt_tokens,
                completion_tokens: response.usage.completion_tokens,
                total_tokens: response.usage.total_tokens,
              }
            : undefined,
        };
      } catch (err) {
        if (this.signal?.aborted) throw abortError();
        lastError = err instanceof Error ? err : new Error(String(err));
        const msg = lastError.message;

        // OpenRouter often returns: free slug dead → use paid slug
        const suggested = extractSuggestedSlug(msg);
        if (suggested && !tried.has(`${suggested}@${activeMaxTokens}`)) {
          console.warn(`[OpenRouterClient] ${activeModel} unavailable → switching to ${suggested}`);
          activeModel = suggested;
          continue;
        }

        // 402: credit / max_tokens too high → retry with affordable cap
        const affordable = extractAffordableMaxTokens(msg);
        if ((msg.includes('402') || /afford|more credits/i.test(msg)) && affordable != null) {
          const reduced = clampMaxTokens(Math.min(activeMaxTokens, affordable), affordable);
          if (reduced < activeMaxTokens && !tried.has(`${activeModel}@${reduced}`)) {
            console.warn(
              `[OpenRouterClient] 402 credit limit — reducing max_tokens ${activeMaxTokens} → ${reduced}`,
            );
            activeMaxTokens = reduced;
            continue;
          }
          // Still can't afford this model — switch to cheap flash once
          const flashKey = `google/gemini-2.5-flash@${reduced}`;
          if (!creditFallbackUsed && !tried.has(flashKey)) {
            console.warn(
              `[OpenRouterClient] 402 — falling back to google/gemini-2.5-flash @ ${reduced} tokens`,
            );
            activeModel = 'google/gemini-2.5-flash';
            activeMaxTokens = reduced;
            creditFallbackUsed = true;
            continue;
          }
        }

        const isRetryable =
          msg.includes('429') ||
          msg.includes('503') ||
          msg.includes('timeout') ||
          msg.includes('network') ||
          msg.includes('404');

        if (!isRetryable || attempt === MAX_RETRIES - 1) break;

        if (msg.includes('404') && !tried.has(`openrouter/auto@${activeMaxTokens}`)) {
          activeModel = 'openrouter/auto';
          continue;
        }

        const backoff = Math.pow(2, attempt) * 1000;
        console.warn(
          `[OpenRouterClient] Retry ${attempt + 1}/${MAX_RETRIES} after ${backoff}ms — ${msg}`,
        );
        await sleep(backoff, this.signal);
      }
    }

    throw lastError ?? new Error('OpenRouterClient: unknown error after retries');
  }

}
