"use client";

import { useState } from "react";
import { cx } from "@/lib/cx";
import type { SupportCaseItem } from "@/server/online/engagement";
import { submitCoachQuestionAction } from "@/server/online/engagement-actions";
import styles from "./shopping-and-coach.module.css";

interface ShoppingItem {
  readonly item: string;
  readonly count: number;
}

function ShoppingChecklist({ items }: { readonly items: readonly ShoppingItem[] }) {
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set());

  function toggle(item: string) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(item)) next.delete(item);
      else next.add(item);
      return next;
    });
  }

  return (
    <section className={styles.card} aria-label="قائمة التسوق الأسبوعية">
      <h2 className={styles.title}>قائمة التسوق الذكية من وجباتك</h2>
      {items.length === 0 ? (
        <p className="mo-meta">أكمل الاستبيان لتتولّد قائمة التسوق تلقائيًا من وجباتك المعتمدة.</p>
      ) : (
        <ul className={styles.list}>
          {items.map((entry) => {
            const done = checked.has(entry.item);
            return (
              <li key={entry.item}>
                <button
                  type="button"
                  aria-pressed={done}
                  className={cx(styles.itemBtn, done && styles.itemDone)}
                  onClick={() => {
                    toggle(entry.item);
                  }}
                >
                  <span>{entry.item}</span>
                  <span>×{entry.count}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * قائمة التسوق الذكية + مكتب طرح الأسئلة خارج المكتبة (AZM-09) مع عزل الحالات الخاصة.
 */
export function ShoppingAndCoachPanel({
  shoppingItems,
  cases,
}: {
  readonly shoppingItems: readonly ShoppingItem[];
  readonly cases: readonly SupportCaseItem[];
}) {
  return (
    <div className={styles.grid}>
      <ShoppingChecklist items={shoppingItems} />
      <section className={styles.card} aria-label="اسأل المدرب المختص">
        <h2 className={styles.title}>سؤال خارج المكتبة للمدرب المختص</h2>
        <p className="mo-meta">
          يُفتح لسؤالك ملف خاص معزول داخل حسابك حتى يعتمده المدرب أو المختص (AZM-09).
        </p>
        <form action={submitCoachQuestionAction} className="mo-stack">
          <textarea
            name="question"
            required
            minLength={4}
            maxLength={500}
            placeholder="اكتب سؤالك حول التمرين أو بدائل الوجبات أو التوقيت..."
            className={styles.textarea}
          />
          <button type="submit" className="mo-primary">
            إرسال للمدرب للمراجعة
          </button>
        </form>
        {cases.length > 0 && (
          <ul className={styles.list}>
            {cases.map((item) => (
              <li key={item.id} className={styles.caseRow}>
                <strong>{item.question}</strong>
                <span className={styles.caseStatus}>
                  {item.status === "answered" ? item.answer : "قيد المراجعة الخاصة من المدرب"} ·{" "}
                  <span dir="ltr">{item.createdOn}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
