import { appendFileSync } from "node:fs";

/**
 * ناقل وهمي لخادم بوابة المشترك في اختبارات المتصفح: رسالة الدخول تُكتب في ملف بدل أن تُرسل، وأي طلب
 * `fetch` آخر خارج الجهاز يُرفض. يُحمَّل بـ`NODE_OPTIONS` على خادم الاختبار وحده (`portal-env.ts`).
 */
const { ONLINE_MAIL_URL, PORTAL_MAILBOX } = process.env;
const LOCAL = new Set(["127.0.0.1", "localhost", "[::1]"]);
const realFetch = globalThis.fetch;

globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (PORTAL_MAILBOX && url.href === ONLINE_MAIL_URL) {
    appendFileSync(PORTAL_MAILBOX, `${String(init?.body)}\n`);
    return Promise.resolve(new Response("{}"));
  }
  return LOCAL.has(url.hostname)
    ? realFetch(input, init)
    : Promise.reject(new Error(`portal e2e: outbound request blocked (${url.hostname})`));
};
