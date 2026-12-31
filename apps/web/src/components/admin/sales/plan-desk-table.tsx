import type { DeskPlan } from "@masar/db";
import { installmentPlanPath } from "@/config/admin";
import { formatPlainDay } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { Cell, DataTable, RowLink } from "../ui/data-table";
import { Badge, Ltr } from "../ui/kit";
import { Amount } from "./order-parts";
import { deskStyles as styles, PlanBadge, PlanTrack, type DeskText } from "./plan-desk-parts";

function NextCell({ plan }: { readonly plan: DeskPlan }) {
  return plan.next === null ? (
    "—"
  ) : (
    <>
      <Amount value={plan.next.amount} />
      <span className={styles.sub}>{formatPlainDay(plan.next.dueOn)}</span>
    </>
  );
}

function StateCell({ plan, text }: { readonly plan: DeskPlan; readonly text: DeskText }) {
  const until = plan.outlook?.until ?? null;
  return (
    <>
      <PlanBadge plan={plan} text={text} />
      {until === null ? null : (
        <span className={styles.sub}>{fill(text.until, { date: formatPlainDay(until) })}</span>
      )}
      {plan.unconfirmedMessages === 0 ? null : <Badge tone="warning">{text.unconfirmed}</Badge>}
    </>
  );
}

/** خطط التقسيط: المشترك وما دفعه وقسطه التالي وحاله. الصف كله يفتح الخطة. */
export function PlanDeskTable({
  plans,
  text,
}: {
  readonly plans: readonly DeskPlan[];
  readonly text: DeskText;
}) {
  const { columns } = text;
  return (
    <DataTable
      caption={text.title}
      columns={Object.values(columns)}
      testId="installment-plans"
      compact
      wide
      sticky
    >
      {plans.map((plan) => (
        <tr key={plan.orderId}>
          <Cell label={columns.customer} slot="title">
            <RowLink
              href={installmentPlanPath(plan.orderId)}
              label={fill(text.openPlan, { name: plan.customerName })}
            >
              <bdi>{plan.customerName}</bdi>
            </RowLink>
            <span className={styles.sub}>
              <Ltr>{plan.maskedPhone}</Ltr>
            </span>
          </Cell>
          <Cell label={columns.plan}>
            {plan.planName}
            <span className={styles.sub}>{text.frequency[plan.frequency]}</span>
          </Cell>
          <Cell label={columns.progress} slot="value">
            <PlanTrack plan={plan} text={text} />
          </Cell>
          <Cell label={columns.next} slot="meta" nowrap>
            <NextCell plan={plan} />
          </Cell>
          <Cell label={columns.state} slot="badge">
            <StateCell plan={plan} text={text} />
          </Cell>
        </tr>
      ))}
    </DataTable>
  );
}
