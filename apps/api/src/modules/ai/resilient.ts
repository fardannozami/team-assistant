import { AiProviderError, chatWithTools, isImageRejected, type AiConfig, type ChatMessage, type ChatResult, type ToolSpec } from "./client.js";
import { chatWithClaude, claudeFallbackAvailable } from "./claude-fallback.js";
import { logger } from "./persistence.js";

// The provider, made sturdier: a short overload (Gemini's "high demand" 503) is tried again after a
// pause, and when it still fails the operator workspace's turn goes to Claude Code on the host. After
// a failure the next few minutes go straight to Claude, so one conversation does not wait out the
// retries on every turn.

/** Errors worth another try: the provider overloaded or briefly down, or not reachable at all. */
export function isTransient(error: unknown): boolean {
  if (error instanceof AiProviderError) return [500, 502, 503, 504].includes(error.status);
  return error instanceof Error && error.message.startsWith("AI provider unreachable");
}

/** AI_RETRY_DELAYS_MS ("1000,3000" when unset): the pause before each retry; "" turns retries off. */
function retryDelays(): number[] {
  const raw = process.env.AI_RETRY_DELAYS_MS ?? "1000,3000";
  return raw.split(",").map((part) => Number(part.trim())).filter((ms) => Number.isFinite(ms) && ms >= 0 && raw.trim() !== "");
}

/** After the provider failed, Claude takes the workspace's turns for this long. */
const PROVIDER_DOWN_MS = 3 * 60_000;
const providerDownUntil = new Map<string, number>();

/** The model logged for a turn Claude Code answered. */
export const CLAUDE_FALLBACK_MODEL = "claude-code-fallback";

async function provider(config: AiConfig, messages: ChatMessage[], tools: ToolSpec[]): Promise<ChatResult> {
  const delays = retryDelays();
  for (let attempt = 0; ; attempt++) {
    try {
      return await chatWithTools(config, messages, tools);
    } catch (error) {
      if (!isTransient(error) || attempt >= delays.length) throw error;
      logger.warn({ err: error, attempt: attempt + 1 }, "AI provider failed; trying again");
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
}

/**
 * One turn of the agent: the workspace's provider (retried on a passing failure), else Claude Code
 * when this workspace has it. Throws the provider's error when neither answers.
 */
export async function chatResilient(config: AiConfig, messages: ChatMessage[], tools: ToolSpec[], workspaceId: string): Promise<ChatResult> {
  const fallback = claudeFallbackAvailable(workspaceId);
  if (!fallback || (providerDownUntil.get(workspaceId) ?? 0) < Date.now()) {
    try {
      const result = await provider(config, messages, tools);
      providerDownUntil.delete(workspaceId);
      return result;
    } catch (error) {
      // A text-only model refusing photos: Claude reads them, and the provider is not down.
      if (fallback && isImageRejected(error, messages)) {
        logger.warn({ err: error, workspaceId }, "AI provider cannot read images; Claude Code answers instead");
        return { model: CLAUDE_FALLBACK_MODEL, message: await chatWithClaude(workspaceId, messages, tools), usage: null };
      }
      if (!fallback) throw error;
      logger.warn({ err: error, workspaceId }, "AI provider failed; Claude Code answers instead");
      providerDownUntil.set(workspaceId, Date.now() + PROVIDER_DOWN_MS);
    }
  }
  return { model: CLAUDE_FALLBACK_MODEL, message: await chatWithClaude(workspaceId, messages, tools), usage: null };
}

/** For tests: forget which providers were down. */
export function resetProviderState() {
  providerDownUntil.clear();
}
