"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { patchEnrollmentMeta } from "./profile-writer";
import { savedRppgScanSchema, type SavedRppgScan } from "./profile-reader";

const MAX_SHOPPING = 60;
const MAX_ITEM_LEN = 120;
const MAX_NPS = 10;
const MAX_NPS_NOTE = 400;

const shoppingArraySchema = z.array(z.string().trim().min(1).max(MAX_ITEM_LEN)).max(MAX_SHOPPING);

const npsFormSchema = z.object({
  score: z.coerce.number().int().min(1).max(MAX_NPS),
  noteAr: z.string().trim().max(MAX_NPS_NOTE).optional(),
});

function readFormStr(fd: FormData, key: string): string {
  const val = fd.get(key);
  return typeof val === "string" ? val : "";
}

export async function saveRppgScanAction(input: SavedRppgScan): Promise<{ saved: boolean }> {
  const parsed = savedRppgScanSchema.safeParse(input);
  if (!parsed.success) return { saved: false };
  const ok = await patchEnrollmentMeta((existing) => ({
    ...existing,
    lastRppgScan: parsed.data,
  }));
  if (ok) {
    revalidatePath("/online/week");
    revalidatePath("/online/scan");
  }
  return { saved: ok };
}

export async function syncShoppingCheckedAction(
  items: readonly string[],
): Promise<{ saved: boolean }> {
  const parsed = shoppingArraySchema.safeParse(items);
  if (!parsed.success) return { saved: false };
  const ok = await patchEnrollmentMeta((existing) => ({
    ...existing,
    shoppingChecked: parsed.data,
  }));
  return { saved: ok };
}

export async function toggleSubscriptionFreezeAction(formData: FormData): Promise<void> {
  const mode = readFormStr(formData, "mode");
  if (mode === "resume") {
    const ok = await patchEnrollmentMeta((existing) => ({
      ...existing,
      freezeRequest: existing.freezeRequest
        ? { ...existing.freezeRequest, status: "resumed" }
        : undefined,
    }));
    revalidatePath("/online/account");
    revalidatePath("/online/today");
    redirect(ok ? "/online/account?notice=saved" : "/online/account?notice=failed");
  }
  // طلب تجميد جديد مرفوض حتى يُبنى التجميد الذي يمدّد الاشتراك فعلًا (القرار 138): نموذج قديم مفتوح في
  // متصفح لا يسجّل تجميدًا يخسر صاحبه أيامه.
  redirect("/online/account?notice=failed");
}

export async function submitNpsFeedbackAction(formData: FormData): Promise<void> {
  const rawNote = readFormStr(formData, "noteAr");
  const parsed = npsFormSchema.safeParse({
    score: readFormStr(formData, "score"),
    noteAr: rawNote.length > 0 ? rawNote : undefined,
  });
  if (!parsed.success) redirect("/online/account?notice=failed");
  const ok = await patchEnrollmentMeta((existing) => ({
    ...existing,
    npsFeedback: {
      score: parsed.data.score,
      noteAr: parsed.data.noteAr,
      submittedAtIso: new Date().toISOString(),
    },
  }));
  revalidatePath("/online/account");
  redirect(ok ? "/online/account?notice=saved" : "/online/account?notice=failed");
}
