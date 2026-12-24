import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isPublicPhoto, PUBLIC_PHOTOS, RENAMED_PHOTOS } from "./public-photos";

const PUBLIC_DIR = fileURLToPath(new URL("../../public", import.meta.url));
/** أكبر ملف اليوم 238KB؛ الحد المقترح في UI_UX_REVIEW لملفات `public` هو 300KB (EA-038). */
const MAX_PUBLIC_FILE_BYTES = 300_000;

function publicFiles(dir = ""): string[] {
  return readdirSync(join(PUBLIC_DIR, dir), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? publicFiles(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`],
  );
}

describe("صور public", () => {
  it("القائمة هي ملفات المجلد بالضبط: ملف جديد بلا سطر لا يُخزَّن، وسطر بلا ملف يخزّن صفحة", () => {
    expect([...PUBLIC_PHOTOS].sort()).toEqual(publicFiles().sort());
  });

  it("لا ملف فوق 300KB: هذه الصور تُطلب من CSS بلا next/image", () => {
    const heavy = publicFiles().filter(
      (file) => statSync(join(PUBLIC_DIR, file)).size > MAX_PUBLIC_FILE_BYTES,
    );
    expect(heavy).toEqual([]);
  });

  it("كل اسم قديم بلا ملف (وإلا حجبه)، ووجهته ملف قائم", () => {
    for (const { source, destination } of RENAMED_PHOTOS) {
      expect(existsSync(join(PUBLIC_DIR, source))).toBe(false);
      expect(existsSync(join(PUBLIC_DIR, destination))).toBe(true);
    }
  });

  it("المطابقة حرفية: صفحة بلاحقة صورة ليست صورة", () => {
    expect(isPublicPhoto("/online/training.webp")).toBe(true);
    expect(isPublicPhoto("/online/member-row.png")).toBe(true);
    expect(isPublicPhoto("/online/today")).toBe(false);
    expect(isPublicPhoto("/online/secret.webp")).toBe(false);
    expect(isPublicPhoto("/online/training.webp/")).toBe(false);
  });
});
