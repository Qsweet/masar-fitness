"use client";

import { resolveConciergeAnswer, type ConciergeRequest, type ConciergeScope } from "@masar/domain";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { cx } from "@/lib/cx";
import type { SupportCaseItem } from "@/server/online/engagement";
import { syncShoppingCheckedAction } from "@/server/online/after-sales-actions";
import { submitCoachQuestionAction } from "@/server/online/engagement-actions";
import styles from "./shopping-and-coach.module.css";

const SHOPPING_STORAGE_KEY = "yalla_shopping_checked_v1";

interface ShoppingItem {
  readonly item: string;
  readonly count: number;
}

const EMPTY_RAW = "[]";
const listeners = new Set<() => void>();

function subscribeShopping(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getShoppingSnapshot(): string {
  try {
    return window.localStorage.getItem(SHOPPING_STORAGE_KEY) ?? EMPTY_RAW;
  } catch {
    return EMPTY_RAW;
  }
}

function parseShoppingRaw(raw: string): ReadonlySet<string> {
  try {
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
  for (const cb of listeners) cb();
}

function ShoppingHead({
  items,
  doneCount,
  onClear,
}: {
  readonly items: readonly ShoppingItem[];
  readonly doneCount: number;
  readonly onClear: () => void;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "0.75rem",
      }}
    >
      <h2 className={styles.title}>
        قائمة التسوق الذكية{" "}
        {items.length > 0 ? `(${String(doneCount)}/${String(items.length)})` : ""}
      </h2>
      {doneCount > 0 && (
        <button type="button" className="mo-link" onClick={onClear}>
          مسح المحدد
        </button>
      )}
    </div>
  );
}

function ShoppingItems({
  items,
  checked,
  onToggle,
}: {
  readonly items: readonly ShoppingItem[];
  readonly checked: ReadonlySet<string>;
  readonly onToggle: (item: string) => void;
}) {
  return (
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
                onToggle(entry.item);
              }}
            >
              <span>{entry.item}</span>
              <span>×{entry.count}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ShoppingChecklist({
  items,
  initialChecked = [],
}: {
  readonly items: readonly ShoppingItem[];
  readonly initialChecked?: readonly string[];
}) {
  const raw = useSyncExternalStore(subscribeShopping, getShoppingSnapshot, () => EMPTY_RAW);
  const localChecked = parseShoppingRaw(raw);
  const checked = localChecked.size > 0 ? localChecked : new Set(initialChecked);
  const doneCount = items.filter((entry) => checked.has(entry.item)).length;

  function toggle(item: string) {
    const next = new Set(checked);
    if (next.has(item)) next.delete(item);
    else next.add(item);
    persistShopping(next);
    void syncShoppingCheckedAction([...next]);
  }

  function clearChecked() {
    persistShopping(new Set());
  }

  return (
    <section className={styles.card} aria-label="قائمة التسوق الأسبوعية">
      <ShoppingHead items={items} doneCount={doneCount} onClear={clearChecked} />
      {items.length === 0 ? (
        <p className="mo-meta">أكمل الاستبيان لتتولّد قائمة التسوق تلقائيًا من وجباتك المعتمدة.</p>
      ) : (
        <ShoppingItems items={items} checked={checked} onToggle={toggle} />
      )}
    </section>
  );
}

const QUICK_PROMPTS = [
  "أشعر بألم أثناء التمرين وأحتاج بديلاً آمناً: ",
  "أحتاج بديلاً لتمرين أو جهاز غير متوفر: ",
  "أحتاج بديلاً لوجبة في خطتي الغذائية: ",
  "وزني ثابت هذا الأسبوع ما السبب؟ ",
] as const;

/** ما يعرفه الرد الفوري عن المشترك: إجابات السلامة تحكم ما يجوز له أن يقترحه (EA-024). */
type ConciergeProfile = Omit<ConciergeRequest, "question">;
/** نصوص الحجب من القاموس، يمررها الخادم. */
type WithheldText = Readonly<Record<ConciergeScope, string>>;

function WithheldReply({ text }: { readonly text: string }) {
  return (
    <div className={styles.conciergeBox} role="status" aria-live="polite">
      <p className={styles.conciergeText}>{text}</p>
    </div>
  );
}

function InstantConciergeReply({
  question,
  profile,
  withheldText,
}: {
  readonly question: string;
  readonly profile: ConciergeProfile;
  readonly withheldText: WithheldText;
}) {
  const result = resolveConciergeAnswer({ ...profile, question });
  if (!result.matched) {
    if (result.withheld === undefined) return null;
    return <WithheldReply text={withheldText[result.withheld]} />;
  }
  return (
    <div className={styles.conciergeBox} role="status" aria-live="polite">
      <div className={styles.conciergeHead}>
        <span className={styles.conciergeBadge}>⚡ {result.specialistAr} · رد فوري</span>
      </div>
      <h3 className={styles.conciergeTitle}>{result.titleAr}</h3>
      <p className={styles.conciergeText}>{result.answerAr}</p>
      <ul className={styles.conciergeSteps}>
        {result.stepsAr.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ul>
      {result.actionHref && result.actionLabelAr && (
        <Link className="mo-link" href={result.actionHref}>
          {result.actionLabelAr} ←
        </Link>
      )}
    </div>
  );
}

function CoachCases({ cases }: { readonly cases: readonly SupportCaseItem[] }) {
  if (cases.length === 0) return null;
  return (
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
  );
}

function CoachQuestionCard({
  cases,
  concierge,
  withheldText,
}: {
  readonly cases: readonly SupportCaseItem[];
  readonly concierge: ConciergeProfile;
  readonly withheldText: WithheldText;
}) {
  const [question, setQuestion] = useState("");
  return (
    <section id="coach-desk" className={styles.card} aria-label="الوكيل الفوري والمدرب المختص">
      <h2 className={styles.title}>الوكيل الذكي الفوري والمدرب المختص</h2>
      <p className="mo-meta">
        اكتب سؤالك لتحصل على توجيه فوري من الوكيل المتخصص خلال ثانية، أو أرسله مباشرة لملف المدرب
        المختص للمراجعة الخاصة.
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
      <InstantConciergeReply question={question} profile={concierge} withheldText={withheldText} />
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
      <CoachCases cases={cases} />
    </section>
  );
}

/**
 * قائمة التسوق الذكية (محفوظة محليًا في المتصفح) + مكتب طرح الأسئلة الخاصة للمدرب المختص.
 */
export function ShoppingAndCoachPanel({
  shoppingItems,
  cases,
  initialChecked,
  concierge,
  withheldText,
  showShopping,
}: {
  readonly shoppingItems: readonly ShoppingItem[];
  readonly cases: readonly SupportCaseItem[];
  readonly initialChecked?: readonly string[] | undefined;
  readonly concierge: ConciergeProfile;
  readonly withheldText: WithheldText;
  readonly showShopping: boolean;
}) {
  return (
    <div className={styles.grid}>
      {showShopping && (
        <ShoppingChecklist items={shoppingItems} initialChecked={initialChecked ?? []} />
      )}
      <CoachQuestionCard cases={cases} concierge={concierge} withheldText={withheldText} />
    </div>
  );
}
