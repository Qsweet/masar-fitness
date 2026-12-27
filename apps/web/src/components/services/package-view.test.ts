import { PT_PACKAGES_2027 } from "@masar/db";
import type { ServiceCategory } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { packageAmount, packageText, packageTerms } from "./package-view";

/** نص الباقة للعميل (القرار 187): المفرد والمثنى والجمع، وكلمة كل خدمة. */
const text = (category: ServiceCategory, paid: number, free: number, locale: "ar" | "en" = "ar") =>
  packageText(
    {
      category,
      package: {
        kind: "sessions",
        sessions: paid + free,
        ...(free > 0 ? { freeSessions: free } : {}),
      },
    },
    locale,
  );

describe("نص عدد الباقة", () => {
  it("باقات المالك الأربع بالعربية والإنجليزية", () => {
    const all = (locale: "ar" | "en") =>
      PT_PACKAGES_2027.packages.map((line) =>
        text("personal_training", line.paidSessions, line.freeSessions, locale),
      );
    expect(all("ar")).toEqual([
      "6 حصص + حصتان مجانًا، الإجمالي 8",
      "12 حصة + 3 حصص مجانًا، الإجمالي 15",
      "24 حصة + 4 حصص مجانًا، الإجمالي 28",
      "30 حصة + 5 حصص مجانًا، الإجمالي 35",
    ]);
    expect(all("en")[0]).toBe("6 sessions + 2 free sessions, 8 in total");
  });

  it("المفرد والمثنى و11 فأكثر", () => {
    expect(text("swimming", 1, 1)).toBe("جلسة واحدة + جلسة واحدة مجانًا، الإجمالي 2");
    expect(text("rehab", 2, 11)).toBe("جلستان + 11 جلسة مجانًا، الإجمالي 13");
    expect(text("personal_training", 11, 1, "en")).toBe(
      "11 sessions + 1 free session, 12 in total",
    );
  });

  it("بلا مجاني: النص السابق للسباحة والتأهيل حرفيًا", () => {
    expect(text("swimming", 6, 0)).toBe("6 جلسات");
    expect(text("rehab", 2, 0)).toBe("جلستان");
    const terms = packageTerms(
      {
        category: "rehab",
        package: { kind: "period", daysPerWeek: 5 },
        validityDays: 30,
        sessionMinutes: 45,
        private: true,
      },
      "ar",
    );
    expect(terms.slice(0, 2)).toEqual(["5 أيام في الأسبوع", "مدة الجلسة: 45 دقيقة"]);
  });
});

describe("عدد الباقة للعين", () => {
  it("شرطات بعدد الحصص، والمجاني منها بنصه؛ وبلا شرطات لباقة بالأيام", () => {
    const sessions = { kind: "sessions", sessions: 8, freeSessions: 2 } as const;
    expect(packageAmount({ category: "personal_training", package: sessions }, "ar")).toEqual({
      headline: "8 حصص",
      track: { paid: 6, free: 2, paidText: "6 حصص", freeText: "حصتان مجانًا" },
    });
    const swim = { kind: "sessions", sessions: 6 } as const;
    expect(packageAmount({ category: "swimming", package: swim }, "ar").track).toMatchObject({
      paid: 6,
      free: 0,
      freeText: "",
    });
    const month = { kind: "period", daysPerWeek: 5 } as const;
    expect(packageAmount({ category: "rehab", package: month }, "ar")).toEqual({
      headline: "5 أيام في الأسبوع",
      track: null,
    });
  });
});
