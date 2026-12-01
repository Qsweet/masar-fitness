"use client";

import { encode } from "uqr";
import styles from "./member-portal.module.css";

interface MemberQrPassProps {
  readonly code: string;
  readonly memberName: string;
  readonly expiresOn: string;
  readonly isArabic: boolean;
}

const QR_QUIET_ZONE = 2;

/** بطاقة الدخول الرقمية بالـ QR للنادي (SVG متجه خالص عبر uqr بلا dangerouslySetInnerHTML). */
export function MemberQrPass({ code, memberName, expiresOn, isArabic }: MemberQrPassProps) {
  const matrix = encode(code, { ecc: "M" });
  const total = matrix.size + QR_QUIET_ZONE * 2;
  const cells: { readonly x: number; readonly y: number }[] = [];
  for (let y = 0; y < matrix.size; y += 1) {
    const row = matrix.data[y];
    if (!row) continue;
    for (let x = 0; x < matrix.size; x += 1) {
      if (row[x]) cells.push({ x: x + QR_QUIET_ZONE, y: y + QR_QUIET_ZONE });
    }
  }
  return (
    <div className={styles.qrCard}>
      <div
        className={styles.qrBox}
        aria-label={isArabic ? "رمز الدخول السريع للنادي" : "Club entry QR code"}
      >
        <svg viewBox={`0 0 ${String(total)} ${String(total)}`} className={styles.qrSvg} role="img">
          <rect width={total} height={total} fill="#ffffff" />
          {cells.map((cell) => (
            <rect
              key={`${String(cell.x)}-${String(cell.y)}`}
              x={cell.x}
              y={cell.y}
              width="1"
              height="1"
              fill="#09090b"
            />
          ))}
        </svg>
      </div>
      <div className={styles.qrMeta}>
        <span className={styles.qrKicker}>
          {isArabic ? "بطاقة الدخول السريع — QR Gate Pass" : "Club Entry Pass — QR"}
        </span>
        <strong className={styles.qrName}>{memberName}</strong>
        <span className={styles.qrSub} dir="ltr">
          {code} · {expiresOn}
        </span>
      </div>
    </div>
  );
}
