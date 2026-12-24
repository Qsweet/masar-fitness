"use client";

import type { ReactNode } from "react";
import { clearSavedBodyAssessment } from "./body-scan-voice";
import { MemberForm } from "./member-form";

/** نموذج حذف الملف أو الخروج: يمسح تقرير القوام المحفوظ في هذا المتصفح قبل تنفيذ الإجراء. */
export function ClearLocalHealthForm({
  action,
  className,
  children,
}: {
  readonly action: (form: FormData) => Promise<void>;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <MemberForm action={action} className={className} onBeforeSubmit={clearSavedBodyAssessment}>
      {children}
    </MemberForm>
  );
}
