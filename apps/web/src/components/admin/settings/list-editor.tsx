"use client";

import { fieldPath, LIST_COUNT_KEY, type ListSpec } from "@masar/domain";
import { useLayoutEffect, useRef, useState } from "react";
import { fill } from "@/i18n/fill";
import { AdminIcon } from "../admin-icon";
import { FieldGroup } from "../ui/fields";
import { buttonClass } from "../ui/kit";
import { fieldHint, fieldId, fieldLabel } from "./labels";
import { ShapeFields, type FieldContext } from "./setting-fields";
import styles from "./settings.module.css";

interface Row {
  readonly key: string;
  /** فهرس البند في القيم المرسومة، أو null لبند أضيف الآن. */
  readonly source: number | null;
}

interface ListEditorProps {
  readonly spec: ListSpec;
  readonly name: string;
  readonly context: FieldContext;
}

function initialRows(count: number): Row[] {
  return Array.from({ length: count }, (_, index) => ({ key: `r${String(index)}`, source: index }));
}

function moved(rows: readonly Row[], from: number, to: number): Row[] {
  const next = [...rows];
  const [row] = next.splice(from, 1);
  if (row !== undefined) {
    next.splice(to, 0, row);
  }
  return next;
}

/**
 * حقل نصي مخفي يحمل ترتيب البنود: قيمته تخالف قيمته الأولى بعد إضافة أو حذف أو ترتيب، فيعدّ شريط الحفظ
 * النموذج «غير محفوظ» (الحقول نفسها لم تتغير قيمها). لا يُقرأ في الخادم.
 */
function OrderMarker({ name, rows }: { readonly name: string; readonly rows: readonly Row[] }) {
  const input = useRef<HTMLInputElement>(null);
  const signature = rows.map((row) => row.key).join(",");
  const [first] = useState(signature);
  useLayoutEffect(() => {
    if (input.current !== null) {
      input.current.value = signature;
    }
  }, [signature]);
  return <input ref={input} type="text" hidden readOnly name={name} defaultValue={first} />;
}

interface RowActionsProps {
  readonly index: number;
  readonly last: number;
  readonly fixed: boolean;
  readonly ui: FieldContext["ui"];
  readonly onMove: (from: number, to: number) => void;
  readonly onRemove: (index: number) => void;
}

function RowActions({ index, last, fixed, ui, onMove, onRemove }: RowActionsProps) {
  const small = buttonClass({ variant: "ghost", size: "small" });
  const position = { n: String(index + 1) };
  return (
    <div className={styles.rowActions}>
      <button
        type="button"
        className={small}
        disabled={index === 0}
        aria-label={`${ui.up}: ${fill(ui.item, position)}`}
        onClick={() => {
          onMove(index, index - 1);
        }}
      >
        <AdminIcon name="chevron" className={styles.up} />
        {ui.up}
      </button>
      <button
        type="button"
        className={small}
        disabled={index === last}
        aria-label={`${ui.down}: ${fill(ui.item, position)}`}
        onClick={() => {
          onMove(index, index + 1);
        }}
      >
        <AdminIcon name="chevron" className={styles.down} />
        {ui.down}
      </button>
      {fixed ? null : (
        <button
          type="button"
          className={buttonClass({ variant: "danger", size: "small" })}
          aria-label={`${ui.remove}: ${fill(ui.item, position)}`}
          onClick={() => {
            onRemove(index);
          }}
        >
          {ui.remove}
        </button>
      )}
    </div>
  );
}

/**
 * قائمة بنود تُضاف وتُحذف وتُرتَّب (ADMIN_A3_CONTENT §9): كل بند مجموعة حقول باسم فهرسه الحالي، فالترتيب
 * المرسَل هو المعروض. الحقول غير محكومة ومفاتيح الصفوف ثابتة، فما كُتب يبقى مع بنده حين يتحرك.
 */
export function ListEditor({ spec, name, context }: ListEditorProps) {
  const count = Number(context.valueOf(fieldPath(name, LIST_COUNT_KEY)) || "0");
  const [rows, setRows] = useState(() => initialRows(count));
  const added = useRef(0);
  const { ui, text } = context;
  const add = () => {
    added.current += 1;
    setRows([...rows, { key: `n${String(added.current)}`, source: null }]);
  };
  return (
    <FieldGroup
      legend={fieldLabel(text, name)}
      hint={fieldHint(text, name)}
      error={context.form.errorOf(name)}
    >
      <input type="hidden" name={fieldPath(name, LIST_COUNT_KEY)} value={rows.length} />
      <OrderMarker name={fieldPath(name, "order")} rows={rows} />
      {rows.length === 0 ? <p className={styles.empty}>{ui.empty}</p> : null}
      <ol className={styles.rows} data-testid={`list-${fieldId(name)}`}>
        {rows.map((row, index) => (
          <li key={row.key} className={styles.row}>
            <div className={styles.rowHead}>
              <span className={styles.rowTitle}>{fill(ui.item, { n: String(index + 1) })}</span>
              <RowActions
                index={index}
                last={rows.length - 1}
                fixed={spec.fixed}
                ui={ui}
                onMove={(from, to) => {
                  setRows(moved(rows, from, to));
                }}
                onRemove={(at) => {
                  setRows(rows.filter((_, position) => position !== at));
                }}
              />
            </div>
            <div className={styles.rowFields}>
              <ShapeFields
                shape={spec.item}
                name={fieldPath(name, index)}
                source={row.source === null ? null : fieldPath(name, row.source)}
                context={context}
              />
            </div>
          </li>
        ))}
      </ol>
      {spec.fixed || rows.length >= spec.max ? null : (
        <button type="button" className={buttonClass({ variant: "secondary" })} onClick={add}>
          {ui.add}
        </button>
      )}
    </FieldGroup>
  );
}
