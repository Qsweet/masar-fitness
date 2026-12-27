import "server-only";
import {
  getPromotionDetail,
  getSalesSettings,
  loadPromotionPreviewFacts,
  type PromotionAdminRow,
} from "@masar/db";
import {
  CURRENCIES,
  validatePromotionDraft,
  type FieldIssue,
  type PromotionCandidate,
  type PromotionDraft,
} from "@masar/domain";
import { getAdminDictionary } from "@/i18n/admin";
import { getDb } from "../../db";
import type { FormValues } from "../field-form";
import type { StaffContext } from "../session";
import { promotionInput } from "./promotion-form";
import { previewLines, type PromotionPreviewView } from "./promotion-preview-view";

/** معاينة «ماذا سيدفع العميل» قبل الحفظ: قراءة فقط، ولا تكتب شيئًا ولا تدقيقًا. */

/** ما لا يغيّر السعر يُملأ بقيمة صالحة، فتظهر المعاينة قبل كتابة الاسم والرمز. */
const PLACEHOLDER = "معاينة";
const PLACEHOLDER_CODE = "PREVIEW";

function priceOnlyValues(values: FormValues): FormValues {
  const coupon = values.type === "coupon";
  return {
    ...values,
    code: coupon ? PLACEHOLDER_CODE : "",
    nameAr: PLACEHOLDER,
    nameEn: PLACEHOLDER,
    maxRedemptions: "",
    maxPerCustomer: values.maxPerCustomer === "" ? "" : "1",
  };
}

const VALUE_FIELDS: Readonly<Record<string, string>> = {
  percentage: "percent",
  fixed_amount: "amount",
  final_price: "finalPrice",
};

/** لماذا لا معاينة بعد. خطأ الحقل نفسه يظهر بجانبه عند الحفظ، فلا يُكرَّر هنا نصه. */
function incomplete(values: FormValues, issues: readonly FieldIssue[]): string {
  const text = getAdminDictionary().sales.promotions.form.preview;
  const valueField = VALUE_FIELDS[values.discountKind ?? ""];
  if (valueField !== undefined && (values[valueField] ?? "").trim() === "") {
    return text.needsValue;
  }
  const scope = issues.find((issue) => issue.field === "scope");
  if (scope === undefined) {
    return text.invalid;
  }
  return scope.reason === "promotion.final_price_one_product"
    ? text.oneProduct
    : text.needsProducts;
}

function candidateOf(
  promotionId: string,
  draft: PromotionDraft,
  existing: PromotionAdminRow | undefined,
): PromotionCandidate {
  // البداية المجمَّدة تُحفظ كما هي لا مقصوصة إلى دقيقتها (كما في الحفظ)
  const frozen = existing !== undefined && existing.usage.total > 0;
  return {
    rule: {
      ...draft,
      id: promotionId,
      status: "active",
      startsAt: frozen ? existing.rule.startsAt : draft.startsAt,
    },
    usage: { total: existing?.usage.active ?? 0, byCustomer: 0 },
  };
}

export async function buildPromotionPreview(
  context: StaffContext,
  promotionId: string,
  values: FormValues,
  now: Date,
): Promise<PromotionPreviewView> {
  const db = getDb();
  const { clubId } = context.staff;
  const club = await getSalesSettings(db, clubId);
  const currency = CURRENCIES.find((supported) => supported === club.currency);
  if (currency === undefined) {
    return { message: getAdminDictionary().sales.promotions.form.preview.failed, lines: [] };
  }
  const draft = validatePromotionDraft(promotionInput(priceOnlyValues(values)), {
    currency,
    timeZone: club.timezone,
  });
  if (!draft.ok) {
    return { message: incomplete(values, draft.error), lines: [] };
  }
  const existing = await getPromotionDetail(db, clubId, promotionId, now);
  const candidate = candidateOf(promotionId, draft.value, existing);
  const at = new Date(Math.max(now.getTime(), candidate.rule.startsAt.getTime()));
  const { scope } = candidate.rule;
  const facts = await loadPromotionPreviewFacts(db, { clubId, promotionId, scope, at });
  return previewLines({ ...facts, candidate, at, now, timeZone: club.timezone });
}
