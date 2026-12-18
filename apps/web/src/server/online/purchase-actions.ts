"use server";

import { createOrder, markOrderPaid, quoteCart } from "@masar/db";
import {
  isDigitalEnrollmentActive,
  parseAgeBracket,
  parseBuyer,
  parseCouponCode,
  parseDailyActivity,
  parseFemaleStage,
  parseOnlineGender,
  parseOnlineGoalId,
  type CouponCode,
} from "@masar/domain";
import { startPayment } from "@masar/payments";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import {
  MAX_MOBILE_INPUT_LENGTH,
  MAX_NAME_INPUT_LENGTH,
  MAX_PENDING_ORDERS_PER_CUSTOMER,
} from "@/config/checkout";
import { EMAIL_LENGTH_MAX } from "@/features/online/model";
import { allowSubmitForMobile, allowSubmitFromIp, requestIp } from "../checkout/throttle";
import { getDb } from "../db";
import { getEnv } from "../env";
import { startBnplPayment } from "../payments/bnpl-runtime";
import { getPayments } from "../payments/runtime";
import { allowPaymentStart, allowPaymentStartGlobally } from "../payments/throttle";
import { stampOrderTracking } from "../tracking/stamp-order";
import { readPurchase, setPreviewSession, setPurchase } from "./auth";
import { onlineSalesOpen, onlinePreview } from "./config";
import { onlineOffer } from "./offers";
import { protect, randomToken } from "./vault";

const TERMS_VERSION_MAX = 80;
const COUPON_MAX = 32;
/** الحد الأدنى لفاتورة Moyasar (1 ريال = 100 هللة). */
const MIN_ONLINE_TOTAL_MINOR = 100;
const PREVIEW_PHONE_MIN = 10_000_000;
const PREVIEW_PHONE_RANGE = 90_000_000;
const UUID_FIRST_GROUP_LENGTH = 8;
const HEX = 16;
const formSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,80}$/u),
  version: z.uuid(),
  idem: z.uuid(),
  amount: z
    .string()
    .regex(/^\d{1,10}$/u)
    .transform(Number),
  terms: z.string().min(1).max(TERMS_VERSION_MAX),
  email: z.email().max(EMAIL_LENGTH_MAX),
  name: z.string().max(MAX_NAME_INPUT_LENGTH),
  mobile: z.string().max(MAX_MOBILE_INPUT_LENGTH),
  coupon: z.string().trim().max(COUPON_MAX).optional(),
  agreement: z.literal("yes"),
  adult: z.literal("yes"),
});

function purchaseForm(form: FormData) {
  const idem = z.uuid().safeParse(form.get("idem"));
  if (!idem.success) redirect("/online?notice=unavailable");
  const suffix =
    PREVIEW_PHONE_MIN +
    (Number.parseInt(idem.data.slice(0, UUID_FIRST_GROUP_LENGTH), HEX) % PREVIEW_PHONE_RANGE);
  const contact = onlinePreview()
    ? {
        email: `${idem.data}@preview.invalid`,
        name: "مشترك تجريبي",
        mobile: `05${String(suffix)}`,
        adult: "yes",
      }
    : {
        email: form.get("email"),
        name: form.get("name"),
        mobile: form.get("mobile"),
        adult: form.get("adult"),
      };
  const parsed = formSchema.safeParse({
    slug: form.get("slug"),
    version: form.get("version"),
    idem: idem.data,
    amount: form.get("amount"),
    terms: form.get("terms"),
    coupon: typeof form.get("coupon") === "string" ? form.get("coupon") : undefined,
    agreement: form.get("agreement"),
    ...contact,
  });
  if (!parsed.success) redirect("/online?notice=unavailable");
  return parsed.data;
}

async function quoteStillApplies(data: z.infer<typeof formSchema>) {
  const offer = await onlineOffer(data.slug);
  return (
    offer?.versionId === data.version &&
    offer.termsVersion === data.terms &&
    offer.quote.total.amountMinor === data.amount
  );
}

async function resolveQuotedTotal(
  slug: string,
  baseAmount: number,
  couponCode: CouponCode | null,
  now: Date,
): Promise<number | null> {
  if (couponCode === null) {
    return baseAmount >= MIN_ONLINE_TOTAL_MINOR ? baseAmount : null;
  }
  const quoted = await quoteCart(getDb(), { planSlug: slug, addonSlugs: [], couponCode }, now);
  if (!quoted.ok || quoted.value.blockers.length > 0) return null;
  const total = quoted.value.total.amountMinor;
  return total >= MIN_ONLINE_TOTAL_MINOR ? total : null;
}

function strField(form: FormData, key: string): string {
  const val = form.get(key);
  return typeof val === "string" ? val : "";
}

const MIN_SEED_WEIGHT = 30;
const MAX_SEED_WEIGHT = 250;
const MIN_SEED_DAYS = 2;
const MAX_SEED_DAYS = 7;

