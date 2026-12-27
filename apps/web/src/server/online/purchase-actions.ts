"use server";

import {
  createOrder,
  findReplayedOrder,
  markOrderPaid,
  type CreatedOrder,
  type CreateOrderInput,
} from "@masar/db";
import { isDigitalEnrollmentActive, parseBuyer, parseCouponCode } from "@masar/domain";
import { startPayment } from "@masar/payments";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import {
  MAX_MOBILE_INPUT_LENGTH,
  MAX_NAME_INPUT_LENGTH,
  MAX_PENDING_ORDERS_PER_CUSTOMER,
} from "@/config/checkout";
import { SIGNED_BEFORE } from "@/features/online/purchase-state";
import { EMAIL_LENGTH_MAX } from "@/features/online/model";
import { allowSubmitForMobile, allowSubmitFromIp, requestIp } from "../checkout/throttle";
import { getDb } from "../db";
import { refreshBeforeStart } from "../payments/bnpl-engine";
import { startBnplPayment } from "../payments/bnpl-start";
import { requestIsMobile } from "../payments/request-device";
import { getPayments } from "../payments/runtime";
import { allowPaymentStart, allowPaymentStartGlobally } from "../payments/throttle";
import { journeyOrigin } from "../public-origin";
import { stampOrderTracking } from "../tracking/stamp-order";
import { enterProgram, purchaseCanEnter, readPurchase, setPurchase } from "./auth";
import { askAgreementAgain, type OnlineCheckoutState } from "./checkout-state";
import { onlineSalesOpen, onlinePreview } from "./config";
import { refreshContractText } from "../contract/refresh";
import { readYallaContract } from "./contract";
import { currentYallaAgreement, yallaAgreementProblem } from "./legal";
import { onlineOffer } from "./offers";
import { resolveQuotedTotal } from "./quoted-total";
import { accountToRenew, saveCheckoutProfile } from "./renewal-account";
import { randomToken } from "./vault";

