import { onlineBrand as copy } from "@/i18n/dictionaries/online-brand-ar";

export function BrandSignature() {
  return (
    <>
      <span className="ys-mark" aria-hidden="true">
        <span className="ys-mark-form" />
      </span>
      <span className="ys-wordmark">
        <strong>{copy.name}</strong>
        <span>{copy.endorsement}</span>
      </span>
    </>
  );
}
