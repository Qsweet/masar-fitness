"use server";

import { RIYAL_SIGN } from "@/i18n/format";
import { revalidatePath } from "next/cache";
import { creditWalletLedger, inTransaction, type Tx } from "@masar/db";
import { ADMIN_ROUTES, customerPath } from "@/config/admin";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";

const HALALA_PER_SAR = 100;
const MIN_CREDIT_SAR = 1;
const MAX_CREDIT_SAR = 10_000;
const MAX_NOTE_LEN = 160;
const AUDIT_ENTITY = "wallet_account";
const AUDIT_ACTION = "wallet.admin_credited";

export interface WalletAdminActionFeedback {
  readonly ok: boolean;
  readonly message: string;
}

function readStr(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

interface ParsedCreditInput {
  readonly customerId: string;
  readonly amountSar: number;
  readonly isBonus: boolean;
  readonly note: string;
  /** معرّف الإرسال من النموذج: الضغطة المكررة أو إعادة المحاولة بالمعرّف نفسه لا تضيف الرصيد مرتين. */
  readonly requestId: string;
}

function parseCreditForm(formData: FormData): ParsedCreditInput | null {
  const customerId = readStr(formData, "customerId");
  const amountSar = Number(readStr(formData, "amountSar"));
  // ريالات صحيحة فقط: الكسر كان يُقرَّب بصمت (1.5 تصير 2)
  const validAmount =
    Number.isInteger(amountSar) && amountSar >= MIN_CREDIT_SAR && amountSar <= MAX_CREDIT_SAR;
  const requestId = readStr(formData, "requestId");
  if (!isUuid(customerId) || !validAmount || !isUuid(requestId)) return null;
  const isBonus = readStr(formData, "creditType") === "bonus";
  const rawNote = readStr(formData, "note").slice(0, MAX_NOTE_LEN);
  const note = rawNote.length > 0 ? rawNote : isBonus ? "مكافأة إدارية" : "تسوية رصيد إدارية";
  return { customerId, amountSar, isBonus, note, requestId };
}

interface CreditAuditEntry {
  readonly clubId: string;
  readonly staffId: string;
  readonly customerId: string;
  readonly requestId: string;
  readonly amountMinor: number;
  readonly isBonus: boolean;
}

/**
 * يكتب سطر التدقيق مرة واحدة لكل `requestId` داخل معاملة القيد نفسها. الفحص قبل الكتابة يغطي قيدًا
 * اعتُمد قبل توحيد المعاملة وبقي بلا سطر: إعادته بالمعرّف نفسه تكتب السطر الناقص ولا تضيف رصيدًا.
 */
async function ensureCreditAudit(tx: Tx, entry: CreditAuditEntry): Promise<void> {
  const existing = await tx.auditLog.findFirst({
    where: {
      entityType: AUDIT_ENTITY,
      entityId: entry.customerId,
      action: AUDIT_ACTION,
      data: { path: ["requestId"], equals: entry.requestId },
    },
    select: { id: true },
  });
  if (existing !== null) return;
  await tx.auditLog.create({
    data: {
      clubId: entry.clubId,
      entityType: AUDIT_ENTITY,
      entityId: entry.customerId,
      action: AUDIT_ACTION,
      actor: `staff:${entry.staffId}`,
      data: {
        amountMinor: entry.amountMinor,
        creditType: entry.isBonus ? "bonus" : "balance",
        requestId: entry.requestId,
      },
      createdAt: new Date(),
    },
  });
}

interface CreditActor {
  readonly id: string;
  readonly clubId: string;
}

/** القيد وسطر التدقيق في معاملة واحدة: يُعتمدان معًا أو يتراجعان معًا (عطل التدقيق يُلغي الرصيد). */
function creditWithAudit(staff: CreditActor, customerId: string, parsed: ParsedCreditInput) {
  const minor = parsed.amountSar * HALALA_PER_SAR;
  return inTransaction(getDb(), async (tx) => {
    const result = await creditWalletLedger(tx, {
      clubId: staff.clubId,
      customerId,
      entryKind: parsed.isBonus ? "bonus_credit" : "admin_adjustment",
      amountMinor: parsed.isBonus ? 0 : minor,
      bonusAmountMinor: parsed.isBonus ? minor : 0,
      idempotencyKey: `admin-wallet:${staff.id}:${parsed.requestId}`,
      referenceType: "admin_staff",
      referenceId: staff.id,
      note: parsed.note,
    });
    if (!result.ok) return result;
    await ensureCreditAudit(tx, {
      clubId: staff.clubId,
      staffId: staff.id,
      customerId,
      requestId: parsed.requestId,
      amountMinor: minor,
      isBonus: parsed.isBonus,
    });
    return result;
  });
}

/** يضيف رصيدًا تعويضيًا أو مكافأة إلى محفظة العميل من لوحة الإدارة مع تسجيل إلزامي في `audit_log`. */
export async function creditCustomerWalletAction(
  formData: FormData,
): Promise<WalletAdminActionFeedback> {
  const { staff } = await requireStaff("orders.settle");
  // بلا معرّف إرسال صالح لا حماية من التكرار، فيُرفض الطلب ولا يُخترع له معرّف
  if (!isUuid(readStr(formData, "requestId"))) {
    return { ok: false, message: "تعذّر التحقق من الطلب. حدّث الصفحة ثم أعد المحاولة." };
  }
  const parsed = parseCreditForm(formData);
  if (parsed === null) {
    return { ok: false, message: `أدخل مبلغًا صحيحًا بين 1 و 10,000\u00a0${RIYAL_SIGN}.` };
  }
  const customer = await getDb().customer.findFirst({
    where: { id: parsed.customerId, clubId: staff.clubId },
    select: { id: true },
  });
  if (customer === null) {
    return { ok: false, message: "العميل غير موجود ضمن هذا النادي." };
  }
  const result = await creditWithAudit(staff, customer.id, parsed);
  if (!result.ok) {
    return { ok: false, message: "تعذّر تحديث رصيد المحفظة حاليًا." };
  }
  revalidatePath(customerPath(customer.id));
  revalidatePath(ADMIN_ROUTES.home);
  if (result.value.replayed) {
    return { ok: true, message: "سبق تنفيذ هذه الإضافة، ولم يُضف الرصيد مرة ثانية." };
  }
  return {
    ok: true,
    message: `تمت إضافة ${String(parsed.amountSar)}\u00a0${RIYAL_SIGN} إلى محفظة العميل وتسجيل العملية في سجل التدقيق.`,
  };
}