const STATUS_PATH = "/online/status";
const TERMS_VERSION_MAX = 80;
/** بصمة SHA-256 ست عشرية. */
const LEGAL_VERSION_MAX = 64;
const COUPON_MAX = 32;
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
  /** غيابه مقبول هنا، ويحكم فيه `yallaAgreementProblem` فلا تضيع البيانات المكتوبة */
  agreement: z.literal("yes").optional(),
  /** نسختا الصفحتين كما عُرضتا: للمقارنة بالمنشور وحدها */
  legalTerms: z.string().max(LEGAL_VERSION_MAX).optional(),
  legalReturns: z.string().max(LEGAL_VERSION_MAX).optional(),
  /** توقيع العقد حين يكون منشورًا: يحكم فيه `readYallaContract` */
  signature: z.string().max(MAX_NAME_INPUT_LENGTH).optional(),
  contractConsent: z.literal("yes").optional(),
  contractVersion: z.string().max(LEGAL_VERSION_MAX).optional(),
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
  const optional = (name: string) => form.get(name) ?? undefined;
  const parsed = formSchema.safeParse({
    slug: form.get("slug"),
    version: form.get("version"),
    idem: idem.data,
    amount: form.get("amount"),
    terms: form.get("terms"),
    coupon: typeof form.get("coupon") === "string" ? form.get("coupon") : undefined,
    agreement: optional("agreement"),
    legalTerms: optional("legalTerms"),
    legalReturns: optional("legalReturns"),
    signature: optional("signature"),
    contractConsent: optional("contractConsent"),
    contractVersion: optional("contractVersion"),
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

/**
 * الطلب بموافقته وتوقيعه، أو سبب طلبهما من جديد بلا كتابة. نموذج أنشأ طلبه من قبل (المفتاح والبيانات نفسها)
 * يعود إلى طلبه القائم وموافقته وتوقيعه كما خُتما، ولو تغيّر النص بعده، ما لم يكتب توقيعًا آخر والطلب لم يُدفع
 * ولا يُدفع الآن.
 */
async function placeAgreedOrder(
  data: z.infer<typeof formSchema>,
  input: Omit<CreateOrderInput, "agreement" | "contract">,
) {
  const [versions, contract] = await Promise.all([
    currentYallaAgreement(),
    readYallaContract(data),
  ]);
  const { legalTerms, legalReturns } = data;
  const problem = yallaAgreementProblem(
    {
      accepted: data.agreement === "yes",
      termsVersion: legalTerms,
      returnsVersion: legalReturns,
    },
    versions,
  );
  if (problem !== null || Object.keys(contract.errors).length > 0) {
    const order = await findReplayedOrder(getDb(), input, data.signature);
    return order === null
      ? { ok: false as const, versions, problem, contractErrors: contract.errors }
      : { ok: true as const, order };
  }
  const agreement = versions === null ? {} : { agreement: versions };
  const result = await createOrder(getDb(), {
    ...input,
    ...agreement,
    ...(contract.signed === null ? {} : { contract: contract.signed }),
  });
  if (!result.ok) redirect("/online?notice=conflict");
  return { ok: true as const, order: result.value };
}

/** عاد النموذج بتوقيع آخر والطلب مدفوع أو يُدفع الآن: حالته كما هي، بلا طلب ثانٍ (القرار 183). */
async function showSignedBefore(order: CreatedOrder): Promise<void> {
  if (order.firstSignatureKept) {
    await setPurchase(order.publicToken);
    redirect(`/online/payment?notice=${SIGNED_BEFORE}`);
  }
}

export async function buyOnline(
  _previous: OnlineCheckoutState,
  form: FormData,
): Promise<OnlineCheckoutState> {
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
  const email = data.email.toLowerCase();
  const accountId = await accountToRenew(email);
  const quotedTotalMinor = await resolveQuotedTotal(
    data.slug,
    data.amount,
    parsedCoupon.value,
    now,
  );
  if (quotedTotalMinor === null) redirect("/online?notice=conflict");
  const placed = await placeAgreedOrder(data, {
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
    digital: {
      versionId: data.version,
      email,
      termsVersion: data.terms,
      accountOrderId: accountId,
    },
  });
  if (!placed.ok) {
    refreshContractText(placed.contractErrors.contract);
    return askAgreementAgain(form, placed);
  }
  await showSignedBefore(placed.order);
  // وسم طلب يلا ستارت ببيانات الإسناد والموافقة لضمان وصوله الكامل إلى CAPI (Meta/Snap/TikTok/OpenAI/GA4)
  await stampOrderTracking(
    placed.order.orderId,
    `/online/program/${data.slug}`,
    await journeyOrigin(),
  );
  await saveCheckoutProfile(placed.order.orderId, accountId, form);
  await setPurchase(placed.order.publicToken);
  redirect("/online/payment");
}

async function redirectIfOnlineBnpl(
  form: FormData | undefined,
  orderId: string,
  origin: string,
): Promise<void> {
  const method = form?.get("method");
  if (method !== "tabby" && method !== "tamara") return;
  const bnpl = await startBnplPayment({
    orderId,
    provider: method,
    locale: "ar",
    returnUrl: `${origin}${STATUS_PATH}`,
    cancelUrl: `${origin}/online/payment`,
    isMobile: await requestIsMobile(),
  });
  if (bnpl.ok) redirect(bnpl.url);
  if (bnpl.blocked === "order_changed") redirect("/online/status");
  redirect(`/online/status?notice=${bnpl.blocked ?? "failed"}`);
}

/** وجهة العميل بعد بدء البطاقة: صفحة المزوّد، أو حالة الطلب بتنبيه إن حجبتها جلسة أخرى مفتوحة. */
function onlineStartTarget(started: Awaited<ReturnType<typeof startPayment>>): string {
  if (started.ok) {
    return started.value.kind === "redirect" ? started.value.url : "/online/status";
  }
  return started.error.reason === "payment.attempt_in_progress"
    ? "/online/status?notice=session_open"
    : "/online/status";
}

export async function startOnlinePayment(form?: FormData): Promise<void> {
  const ip = await requestIp();
  const blocked =
    !onlineSalesOpen() || onlinePreview() || !allowPaymentStart(ip) || !allowPaymentStartGlobally();
  if (blocked) notFound();
  const purchase = await readPurchase();
  if (!purchase) notFound();
  // المضيف الذي قرأ كوكي الشراء للتو: العودة إلى غيره لا تجدها
  const origin = await journeyOrigin();
  const status = `${origin}${STATUS_PATH}`;
  await redirectIfOnlineBnpl(form, purchase.orderId, origin);
  const payment = getPayments();
  if (!payment) notFound();
  await refreshBeforeStart(purchase.orderId, payment.deps.provider.id);
  const started = await startPayment(payment.deps, {
    orderId: purchase.orderId,
    describe: (reference) => reference,
    successUrl: status,
    backUrl: status,
  });
  redirect(onlineStartTarget(started));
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
    withoutReceipt: true,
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
    !(await purchaseCanEnter()) ||
    !isDigitalEnrollmentActive(purchase.access)
  ) {
    notFound();
  }
  redirect(await enterProgram(purchase.orderId));
}
