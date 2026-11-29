import type { ReferenceInput } from "@masar/db";
import { excerptFoundIn } from "@masar/domain";
import { ALLOWED_SOURCE_DOMAINS, MAX_SOURCES } from "@/config/editorial";
import type { PageFetcher } from "./ports";
import type { CandidateReference } from "./schemas";

/**
 * فاحص المراجع (كود لا نموذج، القرار 133): يجلب كل رابط من خادمنا بنفسه، ويقبله فقط إن كان https على
 * نطاق مسموح (وكذلك بعد التحويلات)، ورد 200 بصفحة نصية، **والمقطع المقتبس موجود في نصها** بعد التطبيع.
 * ما عدا ذلك يُسقط. المقبول «مفحوص آليًا» بوقت الفحص، **لا** «محقق بشريًا»: ذلك للمراجع في اللوحة.
 */
const OK_STATUS = 200;
const TEXT_TYPES = ["text/html", "text/plain", "application/xhtml+xml"];
const YEAR_MIN = 1900;

export function isAllowedSourceUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    return (
      url.protocol === "https:" &&
      url.username === "" &&
      url.password === "" &&
      ALLOWED_SOURCE_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`))
    );
  } catch {
    return false;
  }
}

const SCRIPT_OR_STYLE = /<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/giu;
const TAG = /<[^>]+>/gu;
const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "-",
  mdash: "-",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  hellip: "...",
};

function decodeEntity(entity: string): string {
  if (entity.startsWith("#x") || entity.startsWith("#X")) {
    return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
  }
  if (entity.startsWith("#")) {
    return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
  }
  return ENTITIES[entity.toLowerCase()] ?? `&${entity};`;
}

/** نص الصفحة كما يقرؤه الإنسان: بلا وسوم ولا سكربتات، والكيانات مفكوكة. */
export function pageText(html: string): string {
  return html
    .replace(SCRIPT_OR_STYLE, " ")
    .replace(TAG, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/giu, (_match, entity: string) => decodeEntity(entity));
}

export interface CheckResult {
  readonly kept: readonly ReferenceInput[];
  readonly dropped: number;
}

async function verified(
  fetcher: PageFetcher,
  candidate: CandidateReference,
): Promise<boolean> {
  if (!isAllowedSourceUrl(candidate.url) || candidate.year < YEAR_MIN) {
    return false;
  }
  const page = await fetcher(candidate.url);
  if (page === null || page.status !== OK_STATUS || !isAllowedSourceUrl(page.url)) {
    return false;
  }
  if (!TEXT_TYPES.some((type) => page.contentType.toLowerCase().startsWith(type))) {
    return false;
  }
  return excerptFoundIn(pageText(page.body), candidate.excerpt);
}

function referenceOf(candidate: CandidateReference, today: string, at: Date): ReferenceInput {
  return {
    url: candidate.url,
    title: candidate.title,
    publisher: { ar: candidate.publisherAr, en: candidate.publisherEn },
    year: candidate.year,
    lang: candidate.lang === "ar" ? null : candidate.lang,
    accessedOn: today,
    excerpt: candidate.excerpt,
    machineCheckedAt: at,
  };
}

/** يفحص المرشحين بالتتابع (بلا ضغط على المواقع)، بلا تكرار للرابط، حتى الحد الأقصى. */
export async function checkReferences(
  fetcher: PageFetcher,
  candidates: readonly CandidateReference[],
  clock: { readonly today: string; readonly now: Date },
): Promise<CheckResult & { readonly claims: readonly string[] }> {
  const kept: ReferenceInput[] = [];
  const claims: string[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  for (const candidate of candidates) {
    if (seen.has(candidate.url) || kept.length >= MAX_SOURCES) {
      dropped += 1;
      continue;
    }
    seen.add(candidate.url);
    if (await verified(fetcher, candidate)) {
      kept.push(referenceOf(candidate, clock.today, clock.now));
      claims.push(candidate.claim);
    } else {
      dropped += 1;
    }
  }
  return { kept, dropped, claims };
}
