import "server-only";
import { Prisma } from "@masar/db";
import {
  parseAgeBracket,
  parseDailyActivity,
  parseFemaleStage,
  parseOnlineGender,
  parseOnlineGoalId,
} from "@masar/domain";
import { getDb } from "../db";
import { protect } from "./vault";

function strField(form: FormData, key: string): string {
  const val = form.get(key);
  return typeof val === "string" ? val : "";
}

const MIN_SEED_WEIGHT = 30;
const MAX_SEED_WEIGHT = 250;
const MIN_SEED_DAYS = 2;
const MAX_SEED_DAYS = 7;

/** ما اختاره المشتري فقط. الغائب يبقى غائبًا ليُسأل عنه، ولا يُزرع افتراضي (القرار 145). */
function chosenInputs(form: FormData) {
  const ageBracket = parseAgeBracket(strField(form, "age"));
  const dailyActivity = parseDailyActivity(strField(form, "activity"));
  const goalId = parseOnlineGoalId(strField(form, "goal"));
  return {
    ...(ageBracket ? { ageBracket } : {}),
    ...(dailyActivity ? { dailyActivity } : {}),
    ...(goalId ? { goalId } : {}),
  };
}

export async function seedCheckoutProfile(orderId: string, form: FormData): Promise<void> {
  const rawGender = strField(form, "gender");
  if (rawGender !== "male" && rawGender !== "female") return;
  const gender = parseOnlineGender(rawGender);
  const rawWeight = Number(strField(form, "weight"));
  const rawDays = Number(strField(form, "days"));
  const seedProfile = {
    gender,
    ...chosenInputs(form),
    femaleStage: gender === "female" ? parseFemaleStage(strField(form, "stage")) : "standard",
    ...(Number.isFinite(rawWeight) && rawWeight >= MIN_SEED_WEIGHT && rawWeight <= MAX_SEED_WEIGHT
      ? { initialWeightKg: Math.round(rawWeight) }
      : {}),
    ...(Number.isFinite(rawDays) && rawDays >= MIN_SEED_DAYS && rawDays <= MAX_SEED_DAYS
      ? { daysPerWeek: Math.round(rawDays) }
      : {}),
  };
  // قد تعيد عملية الشراء طلبًا سابقًا. نهيئ الملف الفارغ فقط قبل المنح في كتابة مشروطة واحدة.
  await getDb().digitalEnrollment.updateMany({
    where: { orderId, grantedAt: null, profileRevision: 0, profile: { equals: Prisma.DbNull } },
    data: { profile: protect(seedProfile, `profile:${orderId}`) },
  });
}
