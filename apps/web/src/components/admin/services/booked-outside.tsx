import type { BookedOutside as OutsideSlot } from "@masar/db";
import Link from "next/link";
import { serviceSlotPath } from "@/config/admin-services";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { slotTime } from "@/server/admin/services/schedule-view";
import { Alert, Card } from "../ui/kit";
import styles from "./services.module.css";

/** يكفي ليبدأ بها؛ وما بعدها يظهر حين يُحسم الأقرب. */
const SHOWN = 10;

/** مواعيد محجوزة لم تعد داخل ساعات المدرب (القرار 189): تبقى كما هي حتى يحسمها المالك واحدًا واحدًا. */
export function BookedOutside({
  slots,
  text,
}: {
  readonly slots: readonly OutsideSlot[];
  readonly text: AdminDictionary["services"]["coaches"]["outside"];
}) {
  if (slots.length === 0) {
    return null;
  }
  return (
    <Card title={text.title}>
      <Alert tone="warning">{fill(text.count, { count: formatNumber(slots.length) })}</Alert>
      <ul className={styles.list} data-testid="booked-outside">
        {slots.slice(0, SHOWN).map((slot) => (
          <li key={slot.id} className={styles.row}>
            <Link href={serviceSlotPath(slot.id)} prefetch={false} className={styles.name}>
              {slotTime(slot)}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
