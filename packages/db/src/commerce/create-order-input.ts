import type {
  Buyer,
  CouponCode,
  PurchaseAgreement,
  RequestLocale,
  SignedContract,
} from "@masar/domain";
import type { InstallmentRequest } from "../installments/write-plan";
import type { DigitalCheckout } from "./digital";

export interface CreateOrderInput {
  readonly planSlug: string;
  readonly addonSlugs: readonly string[];
  readonly couponCode: CouponCode | null;
  readonly buyer: Buyer;
  /** بريد مشتري النادي موحَّدًا بحروف صغيرة. بريد البرنامج الرقمي في `digital`. */
  readonly customerEmail?: string;
  readonly locale: RequestLocale;
  /** UUID يولّده النموذج عند العرض؛ الضغطتان بالمفتاح نفسه طلب واحد. */
  readonly idempotencyKey: string;
  /** 32 بايت عشوائي base64url يولّده المستدعي. */
  readonly publicToken: string;
  /** الإجمالي الذي رآه العميل؛ أي فرق ⇒ `cart.price_changed` بلا كتابة. */
  readonly quotedTotalMinor: number;
  readonly digital?: DigitalCheckout;
  /** الموافقة على الصفحتين القانونيتين (للنادي أو ليلا ستارت) حين كانت مطلوبة؛ غيابها يُحفظ NULL. خارج البصمة: الإعادة ترجع الطلب الأول. */
  readonly agreement?: PurchaseAgreement;
  /** العقد الموقّع حين كان منشورًا (القرار 183). خارج البصمة مثل الموافقة، لكن إعادةً باسم موقّع آخر لها حكمها (`replayStored`). */
  readonly contract?: SignedContract;
  /** مفتاح طلب سابق رُفضت إعادته باسم موقّع آخر، وهذا الطلب بديله: يُعاد فحصه تحت قفله قبل الإنشاء. */
  readonly correctsKey?: string;
  readonly membershipOnly?: boolean;
  /** مسار الخدمات وحده يمرّره (القرار 173)؛ بدونه طلب الخدمة `cart.product_unavailable`. */
  readonly allowService?: boolean;
  /**
   * العميل الذي أثبت جواله بجلسة حسابه. التذكرة تُرفض لصاحب اشتراك حي حين يكون هو صاحب الطلب (القرار
   * 174)؛ وبلا جلسة لا يُفحص شيء، فالجوال المكتوب وحده لا يكشف هل لصاحبه اشتراك.
   */
  readonly verifiedCustomerId?: string;
  /** اختار التقسيط المباشر (القرار 220): دفعة أولى الآن والباقي بجدوله. */
  readonly installments?: InstallmentRequest;
  readonly maxPendingOrders: number;
  readonly now: Date;
}
