/** مُحضِر وهمي للاختبارات: يسجّل الطلبات ويردّ بالتتابع، بلا أي شبكة. */
export interface RecordedCall {
  readonly url: string;
  readonly method: string | undefined;
  readonly headers: Record<string, string>;
  readonly body: unknown;
  readonly hasTimeout: boolean;
}

export type FakeReply = Response | Error;

const HTTP_OK = 200;

export function jsonReply(body: unknown, status = HTTP_OK): Response {
  return Response.json(body, { status });
}

export function fakeFetcher(...replies: FakeReply[]): {
  readonly fetcher: typeof fetch;
  readonly calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  const queue = [...replies];
  const fetcher: typeof fetch = (input, init) => {
    const rawBody = init?.body;
    calls.push({
      url: input instanceof Request ? input.url : input.toString(),
      method: init?.method,
      headers: { ...(init?.headers as Record<string, string> | undefined) },
      body: typeof rawBody === "string" ? (JSON.parse(rawBody) as unknown) : undefined,
      hasTimeout: init?.signal instanceof AbortSignal,
    });
    const reply = queue.shift();
    if (reply === undefined) {
      return Promise.reject(new Error("fakeFetcher: no reply queued for this call"));
    }
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
  };
  return { fetcher, calls };
}
