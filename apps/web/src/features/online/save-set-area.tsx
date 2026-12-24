"use client";

import { useRef } from "react";
import { SaveFailure } from "./save-failure";
import { saveText } from "./save-text";
import { useRestoreFocus } from "./use-restore-focus";
import type { LoggerRow, useSetSaver } from "./use-set-saver";
import styles from "./workout-player.module.css";

const TENTHS_PER_KG = 10;
const ROW_NOTES = { saved: undefined, saving: saveText.saving, failed: saveText.unsaved } as const;

function LoggedSetsList({ sets }: { readonly sets: readonly LoggerRow[] }) {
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
          </li>
        );
      })}
    </ul>
  );
}

/** زر الحفظ والجولات بحالاتها وتنبيه ما لم يُحفظ. */
export function SaveSetArea({
  saver,
  nextSet,
  blockSets,
  onSave,
}: {
  readonly saver: ReturnType<typeof useSetSaver>;
  readonly nextSet: number;
  readonly blockSets: readonly LoggerRow[];
  readonly onSave: () => void;
}) {
  const { pending, retrying, hasFailed, retry } = saver;
  const saveRef = useRef<HTMLButtonElement>(null);
  useRestoreFocus(pending, saveRef);
  return (
    <>
      <button
        ref={saveRef}
        type="button"
        className="mo-primary"
        disabled={pending}
        onClick={onSave}
      >
        {pending ? saveText.saving : `حفظ الجولة ${String(nextSet)} وبدء الراحة`}
      </button>
      <LoggedSetsList sets={blockSets} />
      <SaveFailure
        failed={hasFailed}
        retrying={retrying}
        message={saveText.setFailed}
        onRetry={retry}
      />
    </>
  );
}
