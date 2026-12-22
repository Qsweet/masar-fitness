/**
 * حذف نظيف 100% لجميع بيانات التقييم المؤقتة المضافة عبر `seed:eval` قبل التشغيل الرسمي.
 * لا يمسّ أي عملاء حقيقيين، أو طلبات حقيقية، أو موظفين، أو باقات النادي.
 */
import { createDb } from "../src/client";
import type { Prisma } from "../src/generated/prisma/client";
import { EVAL_PARTNER_SLUG_PREFIX, EVAL_PHONE_PREFIX } from "./eval-fixtures";

async function cleanEvalWallets(
  tx: Prisma.TransactionClient,
  customerIds: readonly string[],
): Promise<void> {
  const evalWallets = await tx.walletAccount.findMany({
    where: { customerId: { in: [...customerIds] } },
    select: { id: true },
  });
  const walletIds = evalWallets.map((w) => w.id);
  if (walletIds.length === 0) return;
  await tx.$executeRawUnsafe(
    "ALTER TABLE wallet_ledger_entries DISABLE TRIGGER wallet_ledger_forbid_mutation",
  );
  await tx.$executeRawUnsafe(
    "ALTER TABLE wallet_accounts DISABLE TRIGGER wallet_accounts_forbid_delete",
  );
  try {
    await tx.walletTopup.deleteMany({ where: { walletId: { in: walletIds } } });
    await tx.walletLedgerEntry.deleteMany({ where: { walletId: { in: walletIds } } });
    await tx.walletAccount.deleteMany({ where: { id: { in: walletIds } } });
  } finally {
    await tx.$executeRawUnsafe(
      "ALTER TABLE wallet_accounts ENABLE TRIGGER wallet_accounts_forbid_delete",
    );
    await tx.$executeRawUnsafe(
      "ALTER TABLE wallet_ledger_entries ENABLE TRIGGER wallet_ledger_forbid_mutation",
    );
  }
}

async function cleanEvalCustomers(
  tx: Prisma.TransactionClient,
  customerIds: readonly string[],
): Promise<void> {
  if (customerIds.length === 0) return;
  await cleanEvalWallets(tx, customerIds);
  const evalOrders = await tx.order.findMany({
    where: { customerId: { in: [...customerIds] } },
    select: { id: true },
  });
  const orderIds = evalOrders.map((o) => o.id);
  await tx.membership.deleteMany({ where: { customerId: { in: [...customerIds] } } });
  await tx.paymentAttempt.deleteMany({ where: { orderId: { in: orderIds } } });
  await tx.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
  await tx.order.deleteMany({ where: { id: { in: orderIds } } });
  await tx.customer.deleteMany({ where: { id: { in: [...customerIds] } } });
}

async function main() {
  if (process.env.SITE_INDEXABLE === "true") {
    throw new Error("Refusing to run clean-eval on an indexable production site.");
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required.");
  const db = createDb(url);
  try {
    const summary = await db.$transaction(async (tx) => {
      const partnerIds = (
        await tx.partner.findMany({
          where: { slug: { startsWith: EVAL_PARTNER_SLUG_PREFIX } },
          select: { id: true },
        })
      ).map((p) => p.id);
      const customerIds = (
        await tx.customer.findMany({
          where: { phoneE164: { startsWith: EVAL_PHONE_PREFIX } },
          select: { id: true },
        })
      ).map((c) => c.id);

      await tx.partnerRedemption.deleteMany({
        where: {
          OR: [{ offer: { partnerId: { in: partnerIds } } }, { customerId: { in: customerIds } }],
        },
      });
      await tx.partnerCodePool.deleteMany({ where: { offer: { partnerId: { in: partnerIds } } } });
      await tx.partnerOffer.deleteMany({ where: { partnerId: { in: partnerIds } } });
      const deletedPartners = await tx.partner.deleteMany({ where: { id: { in: partnerIds } } });
      await cleanEvalCustomers(tx, customerIds);
      return { partners: deletedPartners.count, customers: customerIds.length };
    });

    process.stdout.write(
      `Cleaned evaluation data: ${String(summary.customers)} eval customers/orders/wallets + ${String(summary.partners)} eval partners removed.\n`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
