"use client";

import { openConsentSettings } from "./consent-cookie";

/** رابط التذييل الذي يفتح إعدادات الخصوصية لتغيير الاختيار أو إيقاف القياس (§3.2-5). */
export function PrivacySettingsButton({
  label,
  className,
}: {
  readonly label: string;
  readonly className?: string | undefined;
}) {
  return (
    <button type="button" className={className} onClick={openConsentSettings}>
      {label}
    </button>
  );
}
