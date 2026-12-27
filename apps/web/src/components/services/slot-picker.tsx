import Link from "next/link";
import { buttonClass } from "@/components/ui/button-link";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { bookSlotAction } from "@/server/services/booking-actions";
import type { ConfirmView } from "./booking-view";
import { ConfirmButton } from "./confirm-button";
import { FocusOnMount } from "./focus-on-mount";
import type { ChoiceView, PickerView, SlotView } from "./picker-view";
import styles from "./booking.module.css";

type BookingText = Dictionary["serviceSales"]["booking"];

function Slot({ slot, text }: { readonly slot: SlotView; readonly text: BookingText }) {
  return (
    <li className={styles.slot} data-slot={slot.id} data-open={slot.href !== null}>
      <div className={styles.slotText}>
        <strong>{slot.time}</strong>
        <span>{slot.coach}</span>
        <small>{slot.note}</small>
      </div>
      {slot.href === null ? null : (
        <Link href={slot.href} prefetch={false} scroll={false} className={buttonClass("outline")}>
          {text.pick}
          <span className="sr-only">
            {" "}
            {slot.time} {slot.coach}
          </span>
        </Link>
      )}
    </li>
  );
}

/** أسبوع ظاهر، وبقية الشهر تحت سطر واحد: القائمة تبقى قريبة من المواعيد على الهاتف. */
const DAYS_SHOWN = 7;

function Choices({ items }: { readonly items: readonly ChoiceView[] }) {
  return (
    <ul className={styles.days}>
      {items.map((item) => (
        <li key={item.key}>
          <Link
            href={item.href}
            prefetch={false}
            scroll={false}
            className={cx(styles.day, item.current && styles.dayCurrent)}
            aria-current={item.current ? "true" : undefined}
          >
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Days({
  days,
  text,
}: {
  readonly days: readonly ChoiceView[];
  readonly text: BookingText;
}) {
  const later = days.slice(DAYS_SHOWN);
  return (
    <nav aria-label={text.days} className={styles.choices}>
      <Choices items={days.slice(0, DAYS_SHOWN)} />
      {later.length === 0 ? null : (
        <details className={styles.past} open={later.some((day) => day.current)}>
          <summary>{text.laterDays}</summary>
          <Choices items={later} />
        </details>
      )}
    </nav>
  );
}

/** المدرب حين يتعدد، ثم الأيام التي فيها مواعيد، ثم مواعيد اليوم المختار. روابط عادية، فتعمل بلا JavaScript. */
export function SlotPicker({
  picker,
  text,
}: {
  readonly picker: PickerView;
  readonly text: BookingText;
}) {
  return (
    <div className={styles.picker} data-testid="slot-picker">
      <h4>{text.choose}</h4>
      <p className={styles.muted}>{text.chooseLead}</p>
      {picker.coaches.length === 0 ? null : (
        <nav aria-label={text.coaches}>
          <Choices items={picker.coaches} />
        </nav>
      )}
      <Days days={picker.days} text={text} />
      <h5 aria-live="polite">{picker.dayLabel}</h5>
      <ul className={styles.slots}>
        {picker.slots.map((slot) => (
          <Slot key={slot.id} slot={slot} text={text} />
        ))}
      </ul>
    </div>
  );
}

interface ConfirmProps {
  readonly confirm: ConfirmView;
  readonly text: BookingText;
  readonly serviceId: string;
  /** رمز صفحة الطلب، أو null من «حسابي». */
  readonly token: string | null;
  readonly locale: Locale;
}

/** خطوة التأكيد الواحدة: الموعد ومدربه وقاعدة عدم الإلغاء، ثم الزر. */
export function ConfirmBooking({ confirm, text, serviceId, token, locale }: ConfirmProps) {
  return (
    <FocusOnMount key={confirm.slotId} className={styles.confirm} testId="confirm-booking">
      <h4>{text.confirm.title}</h4>
      <p>
        <strong>{confirm.line}</strong>
      </p>
      <p>{text.confirm.rule}</p>
      <form action={bookSlotAction} className={styles.actions}>
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="service" value={serviceId} />
        <input type="hidden" name="slot" value={confirm.slotId} />
        <input type="hidden" name="day" value={confirm.day} />
        {token === null ? null : <input type="hidden" name="token" value={token} />}
        <ConfirmButton label={text.confirm.submit} pendingLabel={text.confirm.pending} />
      </form>
      <Link
        href={confirm.backHref}
        prefetch={false}
        scroll={false}
        className={buttonClass("outline", true)}
      >
        {text.confirm.back}
      </Link>
    </FocusOnMount>
  );
}
