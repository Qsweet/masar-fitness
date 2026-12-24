import { onlineBrand as copy } from "@/i18n/dictionaries/online-brand-ar";

export function YallaStartLogoMark() {
  return (
    <svg
      className="ys-mark-svg"
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M9 11L21 24L9 37"
        stroke="currentColor"
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M24 11L36 24L24 37"
        stroke="currentColor"
        strokeWidth="6.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BrandSignature() {
  return (
    <>
      <span className="ys-mark" aria-hidden="true">
        <YallaStartLogoMark />
      </span>
      <span className="ys-wordmark">
        <strong>{copy.name}</strong>
        {/* لاتيني: lang يسمح بتباعد حروف العلامة دون أن يصيب العربية، ويُنطق بلغته */}
        <span dir="ltr" lang="en">
          {copy.endorsement}
        </span>
      </span>
    </>
  );
}
