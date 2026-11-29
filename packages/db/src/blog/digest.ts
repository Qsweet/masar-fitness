import { createHash } from "node:crypto";

/**
 * بصمة نسخة المقال: SHA-256 للشكل القانوني (مفاتيح الكائنات مرتبة) للمحتوى والغلاف والمراجع. حفظ لا
 * يغيّر البصمة لا يُنشئ نسخة، فلا يتغير تاريخ «آخر تحديث» بلا تغيير حقيقي.
 */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, entry]) => [key, canonical(entry)]),
    );
  }
  return value;
}

export function versionDigest(content: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(canonical(content)))
    .digest("hex");
}
