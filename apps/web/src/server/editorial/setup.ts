import "server-only";
import { getEnv } from "../env";
import { anthropicClient } from "./anthropic-client";
import { createFakeFetcher, createFakeModel } from "./fake";
import { httpFetcher } from "./fetcher";
import type { ModelClient, PageFetcher } from "./ports";

/**
 * هل الخط مفعّل، وبأي نموذج؟ (القرار 136) بلا `ANTHROPIC_API_KEY`: مطفأ («غير مفعّل»). `EDITORIAL_MODEL=fake`
 * (عنوان الجهاز وحده، يفرضه محلل البيئة): النموذج والجالب الوهميان بلا شبكة لاختبارات المتصفح.
 */
export interface EditorialEngine {
  readonly client: ModelClient;
  readonly fetcher: PageFetcher;
  readonly mode: "live" | "fake";
}

export function editorialEngine(): EditorialEngine | null {
  const { EDITORIAL } = getEnv();
  if (EDITORIAL.model === "fake") {
    return { client: createFakeModel().client, fetcher: createFakeFetcher().fetcher, mode: "fake" };
  }
  return EDITORIAL.apiKey === null
    ? null
    : { client: anthropicClient(EDITORIAL.apiKey), fetcher: httpFetcher, mode: "live" };
}

/** فحص وجود فقط، للوحة. */
export function editorialEnabled(): boolean {
  const { EDITORIAL } = getEnv();
  return EDITORIAL.model === "fake" || EDITORIAL.apiKey !== null;
}
