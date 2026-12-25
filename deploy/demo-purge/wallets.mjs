/**
 * المحافظ: إثبات أن تمويل المحفظة تجريبي، ثم تصفير رصيدها بقيد عكسي. الدفتر إلحاق فقط: لا يُحذف منه قيد
 * ولا يُعلَّق له حارس. التصفير يتبع قواعد الدفتر كما في packages/db/src/wallet/ledger.ts (قفل الصف، الرصيد
 * ثم قيد يحمل الرصيد الجديد، مفتاح تكرار فريد)، ونوعه `admin_adjustment`: النوع الوحيد الذي يقبل قيد
 * القاعدة `wallet_ledger_entry_sign` أن يكون سالبًا. لا دالة في طبقة القاعدة لتسوية سالبة
 * (`creditWalletLedger` يرفض السالب)، فالقيد هنا SQL مباشر بالقواعد نفسها.
 *
 * التمويل تجريبي بالدليل إذا كان كل قيد دائن شحنة معاينة كما يكتبها `settlePreviewTopup`
 * (apps/web/src/server/wallet/actions.ts): `topup_settled` يشير إلى صف `wallet_topups` مزوّده `preview`،
 * مسوّى، بالمبلغ نفسه، وبلا معرّف دفعة ولا جلسة عند مزوّد. `wallet_topups` بلا عمود test/live: أي مزوّد آخر
 * لا يثبت. رصيد أضافه موظف أو استرداد إلى المحفظة يمنع التنظيف كله.
 */
import { rows } from "./lib.mjs";

export const WALLET_PROVIDER = "masar_wallet";
const PREVIEW_PROVIDER = "preview";
const ZERO_REFERENCE = "demo_purge";
const ZERO_NOTE = "تصفير رصيد تجريبي قبل استقبال الطلبات الحقيقية";
const AUDIT_ENTITY = "wallet_account";
const AUDIT_ACTION = "wallet.demo_balance_zeroed";

/** قيد دائن تثبته شحنة معاينة. `e` قيد الدفتر. */
const PREVIEW_CREDIT = `e.entry_kind = 'topup_settled' AND e.reference_type = 'wallet_topup'
  AND EXISTS (SELECT 1 FROM wallet_topups t
    WHERE t.id::text = e.reference_id AND t.wallet_id = e.wallet_id
      AND t.provider = '${PREVIEW_PROVIDER}' AND t.status = 'settled'
      AND t.amount_minor = e.amount_minor AND t.bonus_minor = e.bonus_amount_minor
      AND t.provider_payment_id IS NULL AND t.provider_session_id IS NULL)`;
/**
 * الخصم إنفاق لا تمويل، فلا يُثبت ولا ينفي. والتنظيف يحذف الطلبات كلها أو لا شيء، فكل خصم إما لطلب
 * سيُحذف أو لطلب حذفه تشغيل سابق.
 */
const ORDER_DEBIT = `e.entry_kind = 'order_debit'`;
const OWN_ZEROING = `e.entry_kind = 'admin_adjustment' AND e.reference_type = '${ZERO_REFERENCE}'`;

/** محفظة فيها قيد لا يثبته شيء مما سبق، أو شحنة عند مزوّد حقيقي معلّقة أو مسوّاة. `w` المحفظة. */
export const WALLET_UNPROVEN = `(
  EXISTS (SELECT 1 FROM wallet_ledger_entries e WHERE e.wallet_id = w.id
    AND NOT ((${PREVIEW_CREDIT}) OR (${ORDER_DEBIT}) OR (${OWN_ZEROING})))
  OR EXISTS (SELECT 1 FROM wallet_topups t WHERE t.wallet_id = w.id
    AND t.provider <> '${PREVIEW_PROVIDER}' AND t.status IN ('pending', 'settled')))`;

const WALLET_FACTS = `
  SELECT w.id::text AS id, w.customer_id::text AS customer_id, w.club_id::text AS club_id,
    c.phone_e164, w.balance_minor, w.bonus_balance_minor,
    ${WALLET_UNPROVEN} AS unproven,
    (SELECT count(*)::int FROM wallet_ledger_entries e WHERE e.wallet_id = w.id) AS entries,
    (SELECT count(*)::int FROM wallet_ledger_entries e
       WHERE e.wallet_id = w.id AND (${PREVIEW_CREDIT})) AS preview_topups,
    (SELECT count(*)::int FROM wallet_ledger_entries e
       WHERE e.wallet_id = w.id AND e.entry_kind = 'order_debit') AS order_debits
  FROM wallet_accounts w JOIN customers c ON c.id = w.customer_id
  ORDER BY w.created_at, w.id`;

