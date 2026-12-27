/**
 * تشغيل إطلاق الباقات من سطر الأوامر (القرار 186): النادي والموظف بلا تخمين كاستيراد الأسعار، والخطة سطورًا
 * عربية فيها كل نص يُكتب. بلا `apply` لا كتابة.
 */
import { ok, type DomainError, type Result } from "@masar/domain";
import type { Db } from "../client";
import { planPlansLaunch, type LaunchStep, type PlansLaunchPlan } from "./plans-launch";
import { applyPlansLaunch } from "./plans-launch-apply";
import type { PlansLaunchData } from "./plans-launch-data";
import { promotionText, resolveClub, resolveStaff, sar } from "./price-import-run";

export interface PlansLaunchRun {
  readonly apply: boolean;
  readonly acknowledgePromotions?: boolean;
  readonly clubSlug?: string | undefined;
  readonly staffEmail?: string | undefined;
  readonly data: PlansLaunchData;
  readonly now: Date;
}

export interface PlansLaunchReport {
  readonly applied: boolean;
  readonly clubSlug: string;
  readonly plan: PlansLaunchPlan;
  readonly text: readonly string[];
}

function publishText({
  product,
  line,
  summary,
  benefits,
}: Extract<LaunchStep, { action: "publish" }>): string[] {
  const written = (["ar", "en"] as const).filter((lang) => summary[lang] !== product.summary[lang]);
  return [
    `نشر ${product.slug} «${product.name.ar}» بسعر ${sar(line.priceMinor)}`,
    ...written.map((lang) => `    الملخص (${lang}): ${summary[lang]}`),
    ...(written.length === 0 ? ["    الملخص: كما كتبه المالك"] : []),
    ...(benefits === null
      ? []
      : [`    المزايا: ${benefits.map((benefit) => benefit.ar).join("، ")}`]),
  ];
}

function stepText(step: LaunchStep): string[] {
  switch (step.action) {
    case "done":
      return [`${step.id}: نُفّذ من قبل`];
    case "keep":
      return [`${step.id}: ${step.reason}`];
    case "publish":
      return publishText(step);
    case "hide":
      return [
        `إخفاء ${step.product.slug} «${step.product.name.ar}» من البيع، بلا أرشفة. طلبات معلّقة عليه: ${String(step.product.pendingOrders)}`,
      ];
    case "rename":
      return [
        `اسم ${step.product.slug}: «${step.product.name.ar}» ← «${step.nameAr}» (الإنجليزي «${step.product.name.en}» والرابط كما هما)`,
      ];
    case "order":
      return [
        `ترتيب العضويات من الأقصر: ${step.moves.map(({ product, sortOrder }) => `${product.slug} ${String(product.sortOrder)} ← ${String(sortOrder)}`).join("، ")}`,
      ];
  }
}

function planText(plan: PlansLaunchPlan): string[] {
  const promotions = new Map(plan.promotions.map((line) => [line.lineId, line.promotions]));
  return [
    ...plan.steps.flatMap((step) => [
      ...stepText(step),
      ...(promotions.get(step.id) ?? []).map(promotionText),
    ]),
    ...plan.otherPromotions.flatMap((line) => [
      `عروض المالك على ${line.lineId}، للعلم وتبقى كما هي:`,
      ...line.promotions.map(promotionText),
    ]),
    ...plan.refusals.map((reason) => `مانع: ${reason}`),
  ];
}

export async function runPlansLaunch(
  db: Db,
  run: PlansLaunchRun,
): Promise<Result<PlansLaunchReport, DomainError>> {
  const club = await resolveClub(db, run.clubSlug);
  if (!club.ok) {
    return club;
  }
  const context = { clubId: club.value.id, data: run.data, now: run.now };
  const report = (applied: boolean, plan: PlansLaunchPlan): PlansLaunchReport => ({
    applied,
    clubSlug: club.value.slug,
    plan,
    text: planText(plan),
  });
  if (!run.apply) {
    return ok(report(false, await planPlansLaunch({ ...context, db })));
  }
  const staff = await resolveStaff(db, club.value.id, run.staffEmail);
  if (!staff.ok) {
    return staff;
  }
  const applied = await applyPlansLaunch(db, {
    ...context,
    staffId: staff.value,
    acknowledgePromotions: run.acknowledgePromotions ?? false,
  });
  return applied.ok ? ok(report(true, applied.value)) : applied;
}
