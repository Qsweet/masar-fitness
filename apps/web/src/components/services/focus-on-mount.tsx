"use client";

import { useEffect, useRef, type ReactNode } from "react";

interface FocusOnMountProps {
  readonly className?: string | undefined;
  readonly role?: "status" | "alert";
  readonly testId: string;
  readonly children: ReactNode;
}

/**
 * ينقل التركيز إلى ما ظهر بعد ضغطة (نتيجة الحجز، تأكيده)، فيقرؤه قارئ الشاشة ويكمل مستعمل لوحة المفاتيح
 * منه. المفتاح `key` من الأب يعيده مع كل ضغطة. بلا JavaScript يبقى المحتوى في مكانه.
 */
export function FocusOnMount({ className, role, testId, children }: FocusOnMountProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div ref={ref} tabIndex={-1} role={role} className={className} data-testid={testId}>
      {children}
    </div>
  );
}
