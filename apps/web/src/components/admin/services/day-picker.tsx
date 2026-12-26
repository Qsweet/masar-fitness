import { cx } from "@/lib/cx";
import { DateField } from "../ui/fields";
import { ButtonLink, buttonClass } from "../ui/kit";
import styles from "./services.module.css";

interface DayPickerProps {
  /** اسم شريط التنقل لقارئ الشاشة. */
  readonly label: string;
  readonly path: string;
  readonly day: string;
  readonly fieldLabel: string;
  readonly submit: string;
  readonly links: readonly { readonly label: string; readonly href: string }[];
}

/** التنقل بين الأيام والأسابيع: روابط ونموذج GET، بلا JavaScript. */
export function DayPicker({ label, path, day, fieldLabel, submit, links }: DayPickerProps) {
  return (
    <nav aria-label={label} className={styles.toolbar}>
      <div className={styles.controls}>
        {links.map((link) => (
          <ButtonLink key={link.label} href={link.href}>
            {link.label}
          </ButtonLink>
        ))}
      </div>
      <form action={path} className={cx(styles.controls)}>
        <DateField id="pick-day" name="day" label={fieldLabel} defaultValue={day} />
        <button type="submit" className={buttonClass()}>
          {submit}
        </button>
      </form>
    </nav>
  );
}
