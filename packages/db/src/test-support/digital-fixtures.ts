import type { Db } from "../client";
import type { DigitalCheckout } from "../commerce/digital";
import type { Prisma } from "../generated/prisma/client";
import { TEST_NOW } from "./commerce-constants";
import { createDigitalProgram, type TestProduct } from "./commerce-fixtures";
import { createTestStaff } from "./staff-fixtures";

export const TEST_DIGITAL_TERMS = "test-terms";
export const TEST_DIGITAL_ACCESS_DAYS = 42;

export interface ApprovedDigitalProgram {
  readonly program: TestProduct;
  /** بيانات الشراء الرقمي كما يرسلها العميل: نسخة العرض، البريد، ونسخة الشروط المقبولة. */
  readonly checkout: DigitalCheckout;
}

/**
 * برنامج رقمي بعرض معتمد من مراجع نشط: الشراء الرقمي لا يُقبل بلا عرض ونسخة شروط (ON-01)،
 * فكل اختبار يشتري برنامجًا رقميًا يبدأ من هنا.
 */
export async function createApprovedDigitalProgram(
  db: Db,
  clubId: string,
  priceMinor: number,
  content: Prisma.InputJsonObject = { sessions: [] },
  accessDays = TEST_DIGITAL_ACCESS_DAYS,
): Promise<ApprovedDigitalProgram> {
  const program = await createDigitalProgram(db, clubId, { priceMinor });
  const reviewer = await createTestStaff(db, clubId, { role: "owner" });
  await db.digitalOffer.create({
    data: {
      versionId: program.versionId,
      accessDays,
      termsVersion: TEST_DIGITAL_TERMS,
      content,
      approvedAt: TEST_NOW,
      approvedById: reviewer.id,
    },
  });
  return {
    program,
    checkout: {
      versionId: program.versionId,
      email: "subscriber@example.test",
      termsVersion: TEST_DIGITAL_TERMS,
    },
  };
}
