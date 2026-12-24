"use client";

import { useRef } from "react";
import { SaveFailure } from "./save-failure";
import { saveText } from "./save-text";
import { useRestoreFocus } from "./use-restore-focus";
import type { LoggerRow, useSetSaver } from "./use-set-saver";
import { MAX_SETS } from "./workout-limits";
import styles from "./workout-player.module.css";

const TENTHS_PER_KG = 10;
const ROW_NOTES = { saved: undefined, saving: saveText.saving, failed: saveText.unsaved } as const;

function LoggedSetsList({
  sets,
  onRemove,
}: {
  readonly sets: readonly LoggerRow[];
  readonly onRemove: (row: LoggerRow) => void;
}) {
  if (sets.length === 0) return null;
  return (
    <ul className={styles.loggedList}>
      {sets.map((row) => {
        const note = ROW_NOTES[row.state];
        return (
          <li
            key={`${String(row.blockIndex)}-${String(row.setNumber)}`}
            className={styles.loggedRow}
          >
            <span>جولة {row.setNumber}</span>
            {note && <strong>{note}</strong>}
            <span dir="ltr">
              {row.reps} reps · {row.weightTenths / TENTHS_PER_KG} kg · RPE {row.rpe}
            </span>
            {row.state === "failed" && (
              <button
                type="button"
                className={styles.presetBtn}
                aria-label={saveText.removeSet(row.setNumber)}
                onClick={() => {
                  onRemove(row);
                }}
              >
                {saveText.remove}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function setPlace(row: LoggerRow, blockTitles: readonly string[]): string {
  const title = blockTitles[row.blockIndex];
  return title === undefined
    ? `الجولة ${String(row.setNumber)}`
    : `الجولة ${String(row.setNumber)} من «${title}»`;
}

/** زر الحفظ والجولات بحالاتها وتنبيه ما لم يُحفظ، باسم تمرينه: قد يكون المعروض تمرينًا آخر. */
export function SaveSetArea({
  saver,
  nextSet,
  blockSets,
  blockTitles,
  onSave,
}: {
  readonly saver: ReturnType<typeof useSetSaver>;
  readonly nextSet: number;
  readonly blockSets: readonly LoggerRow[];
  readonly blockTitles: readonly string[];
  readonly onSave: () => void;
}) {
  const { pending, retrying, failed, retry, remove } = saver;
  const saveRef = useRef<HTMLButtonElement>(null);
  const isFull = nextSet > MAX_SETS;
  const isBlocked = pending || isFull;
  useRestoreFocus(pending, saveRef);
  return (
    <>
      {/* لا `disabled`: يسقط التركيز، وإليه يعود بعد إعادة الحفظ أو حذف الجولة */}
      <button
        ref={saveRef}
        type="button"
        className="mo-primary"
        aria-disabled={isBlocked}
        onClick={() => {
          if (!isBlocked) onSave();
        }}
      >
        {pending
          ? saveText.saving
          : `حفظ الجولة ${String(Math.min(nextSet, MAX_SETS))} وبدء الراحة`}
      </button>
      {isFull && <p className="mo-meta">{saveText.setLimit(MAX_SETS)}</p>}
      <LoggedSetsList
        sets={blockSets}
        onRemove={(row) => {
          remove(row);
          saveRef.current?.focus({ preventScroll: true });
        }}
      />
      <SaveFailure
        failed={failed.length > 0}
        retrying={retrying}
        message={saveText.setFailed(failed.map((row) => setPlace(row, blockTitles)).join("، "))}
        onRetry={retry}
      />
    </>
  );
}
