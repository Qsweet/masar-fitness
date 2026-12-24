"use client";

import { useSyncExternalStore } from "react";
import { cx } from "@/lib/cx";
import { syncShoppingCheckedAction } from "@/server/online/after-sales-actions";
import { SaveFailure } from "./save-failure";
import { saveText } from "./save-text";
import styles from "./shopping-and-coach.module.css";
import { useLatestSave } from "./use-latest-save";

const SHOPPING_STORAGE_KEY = "yalla_shopping_checked_v1";

export interface ShoppingItem {
  readonly item: string;
  readonly count: number;
}

/** لا شيء على هذا الجهاز: تُعرض قائمة الحساب. أما `[]` فمشترك مسح المحدد. */
const NOTHING_LOCAL = "";
const listeners = new Set<() => void>();

function subscribeShopping(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getShoppingSnapshot(): string {
  try {
    return window.localStorage.getItem(SHOPPING_STORAGE_KEY) ?? NOTHING_LOCAL;
  } catch {
    return NOTHING_LOCAL;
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

/** قائمة التسوق: على هذا الجهاز فورًا، ثم في الحساب. إخفاق الثانية يُعلَن ومعه إعادة (EA-064). */
export function ShoppingChecklist({
  items,
  initialChecked = [],
}: {
  readonly items: readonly ShoppingItem[];
  readonly initialChecked?: readonly string[];
}) {
  const raw = useSyncExternalStore(subscribeShopping, getShoppingSnapshot, () => NOTHING_LOCAL);
  const checked = raw === NOTHING_LOCAL ? new Set(initialChecked) : parseShoppingRaw(raw);
  const { failed, retrying, send, retry } = useLatestSave(syncShoppingCheckedAction);
  const doneCount = items.filter((entry) => checked.has(entry.item)).length;

  function update(next: ReadonlySet<string>) {
    persistShopping(next);
    send([...next]);
  }

  function toggle(item: string) {
    const next = new Set(checked);
    if (next.has(item)) next.delete(item);
    else next.add(item);
    update(next);
  }

  function clearChecked() {
    update(new Set());
  }

  return (
    <section className={styles.card} aria-label="قائمة التسوق الأسبوعية">
      <ShoppingHead items={items} doneCount={doneCount} onClear={clearChecked} />
      {items.length === 0 ? (
        <p className="mo-meta">أكمل الاستبيان لتتولّد قائمة التسوق تلقائيًا من وجباتك المعتمدة.</p>
      ) : (
        <ShoppingItems items={items} checked={checked} onToggle={toggle} />
      )}
      <SaveFailure
        failed={failed}
        retrying={retrying}
        message={saveText.shoppingFailed}
        onRetry={retry}
      />
    </section>
  );
}
