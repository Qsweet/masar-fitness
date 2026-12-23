import type { Db } from "@masar/db";
import type { PaymentLogger } from "./log";
import type { PaymentProvider } from "./port";

/** ما تحتاجه المزامنة والمطابقة. كله محقون: القاعدة والمزوّد والسجل والساعة، فيُختبر بلا شبكة. */
export interface SyncDeps {
  readonly db: Db;
  readonly provider: PaymentProvider;
  readonly logger: PaymentLogger;
  readonly clock: () => Date;
}

/** ما يحتاجه بدء الدفع أيضًا. */
export interface PaymentDeps extends SyncDeps {
  /** أقل وقت معقول لإكمال الدفع بالدقائق، من الإعداد (`PAYMENTS_MIN_PAYMENT_MINUTES`). */
  readonly minPaymentMinutes: number;
}
