import type { DeskInstallment, DeskPlan } from "@masar/db";
import type { ReactNode } from "react";
import { customerPath, orderPath } from "@/config/admin";
import { formatDateTime, formatDay, formatPlainDay } from "@/i18n/admin/format";
import { lookup } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import {
  confirmInstallmentMessageAction,
  resendInstallmentMessageAction,
} from "@/server/admin/actions/installment-desk";
import { AdminForm } from "../admin-form";
import { Cell, DataTable } from "../ui/data-table";
import { Badge, Card, CardLink, Facts, Ltr, type Tone } from "../ui/kit";
import { Amount } from "./order-parts";
import { deskStyles as styles, isOverdue, PlanTrack, type DeskText } from "./plan-desk-parts";

interface Props {
  readonly plan: DeskPlan;
  readonly text: DeskText;
}

function PartState({ plan, part, text }: Props & { readonly part: DeskInstallment }) {
  const labels = text.plan;
  if (part.paidAt !== null) {
    const how =
      part.manual === null
        ? labels.paidOnline
        : lookup(labels.paidManual, part.manual.method, labels.paidOnline);
    const date = formatDay(part.paidAt, plan.timeZone);
    return (
      <>
        {fill(labels.paid, { how, date })}
        {part.manual === null ? null : (
          <span className={styles.sub}>
            <Ltr>{part.manual.externalReference}</Ltr>
          </span>
        )}
      </>
    );
  }
  if (plan.outlook === null) {
    return <Badge>{labels.lost}</Badge>;
  }
  return isOverdue(plan, part) ? (
    <Badge tone="danger">{labels.due}</Badge>
  ) : (
    <Badge>{labels.waiting}</Badge>
  );
}

/** كل الدفعات بترتيبها، أولها ما دُفع عند الشراء. */
export function PlanSchedule({ plan, text }: Props) {
  const labels = text.plan;
  const { columns } = labels;
  const row = (key: number, name: string, due: string, amount: ReactNode, state: ReactNode) => (
    <tr key={key}>
      <Cell label={columns.payment} slot="title" strong>
        {name}
      </Cell>
      <Cell label={columns.due} slot="aside" nowrap>
        {due}
      </Cell>
      <Cell label={columns.amount} slot="value" nowrap>
        {amount}
      </Cell>
      <Cell label={columns.state} slot="badge">
        {state}
      </Cell>
    </tr>
  );
  const started = formatDay(plan.activatedAt, plan.timeZone);
  return (
    <Card title={labels.scheduleTitle} flush>
      <DataTable
        caption={labels.scheduleTitle}
        columns={Object.values(columns)}
        testId="plan-schedule"
        compact
      >
        {row(0, labels.first, started, <Amount value={plan.firstPayment} />, labels.paidOnline)}
        {plan.installments.map((part) =>
          row(
            part.sequence,
            fill(labels.part, { n: formatNumber(part.sequence) }),
            formatPlainDay(part.dueOn),
            <Amount value={part.amount} />,
            <PartState plan={plan} part={part} text={text} />,
          ),
        )}
      </DataTable>
    </Card>
  );
}

/** اسم المشترك، وبرابط صفحته لمن يقرأ العملاء. */
function CustomerName({ plan, linked }: { readonly plan: DeskPlan; readonly linked: boolean }) {
  const name = <bdi>{plan.customerName}</bdi>;
  return linked ? <CardLink href={customerPath(plan.customerId)}>{name}</CardLink> : name;
}

export function PlanFacts({
  plan,
  text,
  reveal,
  showCustomer,
}: Props & { readonly reveal: ReactNode; readonly showCustomer: boolean }) {
  const { facts, factsTitle, graceValue, signedValue } = text.plan;
  return (
    <Card title={factsTitle}>
      <div className={styles.stack}>
        <div>
          <PlanTrack plan={plan} text={text} />
        </div>
        <Facts
          items={[
            [facts.collected, <Amount key="collected" value={plan.collected} />],
            [facts.remaining, <Amount key="remaining" value={plan.remaining} />],
            [facts.customer, <CustomerName key="customer" plan={plan} linked={showCustomer} />],
            [
              facts.phone,
              <div key="phone">
                <Ltr>{plan.maskedPhone}</Ltr>
                {reveal}
              </div>,
            ],
            [
              facts.order,
              <CardLink key="order" href={orderPath(plan.orderId)}>
                <Ltr>{plan.reference}</Ltr>
              </CardLink>,
            ],
            [facts.plan, `${plan.planName}، ${text.frequency[plan.frequency]}`],
            [
              facts.grace,
              fill(graceValue, {
                grace: formatNumber(plan.graceDays),
                freeze: formatNumber(plan.freezeDays),
              }),
            ],
            [
              facts.signed,
              fill(signedValue, {
                name: plan.signerName,
                at: formatDateTime(plan.agreedAt, plan.timeZone),
              }),
            ],
          ]}
        />
      </div>
    </Card>
  );
}

const REVIEW_ACTIONS = [
  { label: "resend", action: resendInstallmentMessageAction },
  { label: "told", action: confirmInstallmentMessageAction },
] as const;

const MESSAGE_TONES: Readonly<Record<string, Tone>> = { sent: "success", review: "warning" };

/** ما أُرسل للعميل لكل قسط، وزر إعادة ما لم يتأكد وصوله. */
export function PlanMessages({
  plan,
  text,
  errors,
  canAct,
}: Props & { readonly errors: Readonly<Record<string, string>>; readonly canAct: boolean }) {
  const labels = text.plan;
  const messages = plan.installments
    .flatMap(({ sequence, messages: own }) => own.map((message) => ({ ...message, sequence })))
    .sort((a, b) => b.at.getTime() - a.at.getTime());
  return (
    <Card title={labels.messagesTitle}>
      {messages.length === 0 ? (
        <p className={styles.sub}>{labels.messagesEmpty}</p>
      ) : (
        <ul className={styles.messages} data-testid="plan-messages">
          {messages.map(({ kind, state, sequence, at }) => (
            <li key={`${kind}-${String(sequence)}`} className={styles.message}>
              <div>
                {fill(labels.message, { kind: labels.kinds[kind], n: formatNumber(sequence) })}
                <span className={styles.sub}>{formatDateTime(at, plan.timeZone)}</span>
              </div>
              <Badge tone={MESSAGE_TONES[state] ?? "neutral"}>
                {lookup(labels.messageStates, state, state)}
              </Badge>
              {state === "review" && canAct ? (
                <>
                  {REVIEW_ACTIONS.map(({ label, action }) => (
                    <AdminForm
                      key={label}
                      action={action}
                      labels={{ submit: labels[label], errors }}
                      variant="secondary"
                      inline
                    >
                      <input type="hidden" name="orderId" value={plan.orderId} />
                      <input type="hidden" name="sequence" value={sequence} />
                      <input type="hidden" name="kind" value={kind} />
                    </AdminForm>
                  ))}
                </>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
