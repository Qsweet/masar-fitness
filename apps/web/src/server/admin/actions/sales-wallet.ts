"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { creditWalletLedger } from "@masar/db";
import { ADMIN_ROUTES, customerPath } from "@/config/admin";
import { isUuid } from "@/server/admin/form";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";

const HALALA_PER_SAR = 100;
const MIN_CREDIT_SAR = 1;
const MAX_CREDIT_SAR = 10_000;
const MAX_NOTE_LEN = 160;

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
}

function parseCreditForm(formData: FormData): ParsedCreditInput | null {
  const customerId = readStr(formData, "customerId");
  const amountSar = Number(readStr(formData, "amountSar"));
  const validAmount =
    Number.isFinite(amountSar) && amountSar >= MIN_CREDIT_SAR && amountSar <= MAX_CREDIT_SAR;
  if (!isUuid(customerId) || !validAmount) return null;
  const isBonus = readStr(formData, "creditType") === "bonus";
  const rawNote = readStr(formData, "note").slice(0, MAX_NOTE_LEN);
  const note = rawNote.length > 0 ? rawNote : isBonus ? "مكافأة إدارية" : "تسوية رصيد إدارية";
  return { customerId, amountSar: Math.round(amountSar), isBonus, note };
}

/** يضيف رصيدًا تعويضيًا أو مكافأة إلى محفظة العميل من لوحة الإدارة مع تسجيل إلزامي في `audit_log`. */
export async function creditCustomerWalletAction(
  formData: FormData,
): Promise<WalletAdminActionFeedback> {
  const { staff } = await requireStaff("orders.settle");
  const parsed = parseCreditForm(formData);
  if (parsed === null) {
    return { ok: false, message: "أدخل مبلغًا صحيحًا بين 1 و 10,000 ر.س." };
  }
  const db = getDb();
  const customer = await db.customer.findFirst({
    where: { id: parsed.customerId, clubId: staff.clubId },
    select: { id: true },
  });
  if (customer === null) {
    return { ok: false, message: "العميل غير موجود ضمن هذا النادي." };
  }
  const minor = parsed.amountSar * HALALA_PER_SAR;
  const result = await creditWalletLedger(db, {
    clubId: staff.clubId,
    customerId: customer.id,
    entryKind: parsed.isBonus ? "bonus_credit" : "admin_adjustment",
    amountMinor: parsed.isBonus ? 0 : minor,
    bonusAmountMinor: parsed.isBonus ? minor : 0,
    idempotencyKey: `admin-wallet:${staff.id}:${randomUUID()}`,
    referenceType: "admin_staff",
    referenceId: staff.id,
    note: parsed.note,
  });
  if (!result.ok) {
    return { ok: false, message: "تعذّر تحديث رصيد المحفظة حاليًا." };
  }
  await db.auditLog.create({
    data: {
      clubId: staff.clubId,
      entityType: "wallet_account",
      entityId: customer.id,
      action: "wallet.admin_credited",
      actor: `staff:${staff.id}`,
      data: { amountMinor: minor, creditType: parsed.isBonus ? "bonus" : "balance" },
      createdAt: new Date(),
    },
  });
  revalidatePath(customerPath(customer.id));
  revalidatePath(ADMIN_ROUTES.home);
  return {
    ok: true,
    message: `تمت إضافة ${String(parsed.amountSar)} ر.س إلى محفظة العميل وتسجيل العملية في سجل التدقيق.`,
  };
}
