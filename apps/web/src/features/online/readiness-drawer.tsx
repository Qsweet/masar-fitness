import { Icon } from "@/components/ui/icon";
import { recordReadinessAction } from "@/server/online/twin-actions";
import styles from "./digital-twin-hud.module.css";

function ReadinessFields() {
  return (
    <div className={styles.checkinFields}>
      <label className={styles.field}>
        <span>ساعات النوم</span>
        <input
          name="sleepHours"
          type="number"
          step="0.5"
          min={3}
          max={12}
          defaultValue="7.5"
          className={styles.input}
          required
        />
      </label>
      <label className={styles.field}>
        <span>مستوى الطاقة (1–5)</span>
        <input
          name="energy"
          type="number"
          min={1}
          max={5}
          defaultValue="4"
          className={styles.input}
          required
        />
      </label>
      <label className={styles.field}>
        <span>الإجهاد العضلي (1–5)</span>
        <input
          name="soreness"
          type="number"
          min={1}
          max={5}
          defaultValue="2"
          className={styles.input}
          required
        />
      </label>
    </div>
  );
}

export function ReadinessDrawer({ hasToday }: { readonly hasToday: boolean }) {
  return (
    <details id="readiness-check" className={styles.checkinDetails}>
      <summary className={styles.checkinSummary}>
        <span>
          {hasToday
            ? "✓ تم تحديث جاهزية اليوم — اضغط لتعديل القراءات"
            : "+ سجّل جاهزيتك الصباحية في 10 ثوانٍ لتحديث التوأم الرقمي"}
        </span>
        <Icon name="spark" />
      </summary>
      <form action={recordReadinessAction} className={styles.checkinForm}>
        <ReadinessFields />
        <div className={styles.consentRow}>
          <label className={styles.checkboxLabel}>
            <input type="checkbox" name="consent" value="yes" required />
            <span>أوافق على حفظ تقييم الجاهزية مشفرًا داخل حسابي.</span>
          </label>
          <button type="submit" className="mo-primary">
            تحديث التوأم الرقمي
          </button>
        </div>
      </form>
    </details>
  );
}
