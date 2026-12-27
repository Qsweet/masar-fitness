"use client";

import { useEffect, useRef } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import type { ComplaintError } from "@/server/complaints/form-state";
import styles from "../checkout/fields.module.css";
import { complaintFieldId } from "./field";

interface ErrorListProps {
  /** حالة النموذج: كل محاولة حالة جديدة، فيعود التركيز إلى الملخص. */
  readonly state: { readonly errors: Readonly<Partial<Record<string, ComplaintError>>> };
  readonly order: readonly string[];
  readonly title: string;
  readonly copy: Dictionary["complaints"];
  readonly whatsappHref: string;
}

/** ملخص الأخطاء أعلى النموذج: كل خطأ رابط إلى حقله، وما لا يصلحه الحقل معه قناة النادي الأخرى. */
export function ErrorList({ state, order, title, copy, whatsappHref }: ErrorListProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [state]);
  const { form } = state.errors;
  const found = order.flatMap((field) => {
    const code = state.errors[field];
    return code === undefined ? [] : [{ field, text: copy.errors[code] }];
  });
  if (form !== undefined) {
    return (
      <div ref={ref} tabIndex={-1} role="alert" className={styles.summary}>
        <p>{copy.errors[form]}</p>
        <p>
          <a href={whatsappHref} rel="noopener noreferrer">
            {copy.contactInstead}
          </a>
        </p>
      </div>
    );
  }
  return found.length === 0 ? null : (
    <div ref={ref} tabIndex={-1} role="alert" className={styles.summary}>
      <p className={styles.summaryTitle}>{title}</p>
      <ul>
        {found.map(({ field, text }) => (
          <li key={field}>
            <a href={`#${complaintFieldId(field)}`}>{text}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}
