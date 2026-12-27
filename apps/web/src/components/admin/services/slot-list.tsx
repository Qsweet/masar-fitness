import type { AdminSlot } from "@masar/db";
import Link from "next/link";
import { serviceSlotPath } from "@/config/admin-services";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { clockText, isFull, seatsText } from "@/server/admin/services/schedule-view";
import { Badge } from "../ui/kit";
import { Disclosure } from "../ui/section";
import styles from "./services.module.css";

interface RowProps {
  readonly slot: AdminSlot;
  readonly dictionary: AdminDictionary;
}

function SlotBadge({ slot, dictionary }: RowProps) {
  const text = dictionary.serviceDesk.schedule;
  if (!slot.open) {
    return <Badge tone="danger">{text.cancelled}</Badge>;
  }
  return isFull(slot) ? <Badge tone="warning">{text.full}</Badge> : null;
}

function SlotRow({ slot, dictionary }: RowProps) {
  const text = dictionary.serviceDesk.schedule;
  const time = clockText(slot.startsAt);
  return (
    <li className={styles.row}>
      <span className={styles.main}>
        <Link
          href={serviceSlotPath(slot.id)}
          prefetch={false}
          className={styles.name}
          aria-label={fill(text.openLabel, { time, coach: slot.coach.name.ar })}
        >
          {time}، {dictionary.services.categories[slot.category]}
        </Link>
        <span className={styles.note}>
          {slot.coach.name.ar}، {seatsText(slot, text)}
        </span>
      </span>
      <SlotBadge slot={slot} dictionary={dictionary} />
    </li>
  );
}

interface ListProps {
  readonly slots: readonly AdminSlot[];
  readonly dictionary: AdminDictionary;
}

/** مواعيد بترتيب وقتها، والصف كله يفتح الموعد. */
export function SlotList({ slots, dictionary }: ListProps) {
  return slots.length === 0 ? null : (
    <ul className={styles.list}>
      {slots.map((slot) => (
        <SlotRow key={slot.id} slot={slot} dictionary={dictionary} />
      ))}
    </ul>
  );
}

/** خالي اليوم الطويل تحت سطر واحد بعدده (القرار 189): المحجوز يبقى أول ما يُرى. */
export function FreeSlots({ slots, dictionary }: ListProps) {
  const { free } = dictionary.serviceDesk.schedule;
  return slots.length === 0 ? null : (
    <Disclosure summary={fill(free, { count: formatNumber(slots.length) })} testId="free-slots">
      <SlotList slots={slots} dictionary={dictionary} />
    </Disclosure>
  );
}
