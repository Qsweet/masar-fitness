// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { money, type MembershipPlan } from "@masar/domain";
import { act, createElement } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CONTACT_DEFAULT } from "@/config/site-settings/club";
import { defaultDictionary } from "@/i18n/dictionaries";
import { PlanGrid } from "./plan-grid";
import styles from "./plan-grid.module.css";
import { initialPlanSlug, toPlanViews } from "./plan-view";

/**
 * شبكة الاشتراكات (القرار 137) بمتصفح jsdom: البطاقة البارزة وزرها يتبعان الراديو المختار في كل
 * لحظة. العيب الذي يحرسه الاختبار: راديو متحكَّم به بحالة React كان يُبقي الإبراز على الاختيار
 * الأول حين يختار الزائر قبل الترطيب («اختار أ والبارز ب»). الإبراز قاعدة CSS، فيُقرأ هنا محدِّدها
 * الحقيقي من الملف ويُطبَّق على الصفحة المرسومة، لا نسخة مكتوبة في الاختبار.
 */
const globals = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
/** vitest يعمل من جذر التطبيق؛ في jsdom عنوان الوحدة ليس مسار ملف. */
const CSS_FILE = resolve(process.cwd(), "src/components/plans/plan-grid.module.css");
const CSS_LIMIT = 12;
let root: Root | null = null;

beforeAll(() => {
  globals.IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = null;
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

/** محدِّد البطاقة البارزة كما في ملف الأنماط، بأسماء الأصناف التي يراها هذا التشغيل. */
function selectedCardSelector(): string {
  const css = readFileSync(CSS_FILE, "utf8");
  const block = /\/\* selected-card:start \*\/([\s\S]*?)\{/u.exec(css)?.[1];
  if (block === undefined) {
    throw new Error("plan-grid.module.css: selected-card block is missing");
  }
  return block.replaceAll(/\.(wrap|tab|card|solo)\b/gu, (_, name: string) => {
    const hashed = (styles as Record<string, string | undefined>)[name];
    if (hashed === undefined) {
      throw new Error(`plan-grid.module.css: class ${name} is missing`);
    }
    return `.${hashed}`;
  });
}

function plan(slug: string, amountMinor: number, paidMonths: number, bonusMonths: number) {
  const value: MembershipPlan = {
    slug,
    name: { ar: slug, en: slug },
    tier: null,
    summary: { ar: "", en: "" },
    price: money(amountMinor),
    paidMonths,
    bonusMonths,
    benefits: [{ ar: "المسبح", en: "Pool" }],
  };
  return value;
}

const CATALOG = [
  plan("three", 69_900, 3, 1),
  plan("six", 99_900, 6, 2),
  plan("twelve", 149_900, 12, 2),
];

/** الصفحة كما تصل من الخادم (قبل أي JavaScript)، ومعها العنصر الذي يرطّبها. */
function serverPage(catalog: readonly MembershipPlan[], checkout: boolean) {
  const dictionary = defaultDictionary("ar");
  const plans = toPlanViews(catalog, "ar", checkout, CONTACT_DEFAULT);
  const element = createElement(PlanGrid, {
    initialSlug: initialPlanSlug(plans) ?? "",
    plans,
    labels: dictionary.plans,
    planLabels: dictionary.plan,
  });
  const host = document.createElement("div");
  document.body.append(host);
  host.innerHTML = renderToString(element);
  return { host, element };
}

async function hydrate(host: HTMLElement, element: ReturnType<typeof createElement>) {
  await act(async () => {
    root = hydrateRoot(host, element);
    await Promise.resolve();
  });
}

function radio(host: HTMLElement, slug: string): HTMLInputElement {
  const input = host.querySelector<HTMLInputElement>(`input[name="plan"][value="${slug}"]`);
  if (input === null) {
    throw new Error(`missing radio ${slug}`);
  }
  return input;
}

const checked = (host: HTMLElement) =>
  [...host.querySelectorAll<HTMLInputElement>('input[name="plan"]:checked')].map(
    (input) => input.value,
  );

const highlighted = (host: HTMLElement) =>
  [...host.querySelectorAll<HTMLElement>(selectedCardSelector())].map(
    (card) => card.dataset.plan ?? "",
  );

/** الراديو المختار والبطاقة البارزة اشتراك واحد بعينه. */
function expectSelected(host: HTMLElement, slug: string): void {
  expect(checked(host)).toEqual([slug]);
  expect(highlighted(host)).toEqual([slug]);
}

describe("شبكة الاشتراكات: الإبراز يتبع الراديو المختار", () => {
  it("كما تصل من الخادم وبلا JavaScript: الأوفر مختار وبارز، وكل اختيار يبرز بطاقته", () => {
    const { host } = serverPage(CATALOG, false);
    expectSelected(host, "twelve");
    for (const slug of ["three", "six", "twelve"]) {
      radio(host, slug).click();
      expectSelected(host, slug);
    }
  });

  it("اختيار قبل الترطيب يبقى بعده، والبطاقة البارزة بطاقته لا الاختيار الأول", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { host, element } = serverPage(CATALOG, false);
    radio(host, "three").click();
    expectSelected(host, "three");
    await hydrate(host, element);
    expectSelected(host, "three");
    // الترطيب لم يشتكِ من اختلاف الصفحة عن الخادم ولم يُعد الرسم من الصفر
    expect(errors).not.toHaveBeenCalled();
    await act(async () => {
      radio(host, "six").click();
      await Promise.resolve();
    });
    expectSelected(host, "six");
  });

  it("استعادة المتصفح للنموذج (رجوع/تقدم) بلا حدث: البارز هو ما استعاده المتصفح", async () => {
    const { host, element } = serverPage(CATALOG, false);
    await hydrate(host, element);
    radio(host, "three").checked = true;
    expectSelected(host, "three");
  });

  it("بعد الترطيب: النقر على بطاقة يختار راديوها، وزر كل بطاقة يرسل اشتراكها هي", async () => {
    const { host, element } = serverPage(CATALOG, true);
    await hydrate(host, element);
    const card = (slug: string) => host.querySelector<HTMLElement>(`article[data-plan="${slug}"]`);
    await act(async () => {
      card("six")?.querySelector("h3")?.click();
      await Promise.resolve();
    });
    expectSelected(host, "six");
    for (const slug of ["three", "six", "twelve"]) {
      const slugs = [
        ...(card(slug)?.querySelectorAll<HTMLInputElement>('input[name="slug"]') ?? []),
      ];
      expect(slugs.map((input) => input.value)).toEqual([slug]);
    }
    // لا صنف يفرّق زر المختارة في الرسم: لونه من CSS على الراديو، فلا يتأخر عنه
    const buttons = [...host.querySelectorAll("article button")].map((button) => button.className);
    expect(new Set(buttons).size).toBe(1);
  });

  it("اشتراك واحد: بلا مبدّل وبطاقته بارزة", () => {
    const { host } = serverPage([plan("twelve", 149_900, 12, 2)], false);
    expect(host.querySelectorAll('input[type="radio"]')).toHaveLength(0);
    expect(highlighted(host)).toEqual(["twelve"]);
  });

  it("قواعد الإبراز تغطي الاشتراكات المعدودة كلها، كلٌّ لبطاقته وحدها", () => {
    const catalog = Array.from({ length: CSS_LIMIT }, (_, index) =>
      plan(`plan-${String(index + 1)}`, 10_000 * (index + 1), index + 1, 0),
    );
    const { host } = serverPage(catalog, false);
    for (const { slug } of catalog) {
      radio(host, slug).click();
      expectSelected(host, slug);
    }
  });
});
