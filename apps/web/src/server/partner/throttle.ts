import "server-only";
import { findExhaustedRateLimits, type RateLimitKey } from "@masar/db";
import { PARTNER_PIN_LIMITS } from "@/config/auth-limits";
import { getDb } from "../db";
import { addressSubject } from "../http/client-ip";
import { consumeLimits, rateLimitKey, type LimitOutcome } from "../rate-limit/shared";

/** أطول معرّف يُستعمل مفتاحًا: ما زاد يُقصّ فلا يكبر المدخل المختلق. */
const MAX_SLUG_KEY_LENGTH = 64;
const SLUG_RULES = [PARTNER_PIN_LIMITS.slugWindow, PARTNER_PIN_LIMITS.slugDay] as const;

function slugSubject(slug: string): string {
  return slug.trim().toLowerCase().slice(0, MAX_SLUG_KEY_LENGTH);
}

/**
 * يحجز محاولة دخول شريك على العنوان وعلى المعرّف (موحَّدًا) قبل فحص الرمز. الفاشلة تبقى معدودة، والناجحة
 * يردّها المستدعي. العدّ في القاعدة: يصمد لإعادة التشغيل، وتعطّله يرفض الدخول.
 */
export function reservePartnerPinAttempt(ip: string, slug: string): Promise<LimitOutcome> {
  const address = addressSubject(ip);
  return consumeLimits([
    { rule: PARTNER_PIN_LIMITS.ipWindow, subject: address },
    { rule: PARTNER_PIN_LIMITS.ipDay, subject: address },
    ...SLUG_RULES.map((rule) => ({ rule, subject: slugSubject(slug) })),
  ]);
}

/** هل بلغت هذه المحاولة حد الشريك نفسه؟ (حد العنوان ليس قفلًا للشريك.) */
export function reachesPartnerLock(outcome: LimitOutcome): boolean {
  const slugScopes: readonly string[] = SLUG_RULES.map((rule) => rule.scope);
  return (
    outcome.allowed &&
    outcome.leases.some((lease) => lease.exhausted && slugScopes.includes(lease.key.scope))
  );
}

/** عدّادات قفل الشريك، لفكّه من اللوحة. */
export function partnerLockCounters(slug: string): readonly RateLimitKey[] {
  return SLUG_RULES.map((rule) => rateLimitKey(rule, slugSubject(slug)));
}

/** معرّفات الشركاء المقفلين الآن، لعرضها في اللوحة. */
export async function findLockedPartners(
  slugs: readonly string[],
  now: Date,
): Promise<ReadonlySet<string>> {
  const locked = await Promise.all(
    SLUG_RULES.map(async (rule) => {
      const slugByHash = new Map(
        slugs.map((slug) => [rateLimitKey(rule, slugSubject(slug)).subjectHash, slug]),
      );
      const hashes = [...slugByHash.keys()];
      const found = await findExhaustedRateLimits(getDb(), rule.scope, hashes, rule.limit, now);
      return hashes.filter((hash) => found.has(hash)).map((hash) => slugByHash.get(hash) ?? "");
    }),
  );
  return new Set(locked.flat());
}
