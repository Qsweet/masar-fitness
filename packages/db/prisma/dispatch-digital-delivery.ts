/**
 * عامل تسليم طابور `digital_delivery` (AZM-04):
 * - يقرأ المهام المعلّقة (`nadaro`, `daftra`, `activation`) بقفل `FOR UPDATE SKIP LOCKED`.
 * - ينقل الصفوف التي لها موصّل مضبوط في البيئة إلى `sending`، يرسل طلبًا آمنًا بـ `Idempotency-Key`،
 *   ويحدّث الحالة إلى `received` مع `external_ref` عند النجاح، أو `review` عند الفشل.
 * - الصفوف التي لم يُضبط موصّلها بعد تبقى `pending` دون فقدان.
 */
import { createDb } from "../src/client";

const BATCH_LIMIT = 20;
const DISPATCH_TIMEOUT_MS = 10_000;

interface PendingDeliveryRow {
  readonly order_id: string;
  readonly target: string;
}

interface ConnectorConfig {
  readonly url: string;
  readonly token: string;
}

function connectorFor(target: string): ConnectorConfig | null {
  const map: Record<string, readonly [string, string]> = {
    activation: ["ONLINE_MAIL_URL", "ONLINE_MAIL_TOKEN"],
    nadaro: ["NADARO_WEBHOOK_URL", "NADARO_WEBHOOK_TOKEN"],
    daftra: ["DAFTRA_WEBHOOK_URL", "DAFTRA_WEBHOOK_TOKEN"],
  };
  const pair = map[target];
  if (!pair) return null;
  const url = process.env[pair[0]]?.trim() ?? "";
  const token = process.env[pair[1]]?.trim() ?? "";
  return url !== "" && token !== "" ? { url, token } : null;
}

async function sendToConnector(
  row: PendingDeliveryRow,
  connector: ConnectorConfig,
): Promise<{ readonly ok: boolean; readonly externalRef: string | null }> {
  const idempotencyKey = `digital_delivery:${row.order_id}:${row.target}`;
  const response = await fetch(connector.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${connector.token}`,
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ orderId: row.order_id, target: row.target }),
    signal: AbortSignal.timeout(DISPATCH_TIMEOUT_MS),
  });
  return { ok: response.ok, externalRef: response.ok ? idempotencyKey : null };
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (url === undefined || url === "") {
    throw new Error("DATABASE_URL is required.");
  }
  const db = createDb(url);
  try {
    const claimed = await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<PendingDeliveryRow[]>`
        SELECT order_id, target
        FROM digital_delivery
        WHERE state = 'pending' AND external_ref IS NULL
        ORDER BY updated_at ASC
        LIMIT ${BATCH_LIMIT}
        FOR UPDATE SKIP LOCKED`;
      const ready = rows.filter((row) => connectorFor(row.target) !== null);
      for (const row of ready) {
        await tx.$executeRaw`
          UPDATE digital_delivery SET state = 'sending', updated_at = NOW()
          WHERE order_id = ${row.order_id}::uuid AND target = ${row.target}`;
      }
      return { total: rows.length, ready };
    });

    let delivered = 0;
    let failed = 0;
    for (const row of claimed.ready) {
      const connector = connectorFor(row.target);
      if (!connector) continue;
      try {
        const result = await sendToConnector(row, connector);
        const nextState = result.ok ? "received" : "review";
        await db.$executeRaw`
          UPDATE digital_delivery
          SET state = ${nextState}, external_ref = ${result.externalRef}, updated_at = NOW()
          WHERE order_id = ${row.order_id}::uuid AND target = ${row.target}`;
        if (result.ok) delivered += 1;
        else failed += 1;
      } catch {
        await db.$executeRaw`
          UPDATE digital_delivery SET state = 'review', updated_at = NOW()
          WHERE order_id = ${row.order_id}::uuid AND target = ${row.target}`;
        failed += 1;
      }
    }

    process.stdout.write(
      `Digital delivery dispatch: pending=${String(claimed.total)} attempted=${String(claimed.ready.length)} delivered=${String(delivered)} review=${String(failed)}\n`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
