import type { DeskInstallment, DeskPlan } from "@masar/db";
import { comparePlainDates } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { formatAmount, formatPlainDay } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { Badge, type Tone } from "../ui/kit";
import styles from "./plan-desk.module.css";

export type DeskText = AdminDictionary["sales"]["installmentDesk"];
type Stage = NonNullable<DeskPlan["outlook"]>["stage"];

const STAGE_TONES: Readonly<Record<Stage, Tone>> = {
  upcoming: "success",
  unsent: "warning",
  grace: "warning",
  late: "danger",
  suspended: "danger",
};

const STATUS_TONES: Readonly<Record<DeskPlan["status"], Tone>> = {
  pending: "neutral",
  active: "success",
  suspended: "danger",
  completed: "success",
  defaulted: "danger",
  cancelled: "neutral",
};

/** حال الخطة في كلمة: القائمة بما وصلت إليه اليوم، والمنتهية بنهايتها. */
export function PlanBadge({ plan, text }: { readonly plan: DeskPlan; readonly text: DeskText }) {
  const { outlook, status } = plan;
  return outlook === null ? (
    <Badge tone={STATUS_TONES[status]}>{text.statuses[status]}</Badge>
  ) : (
    <Badge tone={STAGE_TONES[outlook.stage]}>{text.stages[outlook.stage]}</Badge>
  );
}

/** حان ولم يُدفع، والخطة قائمة. */
export function isOverdue(plan: DeskPlan, part: DeskInstallment): boolean {
  return (
    plan.outlook !== null && part.paidAt === null && comparePlainDates(part.dueOn, plan.today) <= 0
  );
}

/** خانة لكل دفعة، أولها الدفعة الأولى، وتحتها العدد: اللون وحده لا يحمل المعنى. */
export function PlanTrack({ plan, text }: { readonly plan: DeskPlan; readonly text: DeskText }) {
  const paid = plan.installments.filter(({ paidAt }) => paidAt !== null).length + 1;
  const total = plan.installments.length + 1;
  return (
    <>
      <span className={styles.track} aria-hidden="true">
        <span data-part="paid" />
        {plan.installments.map((part) => (
          <span
            key={part.sequence}
            data-part={part.paidAt !== null ? "paid" : isOverdue(plan, part) ? "late" : "waiting"}
          />
        ))}
      </span>
      <span className={styles.sub}>
        {fill(text.progress, { paid: formatNumber(paid), total: formatNumber(total) })}
      </span>
    </>
  );
}

/** ما يحدث الآن وما بعده في جملة. */
export function outlookText(plan: DeskPlan, text: DeskText["plan"]["outlook"]): string {
  const { status, outlook, next } = plan;
  if (outlook === null || next === null) {
    return status === "completed" || status === "defaulted" ? text[status] : text.cancelled;
  }
  const { stage, until } = outlook;
  const template = stage === "suspended" && until === null ? text.suspendedUnsent : text[stage];
  return fill(template, {
    n: formatNumber(next.sequence),
    amount: formatAmount(next.amount),
    due: formatPlainDay(next.dueOn),
    until: until === null ? "" : formatPlainDay(until),
  });
}

export { styles as deskStyles };
