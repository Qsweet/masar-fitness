import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type {
  BetaMessage,
  BetaMessageParam,
  BetaMessageStreamParams,
  BetaToolUnion,
  BetaUsage,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { EDITORIAL_MODEL } from "@/config/editorial";
import { NO_USAGE, type ModelClient, type ModelRequest, type ModelResult, type ModelUsage } from "./ports";

/**
 * النموذج الحقيقي (مهارة claude-api): Messages API بالبث و`finalMessage()`، وتفكير تكيّفي (لا يُطفأ في
 * هذا النموذج) بجهد كل مرحلة، ومخرج بمخطط (`output_config.format`)، وأداتا البحث والجلب الخادميتان
 * للباحث وحده بالنطاقات المسموحة، والتحويل الاحتياطي عند الرفض (`fallbacks: "default"`) مع حساب أسعار
 * النموذج الذي خدم فعلًا. `pause_turn` يُستأنف، والإعادة عند 429/5xx من SDK نفسه (`maxRetries`).
 * المفتاح يُمرَّر عند البناء ولا يُطبع أبدًا.
 */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const MAX_RETRIES = 2;
const REQUEST_TIMEOUT_MS = 15 * 60 * 1000;
/** استئنافات `pause_turn` للباحث قبل اعتبار الرد مقطوعًا */
const MAX_CONTINUATIONS = 4;

function toolsOf(request: ModelRequest): BetaToolUnion[] | undefined {
  const web = request.webTools;
  if (web === undefined) {
    return undefined;
  }
  return [
    {
      type: "web_search_20260209",
      name: "web_search",
      allowed_domains: [...web.allowedDomains],
      max_uses: web.maxSearches,
    },
    {
      type: "web_fetch_20260209",
      name: "web_fetch",
      allowed_domains: [...web.allowedDomains],
      max_uses: web.maxFetches,
      max_content_tokens: web.maxFetchTokens,
    },
  ];
}

function paramsOf(request: ModelRequest, messages: BetaMessageParam[]): BetaMessageStreamParams {
  const tools = toolsOf(request);
  return {
    model: EDITORIAL_MODEL,
    max_tokens: request.maxTokens,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: request.effort, format: { type: "json_schema", schema: request.schema } },
    system: request.system.map((block) => ({
      type: "text" as const,
      text: block.text,
      ...(block.cache ? { cache_control: { type: "ephemeral" as const } } : {}),
    })),
    messages,
    ...(tools === undefined ? {} : { tools }),
  };
}

function addUsage(total: ModelUsage, usage: BetaUsage): ModelUsage {
  return {
    inputTokens: total.inputTokens + usage.input_tokens,
    outputTokens: total.outputTokens + usage.output_tokens,
    cacheWriteTokens: total.cacheWriteTokens + (usage.cache_creation_input_tokens ?? 0),
    cacheReadTokens: total.cacheReadTokens + (usage.cache_read_input_tokens ?? 0),
    webSearches: total.webSearches + (usage.server_tool_use?.web_search_requests ?? 0),
  };
}

function finalText(message: BetaMessage): string {
  const texts = message.content.flatMap((block) => (block.type === "text" ? [block.text] : []));
  return texts.at(-1) ?? "";
}

function resultOf(message: BetaMessage, usage: ModelUsage): ModelResult | null {
  switch (message.stop_reason) {
    case "pause_turn":
      return null;
    case "refusal":
      return { kind: "refused", model: message.model, usage };
    case "max_tokens":
    case "model_context_window_exceeded":
      return { kind: "truncated", model: message.model, usage };
    default:
      return { kind: "ok", text: finalText(message), model: message.model, usage };
  }
}

async function complete(sdk: Anthropic, request: ModelRequest): Promise<ModelResult> {
  const messages: BetaMessageParam[] = [{ role: "user", content: request.user }];
  let usage = NO_USAGE;
  let model: string = EDITORIAL_MODEL;
  for (let turn = 0; turn <= MAX_CONTINUATIONS; turn += 1) {
    let message: BetaMessage;
    try {
      message = await sdk.beta.messages.stream(paramsOf(request, messages)).finalMessage();
    } catch (error) {
      if (error instanceof Anthropic.APIError) {
        return { kind: "error", model, usage };
      }
      throw error;
    }
    usage = addUsage(usage, message.usage);
    model = message.model;
    const result = resultOf(message, usage);
    if (result !== null) {
      return result;
    }
    messages.push({ role: "assistant", content: message.content });
  }
  return { kind: "truncated", model, usage };
}

export function anthropicClient(apiKey: string): ModelClient {
  const sdk = new Anthropic({ apiKey, maxRetries: MAX_RETRIES, timeout: REQUEST_TIMEOUT_MS });
  return { complete: (request) => complete(sdk, request) };
}
