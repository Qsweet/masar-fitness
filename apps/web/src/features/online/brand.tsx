import { onlineBrand as copy } from "@/i18n/dictionaries/online-brand-ar";

export function YallaStartLogoMark() {
  return (
    <svg
      className="ys-mark-svg"
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ysMintGrad" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2BF0B2" />
          <stop offset="55%" stopColor="#1CE5A6" />
          <stop offset="100%" stopColor="#0DC98E" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill="url(#ysMintGrad)" />
      <circle cx="22.5" cy="21" r="5" fill="#FFFFFF" />
      <path
        d="M27.5 47C27.5 34.5 34.5 23.5 46.5 20.5"
        stroke="#FFFFFF"
        strokeWidth="7.4"
        strokeLinecap="round"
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
        <span dir="ltr">{copy.endorsement}</span>
      </span>
    </>
  );
}
