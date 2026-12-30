import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * متغير يقرؤه التطبيق ولا يمرره `deploy/compose.yml` يبقى فارغًا في الإنتاج ولو كُتب في `deploy/.env`، بلا خطأ
 * يظهر. هكذا كان مفتاحا الخدمات (القرار 182).
 */
const root = new URL("../../../../../", import.meta.url);
const compose = readFileSync(new URL("deploy/compose.yml", root), "utf8");
const example = readFileSync(new URL("deploy/.env.example", root), "utf8");

describe("مفاتيح التشغيل تصل إلى حاوية التطبيق", () => {
  it.each([
    "SERVICES_ENABLED",
    "COMPLAINTS_ENABLED",
    "CRM_SERVICE_EVENTS",
    "ONLINE_CLUB_LINKS",
    "WALLET_TOPUP_ENABLED",
  ])("%s", (name) => {
    expect(compose).toContain(`      ${name}: \${${name}:-}\n`);
    expect(example).toMatch(new RegExp(`^${name}=$`, "m"));
  });
});
