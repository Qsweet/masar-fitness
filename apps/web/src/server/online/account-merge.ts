import "server-only";
import { Prisma } from "@masar/db";
import { logger } from "../logger";
import { eraseMemberData } from "./account-erase";
import { LAST_PROOF, type ProofTx } from "./email-proof";
import { stricterHealth } from "./health-merge";
import { hasSurveyConsent, openProfile, readMemberProfile } from "./profile-reader";
import { protect, reveal, revealText, sealText, supportCasePurpose } from "./vault";

const ACCOUNT_DATA = {
  orderId: true,
  grantedAt: true,
  proofs: LAST_PROOF,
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

/** ملف وحالته من صف واحد: اشتراك، أو تجربة مجانية بمعرّفها (القرار 184). */
type ProfileRow = Pick<AccountData, "orderId" | "surveyCompletedAt"> & {
  readonly profile: unknown;
};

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
 * وحساب لم يُجب شيئًا بعد (نموذج الشراء يزرع ملفه دائمًا) يأخذ إجابات المضاف، وما اختاره عند الشراء يبقى.
 */
export function mergeProfile(account: ProfileRow, added: ProfileRow): MergedProfile {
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
  const base = hasSurveyConsent(own.answers) ? current : { ...incoming, ...current };
  return { profile: seal({ ...base, ...health }), surveyCompletedAt: null, moved: true };
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null;
}

async function readData(tx: ProofTx, orderId: string): Promise<AccountData> {
  return tx.digitalEnrollment.findUniqueOrThrow({ where: { orderId }, select: ACCOUNT_DATA });
}

/** هل في الشراء ما يمس السلامة؟ ملف لا يُقرأ يُعد كذلك. */
function mayBlockTraining({ orderId, profile, surveyCompletedAt }: AccountData): boolean {
  if (profile === null) return false;
  if (surveyCompletedAt !== null || !isRecord(openProfile(orderId, profile))) return true;
  return saysHealth(readMemberProfile(orderId, profile));
}

/**
 * ملف الحساب بلا إجابتي السلامة والحمل السليمتين، فيُسأل عنهما من جديد: مسح وقت الإكمال وحده يفتح البوابة
 * باعتماد الإجابات القديمة. لا شيء هنا من ملف الشراء المضاف. ملف غائب أو لا يُقرأ يبقى كما هو.
 */
function askedAgain({ orderId, profile }: AccountData): { readonly profile?: string } {
  const stored = profile === null ? null : openProfile(orderId, profile);
  if (!isRecord(stored)) return {};
  const { answers, meta } = readMemberProfile(orderId, profile);
  const health = stricterHealth(
    { answers, femaleStage: meta.femaleStage },
    { answers: {}, femaleStage: undefined },
  );
  return { profile: protect({ ...stored, ...health }, `profile:${orderId}`) };
}

/**
 * شراء لم يُفتح من البريد قط: ما فيه كتبه حامل كوكيه، وقد يكون غير صاحب البريد. لا يُنقل منه شيء ولا يُعرض: ملفه
 * وقياساته وتذاكره تبقى على صفه الذي لا تقرؤه شاشة مشترك، ويشملها حذف الملف. وجلسات تمرينه وجولاته تُحذف، لأن
 * الحساب يعرض برنامج هذا الطلب. ويُعاد استبيان السلامة إن سبق الشراءُ الحساب أو كان فيه ما يمس السلامة،
 * بسؤالي السلامة والحمل من جديد.
 */
async function joinUnproven(tx: ProofTx, account: AccountData, added: AccountData): Promise<void> {
  const where = { orderId: added.orderId };
  await tx.digitalWorkoutSet.deleteMany({ where });
  await tx.digitalActivity.deleteMany({ where });
  const older = (added.grantedAt ?? 0) < (account.grantedAt ?? 0);
  if (!older && !mayBlockTraining(added)) return;
  await tx.digitalEnrollment.update({
    where: { orderId: account.orderId },
    data: { ...askedAgain(account), surveyCompletedAt: null, profileRevision: { increment: 1 } },
  });
}

/** شراء فتحه صاحب البريد برابط وصله: بياناته له، فتنتقل إلى الحساب ويُعاد ختمها به. */
async function joinProven(tx: ProofTx, account: AccountData, added: AccountData): Promise<void> {
  await moveDailyRows(tx, account, added);
  await moveSupportCases(tx, account.orderId, added);
  const { profile, surveyCompletedAt, moved } = mergeProfile(account, added);
  await tx.digitalEnrollment.update({
    where: { orderId: account.orderId },
    data: {
      profile: typeof profile === "string" ? profile : Prisma.DbNull,
      surveyCompletedAt,
      reminderTime: account.reminderTime ?? added.reminderTime,
      profileRevision: { increment: 1 },
    },
  });
  if (!moved) return;
  await tx.digitalEnrollment.update({
    where: { orderId: added.orderId },
    data: {
      profile: Prisma.DbNull,
      surveyCompletedAt: null,
      reminderTime: null,
      profileRevision: { increment: 1 },
    },
  });
}

/**
 * بيانات المشتريات التي رُبطت الآن. الصفوف مقفولة منذ الربط في المعاملة نفسها، والرابط الذي فتح الشراء لم يُستهلك
 * بعد، فلا يُعد إثباتًا لما كُتب قبله. وحساب لم يُثبت بريده قبل الجمع يبدأ نظيفًا: كاتب ما فيه غير معروف.
 */
export async function mergeAccountData(
  tx: ProofTx,
  accountId: string,
  addedIds: readonly string[],
): Promise<void> {
  if ((await readData(tx, accountId)).proofs.length === 0) await eraseMemberData(tx, [accountId]);
  for (const addedId of addedIds) {
    const [account, added] = [await readData(tx, accountId), await readData(tx, addedId)];
    await (added.proofs.length > 0 ? joinProven : joinUnproven)(tx, account, added);
    await tx.digitalAuthProof.deleteMany({ where: { orderId: addedId, purpose: "session" } });
  }
}
