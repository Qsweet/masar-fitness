import { listUndeliveredMessages } from "@masar/db";
import { hasPermission } from "@masar/domain";
import Link from "next/link";
import { orderPath } from "@/config/admin";
import { fill } from "@/i18n/fill";
import { getDb } from "@/server/db";
import { Alert, Ltr } from "../ui/kit";
import type { SectionProps } from "./sections";

const ALERT_DAYS = 7;
const ALERT_ORDERS = 5;
const MS_PER_DAY = 86_400_000;

/** إيصالات وروابط دخول انتهت إلى المراجعة، لمن يقرأ الطلبات. الحالة الدائمة في صفحة كل طلب. */
export async function MessagesAlertSection({ club, role, now, dictionary }: SectionProps) {
  if (!hasPermission(role, "orders.read")) {
    return null;
  }
  const since = new Date(now.getTime() - ALERT_DAYS * MS_PER_DAY);
  const { total, orders } = await listUndeliveredMessages(getDb(), club.id, since, ALERT_ORDERS);
  if (total === 0) {
    return null;
  }
  const text = dictionary.sales.messages;
  const body = fill(text.alertBody, { count: String(total), days: String(ALERT_DAYS) });
  return (
    <div data-testid="messages-alert">
      <Alert tone="warning">
        <span>
          <strong>{text.alertTitle}.</strong> {body}{" "}
          {orders.map((order) => (
            <span key={order.orderId}>
              <Link href={orderPath(order.orderId)} prefetch={false}>
                <Ltr>{order.reference}</Ltr>
              </Link>{" "}
            </span>
          ))}
        </span>
      </Alert>
    </div>
  );
}
