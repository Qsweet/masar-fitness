import { onlineBrand as copy } from "@/i18n/dictionaries/online-brand-ar";

export function BrandSignature() {
  return (
    <>
      <span className="azm-mark" aria-hidden="true">
        <span className="azm-mark-form" />
      </span>
      <span className="azm-wordmark">
        <strong>{copy.name}</strong>
        <span>{copy.endorsement}</span>
      </span>
    </>
  );
}