function funding(wallet) {
  if (wallet.unproven) return "REAL?: funding not provable as preview";
  if (wallet.balance_minor + wallet.bonus_balance_minor > 0) return "preview-funded: to be zeroed";
  return wallet.entries === 0 ? "never funded" : "preview-funded: balance already 0";
}

export async function readWallets(client) {
  const found = await rows(client, WALLET_FACTS);
  return found.map((wallet) => ({
    ...wallet,
    total_minor: wallet.balance_minor + wallet.bonus_balance_minor,
    funding: funding(wallet),
  }));
}

export const blockingWallets = (wallets) => wallets.filter((wallet) => wallet.unproven);
export const walletsToZero = (wallets) =>
  wallets.filter((wallet) => !wallet.unproven && wallet.total_minor > 0);

/** ما يكتبه المشغّل في `--expect-wallet-zeroing`: عدد المحافظ ومجموع ما يُصفَّر بالهللة. */
export function zeroingPlan(wallets) {
  const doomed = walletsToZero(wallets);
  return {
    count: doomed.length,
    total: doomed.reduce((sum, wallet) => sum + wallet.total_minor, 0),
  };
}

/**
 * تصفير محفظة واحدة: الرصيد أولًا ثم القيد (محفّز `wallet_ledger_matches_account` يطابق القيد بالرصيد
 * الحالي، و`wallet_balance_requires_entry` المؤجَّل يطلب قيدًا يحمل الرصيد)، ثم سطر تدقيق بالمبلغ وحده.
 */
async function zeroWallet(client, wallet, cutoff) {
  const locked = await rows(
    client,
    `SELECT balance_minor, bonus_balance_minor FROM wallet_accounts WHERE id = $1::uuid FOR UPDATE`,
    [wallet.id],
  );
  const [now] = locked;
  if (
    now?.balance_minor !== wallet.balance_minor ||
    now.bonus_balance_minor !== wallet.bonus_balance_minor
  ) {
    throw new Error("a wallet balance changed after it was read");
  }
  await client.query(
    `UPDATE wallet_accounts SET balance_minor = 0, bonus_balance_minor = 0, updated_at = now()
     WHERE id = $1::uuid`,
    [wallet.id],
  );
  await client.query(
    `INSERT INTO wallet_ledger_entries (id, wallet_id, entry_kind, amount_minor, bonus_amount_minor,
       balance_after_minor, bonus_balance_after_minor, idempotency_key, reference_type, note, created_at)
     VALUES (gen_random_uuid(), $1::uuid, 'admin_adjustment', $2, $3, 0, 0, $4, $5, $6, now())`,
    [
      wallet.id,
      -wallet.balance_minor,
      -wallet.bonus_balance_minor,
      `demo-purge-zero:${wallet.id}:${cutoff.toISOString()}`,
      ZERO_REFERENCE,
      ZERO_NOTE,
    ],
  );
  await client.query(
    `INSERT INTO audit_logs
       (id, club_id, entity_type, entity_id, action, from_state, to_state, actor, data, created_at)
     VALUES (gen_random_uuid(), $1::uuid, $2, $3::uuid, $4, NULL, NULL, 'system', $5::jsonb, now())`,
    [
      wallet.club_id,
      AUDIT_ENTITY,
      wallet.customer_id,
      AUDIT_ACTION,
      JSON.stringify({
        amountMinor: -wallet.balance_minor,
        bonusAmountMinor: -wallet.bonus_balance_minor,
        source: "deploy/demo-purge",
      }),
    ],
  );
}

/** يصفّر كل محفظة تمويلها تجريبي ورصيدها موجب، ويعيد العدد والمجموع كما نُفِّذا. */
export async function zeroWallets(client, wallets, cutoff) {
  const doomed = walletsToZero(wallets);
  for (const wallet of doomed) await zeroWallet(client, wallet, cutoff);
  return zeroingPlan(wallets);
}

/** بعد التصفير: لا رصيد موجب في محفظة تمويلها تجريبي. */
export async function assertNoDemoBalance(client) {
  const left = walletsToZero(await readWallets(client));
  if (left.length > 0)
    throw new Error(`${String(left.length)} demo wallet(s) still hold a balance`);
}
