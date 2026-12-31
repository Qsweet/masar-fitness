import "server-only";
import {
  getInstallmentSettings,
  listClubMembershipPlans,
  setInstallmentsOpen,
  staffActor,
  updateInstallmentSettings,
} from "@masar/db";
import {
  buildInstallmentSchedule,
  countField,
  DomainError,
  err,
  INSTALLMENT_FREQUENCIES,
  installmentTerm,
  INSTALLMENT_TERMS,
  ok,
  sameInstallmentSettings,
  validateInstallmentSettings,
  type InstallmentField,
  type InstallmentFrequency,
  type InstallmentSettings,
  type InstallmentSettingsInput,
  type MembershipPlan,
  type Result,
  type ScheduledPayment,
} from "@masar/domain";
import { getDb } from "../../db";
import { currentInstallmentTerms } from "../../contract/current";
import { installmentChannel } from "../../messaging/transport";
import {
  failureOf,
  formFailure,
  type FormFailure,
  type FormIntent,
  type FormValues,
} from "../field-form";
import type { StaffContext } from "../session";

const FIELD_LENGTH = 16;
const MINOR_PER_MAJOR = 100;

export const INSTALLMENT_LIMITS = {
  firstPayment: FIELD_LENGTH,
  weeklyHalfYear: FIELD_LENGTH,
  monthlyHalfYear: FIELD_LENGTH,
  weeklyYear: FIELD_LENGTH,
  monthlyYear: FIELD_LENGTH,
  graceDays: FIELD_LENGTH,
  freezeDays: FIELD_LENGTH,
} as const satisfies Record<InstallmentField, number>;

/** القيم المحفوظة كما تظهر في الحقول. */
export function installmentValues(settings: InstallmentSettings): InstallmentSettingsInput {
  const counts = Object.fromEntries(
    INSTALLMENT_TERMS.flatMap((term) =>
      INSTALLMENT_FREQUENCIES.map((frequency) => [
        countField(term, frequency),
        String(settings.counts[term][frequency]),
      ]),
    ),
  ) as Pick<
    InstallmentSettingsInput,
    "weeklyHalfYear" | "monthlyHalfYear" | "weeklyYear" | "monthlyYear"
  >;
  return {
    ...counts,
    firstPayment: String(settings.firstPaymentMinor / MINOR_PER_MAJOR),
    graceDays: String(settings.graceDays),
    freezeDays: String(settings.freezeDays),
  };
}

export type InstallmentsOutcome =
  | {
      readonly kind: "review";
      readonly current: InstallmentSettings;
      readonly next: InstallmentSettings;
    }
  | { readonly kind: "saved" };

export async function saveInstallmentSettings(
  context: StaffContext,
  input: { lockToken: string; values: FormValues; intent: FormIntent },
  now: Date,
): Promise<Result<InstallmentsOutcome, FormFailure>> {
  const text = (field: InstallmentField): string => input.values[field] ?? "";
  const next = validateInstallmentSettings({
    firstPayment: text("firstPayment"),
    weeklyHalfYear: text("weeklyHalfYear"),
    monthlyHalfYear: text("monthlyHalfYear"),
    weeklyYear: text("weeklyYear"),
    monthlyYear: text("monthlyYear"),
    graceDays: text("graceDays"),
    freezeDays: text("freezeDays"),
  });
  if (!next.ok) {
    return err(failureOf(next.error));
  }
  const clubId = context.staff.clubId;
  if (input.intent !== "confirm") {
    const { settings: current } = await getInstallmentSettings(getDb(), clubId);
    return sameInstallmentSettings(current, next.value)
      ? err(formFailure("installments.no_changes"))
      : ok({ kind: "review", current, next: next.value });
  }
  const saved = await updateInstallmentSettings(getDb(), {
    clubId,
    lockToken: input.lockToken,
    settings: next.value,
    actor: staffActor(context.staff.id),
    now,
  });
  return saved.ok ? ok({ kind: "saved" }) : err(failureOf(saved.error));
}

export interface InstallmentPreview {
  readonly plan: MembershipPlan;
  readonly frequency: InstallmentFrequency;
  readonly schedule: readonly ScheduledPayment[];
}

/** ما سيدفعه العميل بالأسعار المعروضة الآن: صف لكل باقة وتكرار متاحين. */
export async function installmentPreviews(
  clubId: string,
  settings: InstallmentSettings,
  now: Date,
): Promise<readonly InstallmentPreview[]> {
  const plans = await listClubMembershipPlans(getDb(), clubId, now);
  return plans.flatMap((plan) => {
    const term = installmentTerm(plan.paidMonths);
    return term === null
      ? []
      : INSTALLMENT_FREQUENCIES.flatMap((frequency) => {
          const totalMinor = plan.price.amountMinor;
          const schedule = buildInstallmentSchedule(settings, { totalMinor, term, frequency });
          return schedule === null ? [] : [{ plan, frequency, schedule }];
        });
  });
}

/** ما يلزم قبل أن يرى العميل التقسيط: شروط يوقّعها، وقناة ترسل روابطه (البوابة أو واتساب النادي). */
export async function installmentReadiness() {
  return {
    terms: (await currentInstallmentTerms()) !== null,
    messages: ["webhook", "club"].includes(installmentChannel()),
  };
}
export type InstallmentReadiness = Awaited<ReturnType<typeof installmentReadiness>>;

/** الإغلاق متاح دائمًا، والفتح بعد اكتمال ما يلزمه. */
export async function switchInstallments(
  context: StaffContext,
  open: boolean,
  now: Date,
): Promise<Result<unknown, DomainError>> {
  if (open && !Object.values(await installmentReadiness()).every(Boolean)) {
    return err(new DomainError("conflict", "installments.not_ready"));
  }
  const { clubId, id } = context.staff;
  return setInstallmentsOpen(getDb(), { clubId, open, actor: staffActor(id), now });
}
