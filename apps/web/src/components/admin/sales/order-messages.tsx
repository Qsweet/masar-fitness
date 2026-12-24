import type { OrderDetail, OrderMessageState } from "@masar/db";
import type { AdminDictionary } from "@/i18n/admin";
import { formatDateTime } from "@/i18n/admin/format";
import { Cell, DataTable } from "../ui/data-table";
import { Badge, Card, type Tone } from "../ui/kit";

const TONES = {
  pending: "neutral",
  sending: "info",
  sent: "success",
  failed: "danger",
  possibly_delivered: "warning",
  predates_queue: "warning",
  skipped: "neutral",
} as const satisfies Readonly<Record<OrderMessageState, Tone>>;

/** حالة إيصال الدفع ورابط دخول يلا ستارت: ما لم يصل، أو لا نعرف هل وصل، يراه الموظف هنا (ENG-040). */
export function OrderMessages({
  detail,
  text,
}: {
  readonly detail: OrderDetail;
  readonly text: AdminDictionary["sales"]["messages"];
}) {
  if (detail.messages.length === 0) {
    return null;
  }
  const { columns } = text;
  return (
    <Card title={text.title} flush>
      <DataTable caption={text.title} columns={Object.values(columns)} testId="order-messages">
        {detail.messages.map((message) => (
          <tr key={message.kind}>
            <Cell label={columns.kind} strong>
              {text.kinds[message.kind]}
            </Cell>
            <Cell label={columns.state}>
              <Badge tone={TONES[message.state]}>{text.states[message.state]}</Badge>
              {message.state === "predates_queue" ? <p>{text.predatesHint}</p> : null}
            </Cell>
            <Cell label={columns.attempts}>{String(message.attempts)}</Cell>
            <Cell label={columns.attemptedAt} muted nowrap>
              {message.attemptedAt === null
                ? text.never
                : formatDateTime(message.attemptedAt, detail.order.timeZone)}
            </Cell>
          </tr>
        ))}
      </DataTable>
    </Card>
  );
}
