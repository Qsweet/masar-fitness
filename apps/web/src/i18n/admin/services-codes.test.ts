import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { getAdminDictionary } from "./index";

/** كل رمز يكتبه كود الخدمات له نص عربي: يُقرأ من المصدر، فرمز جديد بلا نص يُسقط الاختبار. */
const PACKAGES = fileURLToPath(new URL("../../../../../packages", import.meta.url));

function sources(directory: string): string {
  return readdirSync(join(PACKAGES, directory))
    .filter((file) => file.endsWith(".ts") && !file.includes(".test."))
    .map((file) => readFileSync(join(PACKAGES, directory, file), "utf8"))
    .join("\n");
}

const DB = sources("db/src/services");
const DOMAIN = sources("domain/src/services");
const codes = (source: string, pattern: RegExp): string[] => [
  ...new Set([...source.matchAll(pattern)].map((match) => match[1] ?? "")),
];

/** لا تصل نموذجًا في اللوحة: سبب يخص صفحة العميل، ثوابت داخلية، والمزامنة، وشاشة الأيام الخاصة التي لم تُبنَ. */
const NOT_SHOWN =
  /^(coach\.crm_|coach_exception\.|service\.category_unknown|booking\.(status_unknown|not_bookable)|service_entitlement\.(package_missing|status_unknown|not_activated)|service_offer\.(already_set|product_not_service|rehab_must_be_private))/;

const { audit, errors, serviceDesk, services } = getAdminDictionary();

describe("رموز الخدمات ونصوصها", () => {
  it("كل سبب رفض له نص", () => {
    const reasons = codes(
      `${DB}\n${DOMAIN}`,
      /"((?:slot|booking|coach|coach_hours|coach_exception|service|service_offer|service_entitlement|service_settings)\.[a-z_]+)"/g,
    ).filter((reason) => !NOT_SHOWN.test(reason));
    expect(reasons.length).toBeGreaterThan(40);
    expect(reasons.filter((reason) => !Object.hasOwn(errors, reason))).toEqual([]);
  });

  it("كل حدث تدقيق له نص", () => {
    const actions = codes(
      DB,
      /"(service_[a-z_]+_(?:saved|set|added|created|cancelled|replaced|confirmed|withdrawn|marked|activated|closed|extended))"/g,
    );
    expect(actions.length).toBeGreaterThan(12);
    expect(actions.filter((action) => !Object.hasOwn(audit.salesActions, action))).toEqual([]);
  });

  it("لا وعد طبي في نصوص الخدمات: لا علاج ولا تشخيص إلا في التحذير منهما", () => {
    const { rehabHint, ...form } = services.packages.form;
    const shown = JSON.stringify([
      { ...services, packages: { ...services.packages, form } },
      serviceDesk,
    ]);
    expect(rehabHint).toContain("التأهيل الرياضي");
    expect(shown).not.toMatch(/علاج|تشخيص|شفاء|مريض/);
  });
});
