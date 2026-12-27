/**
 * تشغيل استيراد الأسعار من سطر الأوامر: يحدد النادي والموظف بلا تخمين، ويرجع الخطة سطورًا تُطبع. بلا
 * `apply` لا يكتب شيئًا. النادي: المسمّى، أو الوحيد؛ أكثر من نادٍ بلا تسمية رفض. الموظف: المسمّى ببريده، أو
 * المالك النشط الوحيد؛ وإلا رفض.
 */
import { ok, type DomainError, type Result } from "@masar/domain";
import type { Db } from "../client";
import { resolveImportClub, resolveImportStaff } from "./import-target";
import { applyPriceImport } from "./price-import-apply";
import { planPriceImport, type PlannedLine, type PriceImportPlan } from "./price-import";
import type { PriceImportData } from "./price-import-data";
import type { LinePromotion } from "./price-import-promotions";

export interface PriceImportRun {
  readonly apply: boolean;
  /** `--acknowledge-promotions`: يُطبَّق رغم عروض قائمة على ما يُسعَّر. */
  readonly acknowledgePromotions?: boolean;
  readonly clubSlug?: string | undefined;
  readonly staffEmail?: string | undefined;
  readonly data: PriceImportData;
  readonly now: Date;
}

export interface PriceImportReport {
  readonly applied: boolean;
  readonly clubSlug: string;
  readonly plan: PriceImportPlan;
  /** الخطة كما تُقرأ، سطرًا سطرًا. */
  readonly text: readonly string[];
}

const MINOR_PER_SAR = 100;
export const sar = (minor: number): string => (minor / MINOR_PER_SAR).toFixed(2);

function existingPlanText(planned: Extract<PlannedLine, { action: "reprice_plan" | "keep_plan" }>) {
  const { product, line } = planned;
  const version = product.currentVersion;
  const from = sar(version?.price.amountMinor ?? 0);
  const bonus = version?.bonusMonths ?? 0;
  const change =
    planned.action === "keep_plan"
      ? "السعر مطابق، يُختم فقط"
      : `السعر ${from} ← ${sar(line.priceMinor)}${bonus > 0 ? `، والأشهر المجانية ${String(bonus)} ← 0` : ""}`;
  return [
    `${product.slug} (${product.status}): ${change}`,
    ...planned.notes.map((note) => `    تنبيه: نص يذكر أشهرًا مجانية ولم يُغيَّر: «${note}»`),
  ];
}

function describe(planned: PlannedLine): string[] {
  switch (planned.action) {
    case "done":
      return ["استُورد من قبل: لا تغيير"];
    case "blocked":
      return [`موقوف: ${planned.reason}`];
    case "create_plan":
    case "create_tier":
      return [
        `منتج جديد مسودة «${planned.line.name.ar}» (${planned.line.slug}) بسعر ${sar(planned.line.priceMinor)}`,
      ];
    case "reprice_plan":
    case "keep_plan":
      return existingPlanText(planned);
    case "reprice_tier":
      return [
        `${planned.offer.slug}: السعر ${sar(planned.offer.priceMinor)} ← ${sar(planned.line.priceMinor)}`,
      ];
    case "keep_tier":
      return [`${planned.offer.slug}: السعر مطابق، يُختم فقط`];
  }
}

const RIYADH_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" });

export function promotionText(promotion: LinePromotion): string {
  const { effect, code, scope, scheduled } = promotion;
  const kind = code === null ? `عرض تلقائي «${promotion.name}»` : `كوبون ${code}`;
  const where = scope === "all_products" ? "كل المنتجات" : "هذا المنتج";
  const when = scheduled ? `مجدول من ${RIYADH_DAY.format(promotion.startsAt)}` : "ساري";
  const charged =
    effect.charged === null
      ? `المحرك يرفض الطلب (${effect.reason ?? ""})`
      : `يُحصَّل ${sar(effect.charged.amountMinor)}${effect.applied ? "" : `، ولا ينطبق (${effect.reason ?? ""})`}`;
  return `    عرض قائم: ${kind}، على ${where}، ${when}: ${charged}`;
}

function planText(plan: PriceImportPlan): string[] {
  const promotions = new Map(plan.promotions.map((line) => [line.lineId, line.promotions]));
  const lines = plan.lines.flatMap((planned) => {
    const [first = "", ...rest] = describe(planned);
    return [
      `${planned.id} — ${first}`,
      ...rest,
      ...(promotions.get(planned.id) ?? []).map(promotionText),
    ];
  });
  return [...lines, ...plan.notes.map((note) => `ملاحظة: ${note}`)];
}

export async function runPriceImport(
  db: Db,
  run: PriceImportRun,
): Promise<Result<PriceImportReport, DomainError>> {
  const club = await resolveImportClub(db, run.clubSlug);
  if (!club.ok) {
    return club;
  }
  const context = { clubId: club.value.id, data: run.data, now: run.now };
  if (!run.apply) {
    const plan = await planPriceImport({ ...context, db });
    return ok({ applied: false, clubSlug: club.value.slug, plan, text: planText(plan) });
  }
  const staff = await resolveImportStaff(db, club.value.id, run.staffEmail);
  if (!staff.ok) {
    return staff;
  }
  const applied = await applyPriceImport(db, {
    ...context,
    staffId: staff.value,
    acknowledgePromotions: run.acknowledgePromotions ?? false,
  });
  return applied.ok
    ? ok({
        applied: true,
        clubSlug: club.value.slug,
        plan: applied.value,
        text: planText(applied.value),
      })
    : applied;
}