async function seedCheckoutProfile(orderId: string, form: FormData): Promise<void> {
  const rawGender = strField(form, "gender");
  if (rawGender !== "male" && rawGender !== "female") return;
  const gender = parseOnlineGender(rawGender);
  const rawWeight = Number(strField(form, "weight"));
  const rawDays = Number(strField(form, "days"));
  const seedProfile = {
    gender,
    ageBracket: parseAgeBracket(strField(form, "age")),
    dailyActivity: parseDailyActivity(strField(form, "activity")),
    femaleStage: gender === "female" ? parseFemaleStage(strField(form, "stage")) : "standard",
    goalId: parseOnlineGoalId(strField(form, "goal")),
    ...(Number.isFinite(rawWeight) && rawWeight >= MIN_SEED_WEIGHT && rawWeight <= MAX_SEED_WEIGHT
      ? { initialWeightKg: Math.round(rawWeight) }
      : {}),
    ...(Number.isFinite(rawDays) && rawDays >= MIN_SEED_DAYS && rawDays <= MAX_SEED_DAYS
      ? { daysPerWeek: Math.round(rawDays) }
      : {}),
  };
  await getDb().digitalEnrollment.update({
    where: { orderId },
    data: { profile: protect(seedProfile, `profile:${orderId}`) },
  });
}

export async function buyOnline(form: FormData): Promise<void> {
  if (!onlineSalesOpen()) notFound();
  if (!allowSubmitFromIp(await requestIp())) redirect("/online?notice=unavailable");
  const data = purchaseForm(form);
  if (!(await quoteStillApplies(data))) redirect("/online?notice=conflict");
  const buyer = parseBuyer({ name: data.name, mobile: data.mobile });
  if (!buyer.ok || !allowSubmitForMobile(buyer.value.mobile))
    redirect("/online?notice=unavailable");
  const parsedCoupon = parseCouponCode(data.coupon ?? "");
  if (!parsedCoupon.ok) redirect("/online?notice=unavailable");
  const now = new Date();
  const quotedTotalMinor = await resolveQuotedTotal(
    data.slug,
    data.amount,
    parsedCoupon.value,
    now,
  );
  if (quotedTotalMinor === null) redirect("/online?notice=conflict");
  const result = await createOrder(getDb(), {
    planSlug: data.slug,
    addonSlugs: [],
    couponCode: parsedCoupon.value,
    locale: "ar",
    buyer: buyer.value,
    quotedTotalMinor,
    idempotencyKey: data.idem,
    publicToken: randomToken(),
    maxPendingOrders: MAX_PENDING_ORDERS_PER_CUSTOMER,
    now,
    digital: { versionId: data.version, email: data.email.toLowerCase(), termsVersion: data.terms },
  });
  if (!result.ok) redirect("/online?notice=conflict");
  // وسم طلب يلا ستارت ببيانات الإسناد والموافقة لضمان وصوله الكامل إلى CAPI (Meta/Snap/TikTok/OpenAI/GA4)
  await stampOrderTracking(result.value.orderId, `/online/program/${data.slug}`);
  await seedCheckoutProfile(result.value.orderId, form);
  await setPurchase(result.value.publicToken);
  redirect("/online/payment");
}

async function redirectIfOnlineBnpl(
  form: FormData | undefined,
  orderId: string,
  statusUrl: string,
): Promise<void> {
  const method = form?.get("method");
  if (method !== "tabby" && method !== "tamara") return;
  const bnpl = await startBnplPayment({
    orderId,
    provider: method,
    locale: "ar",
    returnUrl: statusUrl,
    cancelUrl: `${getEnv().SITE_URL}/online/payment`,
  });
  if (bnpl.ok) redirect(bnpl.url);
  redirect("/online/status?notice=failed");
}

export async function startOnlinePayment(form?: FormData): Promise<void> {
  const ip = await requestIp();
  const blocked =
    !onlineSalesOpen() || onlinePreview() || !allowPaymentStart(ip) || !allowPaymentStartGlobally();
  if (blocked) notFound();
  const purchase = await readPurchase();
  if (!purchase) notFound();
  const status = `${getEnv().SITE_URL}/online/status`;
  await redirectIfOnlineBnpl(form, purchase.orderId, status);
  const payment = getPayments();
  if (!payment) notFound();
  const started = await startPayment(payment.deps, {
    orderId: purchase.orderId,
    describe: (reference) => reference,
    successUrl: status,
    backUrl: status,
  });
  if (started.ok && started.value.kind === "redirect") redirect(started.value.url);
  redirect("/online/status");
}

export async function settlePreview(form: FormData): Promise<void> {
  if (!onlinePreview() || !allowSubmitFromIp(await requestIp())) notFound();
  const purchase = await readPurchase();
  if (!purchase?.email.endsWith("@preview.invalid")) notFound();
  if (form.get("outcome") !== "paid") redirect("/online/status?notice=failed");
  const result = await markOrderPaid(getDb(), {
    orderId: purchase.orderId,
    now: new Date(),
    actor: "provider",
    payment: {
      provider: "preview",
      providerPaymentId: purchase.orderId,
      amountMinor: purchase.order.totalMinor,
      currency: purchase.order.currency,
    },
  });
  if (!result.ok) redirect("/online/status?notice=failed");
  redirect("/online/status");
}

export async function enterPreview(): Promise<void> {
  if (!onlinePreview()) notFound();
  const purchase = await readPurchase();
  if (
    !purchase?.email.endsWith("@preview.invalid") ||
    !isDigitalEnrollmentActive({
      grantedAt: purchase.grantedAt,
      expiresAt: purchase.expiresAt,
      orderStatus: purchase.order.status,
    })
  ) {
    notFound();
  }
  await setPreviewSession(purchase.orderId);
  redirect("/online/today");
}
