import { describe, expect, it } from "vitest";
import {
  indexNowPayload,
  submitToIndexNow,
  type IndexNowConfig,
  type IndexNowPayload,
} from "./submit";

const ORIGIN = "https://example.com";
const KEY = "0123456789abcdef0123456789abcdef";
const OPEN: IndexNowConfig = { indexable: true, key: KEY, origin: ORIGIN };
const URLS = [`${ORIGIN}/`, `${ORIGIN}/memberships`];

/** ناقل وهمي: يسجّل كل حمولة ويرد بالرمز المطلوب، أو يرمي كعطل شبكة. */
function fakeTransport(reply: number | Error = 200) {
  const sent: IndexNowPayload[] = [];
  const transport = (payload: IndexNowPayload): Promise<number> => {
    sent.push(payload);
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
  };
  return { sent, transport };
}

function fakeLog() {
  const events: string[] = [];
  return {
    events,
    log: {
      info: (event: string) => {
        events.push(event);
      },
      warn: (event: string) => {
        events.push(event);
      },
    },
  };
}

describe("submitToIndexNow: بلا أثر حين لا يجوز الإشعار", () => {
  it("الفهرسة مغلقة: لا يُستدعى الناقل ولو ضُبط المفتاح", async () => {
    const { sent, transport } = fakeTransport();
    const result = await submitToIndexNow({ ...OPEN, indexable: false }, URLS, transport, {
      ...fakeLog().log,
    });
    expect(result).toEqual({ status: "skipped", reason: "not_indexable" });
    expect(sent).toEqual([]);
  });

  it("المفتاح غائب: لا يُستدعى الناقل", async () => {
    const { sent, transport } = fakeTransport();
    const result = await submitToIndexNow({ ...OPEN, key: null }, URLS, transport, fakeLog().log);
    expect(result).toEqual({ status: "skipped", reason: "no_key" });
    expect(sent).toEqual([]);
  });

  it("لا روابط من الموقع: لا طلب", async () => {
    const { sent, transport } = fakeTransport();
    const result = await submitToIndexNow(OPEN, ["https://other.example/"], transport, {
      ...fakeLog().log,
    });
    expect(result).toEqual({ status: "skipped", reason: "no_urls" });
    expect(sent).toEqual([]);
  });
});

describe("submitToIndexNow: الإرسال", () => {
  it("حمولة واحدة بشكل البروتوكول: host وkey وkeyLocation في الجذر وurlList", async () => {
    const { sent, transport } = fakeTransport(200);
    const { events, log } = fakeLog();
    const result = await submitToIndexNow(OPEN, URLS, transport, log);
    expect(result).toEqual({ status: "sent", count: 2, httpStatus: 200 });
    expect(sent).toEqual([
      { host: "example.com", key: KEY, keyLocation: `${ORIGIN}/${KEY}.txt`, urlList: URLS },
    ]);
    expect(events).toEqual(["indexnow.sent"]);
  });

  it("202 قبول أيضًا (أول طلب قبل التحقق من المفتاح)", async () => {
    const { transport } = fakeTransport(202);
    expect((await submitToIndexNow(OPEN, URLS, transport, fakeLog().log)).status).toBe("sent");
  });

  it("رفض (400 و403 و422 و429) يُسجَّل ولا يرمي", async () => {
    for (const status of [400, 403, 422, 429, 500]) {
      const { transport } = fakeTransport(status);
      const { events, log } = fakeLog();
      expect(await submitToIndexNow(OPEN, URLS, transport, log)).toEqual({
        status: "failed",
        count: 2,
        httpStatus: status,
      });
      expect(events).toEqual(["indexnow.rejected"]);
    }
  });

  it("عطل الشبكة يُسجَّل ولا يرمي", async () => {
    const { transport } = fakeTransport(new Error("network down"));
    const { events, log } = fakeLog();
    expect(await submitToIndexNow(OPEN, URLS, transport, log)).toEqual({
      status: "failed",
      count: 2,
      httpStatus: null,
    });
    expect(events).toEqual(["indexnow.unreachable"]);
  });
});

describe("indexNowPayload", () => {
  it("روابط الموقع نفسه فقط، بلا تكرار، والمضيف بمنفذه", () => {
    const payload = indexNowPayload("https://example.com:8443", KEY, [
      "https://example.com:8443/a",
      "https://example.com:8443/a",
      "https://example.com.evil.test/a",
      "https://example.com/a",
    ]);
    expect(payload.host).toBe("example.com:8443");
    expect(payload.urlList).toEqual(["https://example.com:8443/a"]);
  });

  it("لا تتجاوز 10,000 رابط في الطلب", () => {
    const many = Array.from({ length: 10_050 }, (_, index) => `${ORIGIN}/p/${String(index)}`);
    expect(indexNowPayload(ORIGIN, KEY, many).urlList).toHaveLength(10_000);
  });
});
