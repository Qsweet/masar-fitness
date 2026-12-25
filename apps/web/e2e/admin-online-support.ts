import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createOrder, markOrderPaid, type Db } from "@masar/db";
import {
  createApprovedDigitalProgram,
  orderInput,
  testBuyer,
  unwrap,
  type ApprovedDigitalProgram,
} from "@masar/db/test-support";
import { ONLINE_E2E_DATA_KEY } from "./admin-env";
import { randomE164 } from "./admin-sales-support";
import { TEXT, type Club } from "./admin-support";

/**
 * عدّة صفحات يلا ستارت في اللوحة: برنامج معتمد واشتراك مدفوع بطبقة الطلبات نفسها، وسؤال مشترك وقراءة
 * قوام مختومان بصيغة خزنة الخادم (AES-256-GCM: IV ثم الوسم ثم النص، والغرض بيانات موثَّقة) وبمفتاح
 * الاختبار الذي يعمل به خادم اللوحة (`ONLINE_E2E_DATA_KEY`). الخزنة نفسها `server-only` فلا تُستورد هنا.
 */
export const ONLINE = TEXT.online;
export const PROGRAM_PRICE = 49_900;
/** اسم المنتج الذي تنشئه `createDigitalProgram`. */
export const PROGRAM_NAME = "منتج اختبار";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = IV_BYTES + TAG_BYTES;
const SEALED_TEXT_PREFIX = "enc:v1:";
const KEY = Buffer.from(ONLINE_E2E_DATA_KEY, "hex");

function seal(value: unknown, purpose: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", KEY, iv);
  cipher.setAAD(Buffer.from(purpose));
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

function open(sealed: string, purpose: string): unknown {
  const data = Buffer.from(sealed, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", KEY, data.subarray(0, IV_BYTES));
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(data.subarray(IV_BYTES, HEADER_BYTES));
  const plain = Buffer.concat([decipher.update(data.subarray(HEADER_BYTES)), decipher.final()]);
  return JSON.parse(plain.toString("utf8"));
}

const casePurpose = (orderId: string): string => `digital_support_case:${orderId}`;
const profilePurpose = (orderId: string): string => `profile:${orderId}`;

export interface SeededEnrollment {
  readonly orderId: string;
  readonly email: string;
}

export function seedProgram(db: Db, club: Club): Promise<ApprovedDigitalProgram> {
  return createApprovedDigitalProgram(db, club.id, PROGRAM_PRICE);
}

/** اشتراك فعّال: طلب رقمي مدفوع عبر مسار التسوية نفسه. */
export async function seedEnrollment(
  db: Db,
  offer: ApprovedDigitalProgram,
  email: string,
): Promise<SeededEnrollment> {
  const now = new Date();
  const input = orderInput(offer.program.slug, PROGRAM_PRICE, {
    buyer: testBuyer(randomE164()),
    digital: { ...offer.checkout, email },
    now,
  });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = {
    provider: "test_pay",
    providerPaymentId: `e2e-${orderId}`,
    amountMinor: PROGRAM_PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now }));
  return { orderId, email };
}

/** كما يقنّعه الخادم: أول حرفين ثم النطاق. */
export function maskedEmail(email: string): string {
  const at = email.indexOf("@");
  return `${email.slice(0, 2)}***${email.slice(at)}`;
}

/** سؤال مشترك مفتوح، مختومًا كما تكتبه صفحة المشترك. يرجع معرّف الاستفسار. */
export async function seedCase(
  db: Db,
  enrollment: SeededEnrollment,
  question: string,
): Promise<string> {
  const sealed = `${SEALED_TEXT_PREFIX}${seal(question, casePurpose(enrollment.orderId))}`;
  const row = await db.digitalSupportCase.create({
    data: { orderId: enrollment.orderId, question: sealed },
  });
  return row.id;
}

/** الرد كما خزّنه الخادم مفكوكًا، أو null إن لم يُكتب أو لم يُختم بصيغة الخزنة. */
export async function storedAnswer(db: Db, caseId: string): Promise<string | null> {
  const row = await db.digitalSupportCase.findUniqueOrThrow({ where: { id: caseId } });
  if (row.answer?.startsWith(SEALED_TEXT_PREFIX) !== true) {
    return null;
  }
  const plain = open(row.answer.slice(SEALED_TEXT_PREFIX.length), casePurpose(row.orderId));
  return typeof plain === "string" ? plain : null;
}

export const SCAN = {
  baselineScore: 62,
  latestScore: 71,
  ratio: 1.4,
  priority: "استقامة الكتفين",
  exercise: "القرفصاء",
  formScore: 80,
  reps: 12,
  speedDropPct: 10,
  /** حقل آخر في الملف نفسه: حفظ التوجيه لا يمحوه. */
  goal: "strength",
} as const;

function bodyScan(overallScore: number) {
  return {
    overallScore,
    postureGradeAr: "جيد",
    shoulderToHipRatio: SCAN.ratio,
    topPriorityAr: SCAN.priority,
    capturedAtIso: new Date().toISOString(),
  };
}

/** ملف مشترك مختوم فيه قراءتا قوام وتحليل تمرين وهدف، برقم مراجعة 1. */
export async function seedScan(db: Db, enrollment: SeededEnrollment): Promise<void> {
  const profile = {
    gender: "male",
    goalId: SCAN.goal,
    bodyScanBaseline: bodyScan(SCAN.baselineScore),
    bodyScanLatest: bodyScan(SCAN.latestScore),
    lastFormScan: {
      exerciseNameAr: SCAN.exercise,
      averageScore: SCAN.formScore,
      totalReps: SCAN.reps,
      peakSpeedDropPct: SCAN.speedDropPct,
      capturedAtIso: new Date().toISOString(),
    },
  };
  await db.digitalEnrollment.update({
    where: { orderId: enrollment.orderId },
    data: { profile: seal(profile, profilePurpose(enrollment.orderId)), profileRevision: 1 },
  });
}

/** ملف المشترك كما خزّنه الخادم مفكوكًا. */
export async function storedProfile(db: Db, orderId: string): Promise<Record<string, unknown>> {
  const row = await db.digitalEnrollment.findUniqueOrThrow({ where: { orderId } });
  if (typeof row.profile !== "string") {
    throw new Error("ملف المشترك ليس نصًا مختومًا");
  }
  const plain = open(row.profile, profilePurpose(orderId));
  if (typeof plain !== "object" || plain === null) {
    throw new Error("ملف المشترك ليس كائنًا");
  }
  return { ...plain };
}
