"use client";

import { useState } from "react";
import { cx } from "@/lib/cx";
import type { SupportCaseItem } from "@/server/online/engagement";
import { submitCoachQuestionAction } from "@/server/online/engagement-actions";
import styles from "./shopping-and-coach.module.css";

const SHOPPING_STORAGE_KEY = "yalla_shopping_checked_v1";

interface ShoppingItem {
  readonly item: string;
  readonly count: number;
}

function readStoredShopping(): ReadonlySet<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(SHOPPING_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === "string"))
      : new Set();
  } catch {
    return new Set();
  }
}

function persistShopping(next: ReadonlySet<string>) {
  try {
    window.localStorage.setItem(SHOPPING_STORAGE_KEY, JSON.stringify([...next]));
  } catch {
    // تجاهل أخطاء مساحة التخزين في وضع التصفح الخاص
  }
}

function ShoppingChecklist({ items }: { readonly items: readonly ShoppingItem[] }) {
  const [checked, setChecked] = useState<ReadonlySet<string>>(readStoredShopping);
  const doneCount = items.filter((entry) => checked.has(entry.item)).length;

  function toggle(item: string) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(item)) next.delete(item);
      else next.add(item);
      persistShopping(next);
      return next;
    });
  }

  function clearChecked() {
    const empty = new Set<string>();
    setChecked(empty);
    persistShopping(empty);
  }

  return (
    <section className={styles.card} aria-label="قائمة التسوق الأسبوعية">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem" }}>
        <h2 className={styles.title}>
          قائمة التسوق الذكية {items.length > 0 ? `(${String(doneCount)}/${String(items.length)})` : ""}
        </h2>
        {doneCount > 0 && (
          <button type="button" className="mo-link" onClick={clearChecked}>
            مسح المحدد
          </button>
        )}
      </div>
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

const QUICK_PROMPTS = [
  "أشعر بألم أثناء التمرين وأحتاج بديلاً آمناً: ",
  "أحتاج بديلاً لتمرين أو جهاز غير متوفر: ",
  "أحتاج بديلاً لوجبة في خطتي الغذائية: ",
] as const;

function CoachQuestionCard({ cases }: { readonly cases: readonly SupportCaseItem[] }) {
  const [question, setQuestion] = useState("");
  return (
    <section id="coach-desk" className={styles.card} aria-label="اسأل المدرب المختص">
      <h2 className={styles.title}>سؤال خاص للمدرب المختص</h2>
      <p className="mo-meta">
        يُحفظ سؤالك بملف خاص داخل حسابك ويصلك رد المدرب المختص مباشرة بعد المراجعة.
      </p>
      <div className={styles.list}>
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            className={styles.itemBtn}
            onClick={() => {
              setQuestion(prompt);
            }}
          >
            <span>+ {prompt.replace(": ", "")}</span>
          </button>
        ))}
      </div>
      <form action={submitCoachQuestionAction} className="mo-stack">
        <textarea
          name="question"
          required
          minLength={4}
          maxLength={500}
          value={question}
          onChange={(e) => {
            setQuestion(e.target.value);
          }}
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
  );
}

/**
 * قائمة التسوق الذكية (محفوظة محليًا في المتصفح) + مكتب طرح الأسئلة الخاصة للمدرب المختص.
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
      <CoachQuestionCard cases={cases} />
    </div>
  );
}
