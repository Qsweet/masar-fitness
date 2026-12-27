import {
  bookServiceSlot,
  parseCoachArgs,
  runCoachImport,
  type Db,
  type PlannedCoach,
} from "@masar/db";
import {
  TEST_OPEN_HOURS,
  TEST_STAFF_ACTOR,
  unwrap,
  type PaidService,
} from "@masar/db/test-support";

/** أربعة مدربين بورديات تسع ساعات يدخلهم الأمر نفسه (القرار 189). الأسماء مصطنعة. */
export const COACH_LINES = [
  "مدرب ألف|Coach Alpha|08:00-17:00",
  "مدرب باء|Coach Beta|16:00-01:00",
  "مدرب جيم|Coach Gamma|13:00-22:00",
  "مدرب دال|Coach Delta|15:00-00:00",
];

export async function importCoaches(
  db: Db,
  clubId: string,
  staffEmail: string,
): Promise<readonly PlannedCoach[]> {
  const input = { coaches: COACH_LINES, category: "personal-training", daysOff: "fri" };
  const args = parseCoachArgs(input);
  if (!args.ok) {
    throw new Error(args.errors.join("\n"));
  }
  const { slug: clubSlug } = await db.club.findUniqueOrThrow({ where: { id: clubId } });
  const now = new Date();
  const run = { apply: true, servicesEnabled: true, clubSlug, staffEmail, args: args.value, now };
  return unwrap(await runCoachImport(db, run)).coaches;
}

/** يحجز لكل صاحب باقة موعدًا في اليوم الأول الكامل، كل واحد بعد الآخر. يرجع مواعيدهم. */
export async function bookEach(
  db: Db,
  clubId: string,
  owners: readonly PaidService[],
  from: Date,
): Promise<string[]> {
  const slots = await db.serviceSlot.findMany({
    where: { clubId, status: "open", bookedCount: 0, auto: true, startsAt: { gte: from } },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: owners.length * STEP,
  });
  const booked: string[] = [];
  for (const [index, { entitlementId }] of owners.entries()) {
    const slotId = slots[index * STEP]?.id ?? "";
    const by = { kind: "staff", actor: TEST_STAFF_ACTOR } as const;
    const facilityHours = TEST_OPEN_HOURS;
    const input = { clubId, entitlementId, slotId, by, facilityHours, now: new Date() };
    unwrap(await bookServiceSlot(db, input));
    booked.push(slotId);
  }
  return booked;
}

const STEP = 5;
