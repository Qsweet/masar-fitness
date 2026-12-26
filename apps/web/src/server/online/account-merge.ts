import "server-only";
import { Prisma } from "@masar/db";
import { logger } from "../logger";
import type { ProofTx } from "./email-proof";
import { stricterHealth } from "./health-merge";
import { hasSurveyConsent, openProfile, readMemberProfile } from "./profile-reader";
import { protect, reveal, revealText, sealText, supportCasePurpose } from "./vault";

const ACCOUNT_DATA = {
  orderId: true,
  profile: true,
  surveyCompletedAt: true,
  reminderTime: true,
  measurements: true,
  readiness: true,
  hydration: true,
  supportCases: true,
} as const satisfies Prisma.DigitalEnrollmentSelect;
type AccountData = Prisma.DigitalEnrollmentGetPayload<{ select: typeof ACCOUNT_DATA }>;

/** يعيد ختم قيمة بغرض صفها الجديد، أو null لقيمة لا تُقرأ: تبقى حيث هي ولا تُفقد. */
function reseal(value: string, from: string, to: string): string | null {
  try {
    return protect(reveal(value, from), to);
  } catch {
    logger.error("online.merge_unreadable", { purpose: from.split(":")[0] });
    return null;
  }
}

const daysOf = (rows: readonly { readonly recordedOn: string }[]) =>
  new Set(rows.map((row) => row.recordedOn));

/** القياسات والجاهزية والترطيب: يوم مسجَّل في الحساب لا يُستبدل. */
async function moveDailyRows(tx: ProofTx, account: AccountData, added: AccountData) {
  const [measured, ready, hydrated] = [
    account.measurements,
    account.readiness,
    account.hydration,
  ].map(daysOf);
  const [to, from] = [account.orderId, added.orderId];
  for (const { recordedOn, sealedValue } of added.measurements) {
    const purpose = (id: string) => `weight:${id}:${recordedOn}`;
    const sealed = reseal(sealedValue, purpose(from), purpose(to));
    const row = { orderId_recordedOn: { orderId: from, recordedOn } };
    if (sealed === null || measured?.has(recordedOn)) continue;
    await tx.digitalMeasure.update({ where: row, data: { orderId: to, sealedValue: sealed } });
  }
  for (const { recordedOn, sealedPayload } of added.readiness) {
    const purpose = (id: string) => `readiness:${id}:${recordedOn}`;
    const sealed = reseal(sealedPayload, purpose(from), purpose(to));
    const row = { orderId_recordedOn: { orderId: from, recordedOn } };
    if (sealed === null || ready?.has(recordedOn)) continue;
    await tx.digitalReadiness.update({ where: row, data: { orderId: to, sealedPayload: sealed } });
  }
  const free = added.hydration
    .map(({ recordedOn }) => recordedOn)
    .filter((day) => !hydrated?.has(day));
  await tx.digitalHydration.updateMany({
    where: { orderId: from, recordedOn: { in: free } },
    data: { orderId: to },
  });
}

/** نص ختمه مفتاح غائب يبقى على صفه: `revealText` يرده فارغًا. */
function resealText(stored: string, from: string, to: string): string | null {
  const plain = revealText(stored, from);
  return plain === "" ? null : sealText(plain, to);
}

async function moveSupportCases(tx: ProofTx, accountId: string, added: AccountData) {
  const [from, to] = [supportCasePurpose(added.orderId), supportCasePurpose(accountId)];
  for (const { id, question, answer } of added.supportCases) {
    const sealed = resealText(question, from, to);
    const sealedAnswer = answer === null ? null : resealText(answer, from, to);
    if (sealed === null || (answer !== null && sealedAnswer === null)) continue;
    await tx.digitalSupportCase.update({
      where: { id },
      data: { orderId: accountId, question: sealed, answer: sealedAnswer },
    });
  }
}

interface MergedProfile {
  readonly profile: unknown;
  readonly surveyCompletedAt: Date | null;
  /** نُقل ملف الشراء كله، فيُمسح من صفه. */
  readonly moved: boolean;
}

function saysHealth({ answers, meta }: ReturnType<typeof readMemberProfile>): boolean {
  return hasSurveyConsent(answers) || (meta.femaleStage ?? "standard") !== "standard";
}

/**
 * ملف الحساب بعد الضم. ملف زرعه نموذج الشراء وحده (بلا استبيان ولا مرحلة حمل) لا يقول شيئًا عن السلامة: يُتبنى إن
 * لم يكن للحساب ملف. وما عداه يُعامل كحساب ثانٍ: الأشد يغلب، والاستبيان يُعاد. وملف لا يُقرأ يغلق البوابة ولا يُمحى.
 */
function mergeProfile(account: AccountData, added: AccountData): MergedProfile {
  const kept = { profile: account.profile, surveyCompletedAt: account.surveyCompletedAt };
  if (added.profile === null) return { ...kept, moved: false };
  const incoming = openProfile(added.orderId, added.profile);
  const current = account.profile === null ? {} : openProfile(account.orderId, account.profile);
  if (!isRecord(incoming) || !isRecord(current)) {
    return { ...kept, surveyCompletedAt: null, moved: false };
  }
  const other = readMemberProfile(added.orderId, added.profile);
  const screened = added.surveyCompletedAt !== null || saysHealth(other);
  const seal = (value: unknown) => protect(value, `profile:${account.orderId}`);
  if (!screened) {
    return account.profile === null
      ? { ...kept, profile: seal(incoming), moved: true }
      : { ...kept, moved: true };
  }
  const own = readMemberProfile(account.orderId, account.profile);
  const health = stricterHealth(
    { answers: own.answers, femaleStage: own.meta.femaleStage },
    { answers: other.answers, femaleStage: other.meta.femaleStage },
  );
  // مفتاح قيمته undefined يسقط عند الختم، فيُسأل عنه من جديد
  const base = account.profile === null ? incoming : current;
  return { profile: seal({ ...base, ...health }), surveyCompletedAt: null, moved: true };
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null;
}

async function readData(tx: ProofTx, orderId: string): Promise<AccountData> {
  return tx.digitalEnrollment.findUniqueOrThrow({ where: { orderId }, select: ACCOUNT_DATA });
}

/**
 * ينقل بيانات المشتريات التي رُبطت الآن إلى الحساب: القياسات والجاهزية والترطيب والتذاكر والملف. الجلسات والجولات
 * تبقى على طلبها لأنها من برنامجه. الصفوف مقفولة منذ الربط في المعاملة نفسها.
 */
export async function mergeAccountData(
  tx: ProofTx,
  accountId: string,
  addedIds: readonly string[],
): Promise<void> {
  for (const addedId of addedIds) {
    const [account, added] = [await readData(tx, accountId), await readData(tx, addedId)];
    await moveDailyRows(tx, account, added);
    await moveSupportCases(tx, accountId, added);
    const { profile, surveyCompletedAt, moved } = mergeProfile(account, added);
    await tx.digitalEnrollment.update({
      where: { orderId: accountId },
      data: {
        profile: typeof profile === "string" ? profile : Prisma.DbNull,
        surveyCompletedAt,
        reminderTime: account.reminderTime ?? added.reminderTime,
        profileRevision: { increment: 1 },
      },
    });
    await tx.digitalAuthProof.deleteMany({ where: { orderId: addedId, purpose: "session" } });
    if (!moved) continue;
    await tx.digitalEnrollment.update({
      where: { orderId: addedId },
      data: {
        profile: Prisma.DbNull,
        surveyCompletedAt: null,
        reminderTime: null,
        profileRevision: { increment: 1 },
      },
    });
  }
}
