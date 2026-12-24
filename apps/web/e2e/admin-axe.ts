import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { settleAnimations, settleScroll } from "./admin-shots-support";

const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/**
 * فحص الوصول الآلي لصفحة في اللوحة (WCAG 2.2 AA)، بمصدر واحد لكل ملفات الاختبار. قبل القياس: العنوان
 * وصل (فالمستند اكتمل بثّه)، والحركات المنتهية انتهت، والتمرير استقر. axe يقيس مواضع الأهداف
 * (`target-size`)، فالقياس والصفحة تتحرك يبلّغ عن تقارب لا وجود له، وكان ذلك سبب تذبذب اختبار التكاملات.
 */
export async function expectNoAxeViolations(page: Page, name: string): Promise<void> {
  await expect(page).toHaveTitle(/\S/);
  // التمرير أولًا: استقراره يُظهر ما يدخل الشاشة، ثم تُنتظر حركات ظهوره
  await settleScroll(page);
  await settleAnimations(page);
  const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  const summary = results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact ?? "?"}): ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`,
  );
  expect(summary, name).toEqual([]);
}
