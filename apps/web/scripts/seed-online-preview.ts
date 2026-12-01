import { randomBytes } from "node:crypto";
import { createDb, hashPassword } from "@masar/db";
import { demoProgram } from "../src/features/online/demo-program";
import { onlineBrand } from "../src/i18n/dictionaries/online-brand-ar";

const UNUSABLE_SECRET_BYTES = 32;
const connection = process.env.DATABASE_URL;
const ALLOWED_PREVIEW_DBS = new Set(["/masar_preview", "/masar_dev", "/masar"]);
const ALLOWED_PREVIEW_HOSTS = new Set(["127.0.0.1", "db"]);
if (
  !connection ||
  !ALLOWED_PREVIEW_HOSTS.has(new URL(connection).hostname) ||
  !ALLOWED_PREVIEW_DBS.has(new URL(connection).pathname) ||
  process.env.ONLINE_PREVIEW !== "yes" ||
  process.env.SITE_INDEXABLE === "true"
) {
  throw new Error("This seed is restricted to the isolated preview database");
}
const db = createDb(connection);
try {
  const club = await db.club.findFirstOrThrow({ orderBy: { id: "asc" } });
  const now = new Date();
  await db.$transaction(async (tx) => {
    const slug = "be-strong-preview";
    if (await tx.product.findUnique({ where: { slug } })) return;
    const staff = await tx.staffUser.create({
      data: {
        clubId: club.id,
        email: "reviewer@preview.invalid",
        displayName: "مراجع تجريبي",
        role: "owner",
        passwordHash: await hashPassword(randomBytes(UNUSABLE_SECRET_BYTES).toString("hex")),
      },
    });
    const product = await tx.product.create({
      data: {
        clubId: club.id,
        kind: "digital_program",
        status: "active",
        slug,
        nameAr: onlineBrand.name,
        nameEn: onlineBrand.latinName,
        summaryAr: "برنامج قوة منزلي متدرّج. ابدأ من جلستك الأولى ورتّب جدولك مع مسار.",
        summaryEn: "An at-home strength program.",
      },
    });
    const version = await tx.productVersion.create({
      data: { productId: product.id, validFrom: now, priceMinor: 49_900 },
    });
    await tx.digitalOffer.create({
      data: {
        versionId: version.id,
        approvedById: staff.id,
        approvedAt: now,
        accessDays: 42,
        termsVersion: "preview-1",
        content: demoProgram,
      },
    });
  });
} finally {
  await db.$disconnect();
}
