import { vi } from "vitest";

/** عُدّة اختبارات إشعارات التقسيط: سجل ملتقَط، ومُحضِر وهمي مكان `fetch` العام. لا شبكة إطلاقًا. */
export interface LogLine {
  readonly level: string;
  readonly event: string;
  readonly fields: Record<string, unknown>;
}

export function createLogSink() {
  const lines: LogLine[] = [];
  const at =
    (level: string) =>
    (event: string, fields: Record<string, unknown> = {}) => {
      lines.push({ level, event, fields });
    };
  return { lines, logger: { info: at("info"), warn: at("warn"), error: at("error") } };
}

export interface ProviderCall {
  readonly url: string;
  readonly method: string | undefined;
}

export const providerCalls: ProviderCall[] = [];

/** يضع مُحضِرًا وهميًّا مكان `fetch`: يرد بالتتابع (كائن ⇒ JSON 200، Response كما هو، Error ⇒ رفض). */
export function stubProvider(...replies: unknown[]): void {
  const queue = [...replies];
  const fake: typeof fetch = (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    providerCalls.push({ url, method: init?.method });
    const reply = queue.shift();
    if (reply === undefined) return Promise.reject(new Error("stubProvider: no reply queued"));
    if (reply instanceof Error) return Promise.reject(reply);
    return Promise.resolve(reply instanceof Response ? reply : Response.json(reply));
  };
  vi.stubGlobal("fetch", fake);
}

export function httpError(status: number): Response {
  return Response.json({}, { status });
}

export const BNPL_ORDER = {
  id: "order-uuid-1",
  clubId: "club-uuid-1",
  reference: "MSR-0001001",
  status: "pending_payment",
  totalMinor: 149_950,
  currency: "SAR",
  paidProvider: null,
  paidProviderPaymentId: null,
};

export const TABBY_PAYMENT = {
  id: "pay-1",
  status: "AUTHORIZED",
  amount: "1499.50",
  currency: "SAR",
  order: { reference_id: "MSR-0001001" },
  captures: [],
  refunds: [],
};

export const TABBY_CAPTURED = {
  ...TABBY_PAYMENT,
  status: "CLOSED",
  captures: [{ amount: "1499.50" }],
};
