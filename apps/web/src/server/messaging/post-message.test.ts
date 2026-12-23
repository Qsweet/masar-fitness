import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { outcomeStatus, postMessage } from "./post-message";

/** التصنيف على اتصال حقيقي بخادم محلي: رموز `fetch` من Node نفسه لا من محاكاة. */
const SHORT_TIMEOUT_MS = 200;
let server: Server | null = null;

async function listen(handler: RequestListener): Promise<string> {
  const started = createServer(handler);
  server = started;
  await new Promise<void>((resolve) => started.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${String((started.address() as AddressInfo).port)}/send`;
}

async function stop(): Promise<void> {
  const running = server;
  server = null;
  if (running === null) return;
  running.closeAllConnections();
  await new Promise((resolve) => running.close(resolve));
}

const post = (url: string, redirect?: "error") =>
  postMessage({
    url,
    headers: { "Content-Type": "application/json" },
    body: "{}",
    timeoutMs: SHORT_TIMEOUT_MS,
    ...(redirect === undefined ? {} : { redirect }),
  });

afterEach(stop);

describe("postMessage", () => {
  it.each([
    [202, "accepted"],
    [400, "rejected"],
    [503, "rejected"],
  ])("رد %i: %s", async (status, kind) => {
    const url = await listen((_request, response) => response.writeHead(status).end());
    const outcome = await post(url);
    expect(outcome).toEqual({ kind, status });
    expect(outcomeStatus(outcome)).toBe(status);
  });

  it("منفذ مغلق: لم يخرج شيء", async () => {
    const url = await listen(() => undefined);
    await stop();
    expect(await post(url)).toEqual({ kind: "not_sent", reason: "ECONNREFUSED" });
  });

  it("البوابة استلمت ولم ترد قبل المهلة: غامض", async () => {
    let received = 0;
    const url = await listen(() => {
      received += 1;
    });
    const outcome = await post(url);
    expect(outcome).toEqual({ kind: "ambiguous", reason: "timeout" });
    expect(outcomeStatus(outcome)).toBeNull();
    expect(received).toBe(1);
  });

  it("انقطع الاتصال بعد الاستلام: غامض", async () => {
    const url = await listen((request) => request.socket.destroy());
    expect(await post(url)).toEqual({ kind: "ambiguous", reason: "connection_lost" });
  });

  it("تحويل حيث يُمنع: لا يُحسب قبولًا", async () => {
    const url = await listen((_request, response) =>
      response.writeHead(302, { Location: "/other" }).end(),
    );
    expect((await post(url, "error")).kind).toBe("ambiguous");
  });
});
