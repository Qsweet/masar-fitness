/**
 * فحص قصير بعد التشغيل (deploy/update.sh): الموقع يجيب، والقاعدة متصلة، والإصدار هو المنتظر. قراءة فقط.
 * يُمرَّر من المضيف على stdin إلى node داخل الحاوية، فيعمل على صورة تراجع أقدم لا تحويه.
 * EXPECT_VERSION: الإصدار المنتظر؛ فارغ عند التراجع فلا يُقارن.
 */
const REQUEST_TIMEOUT_MS = 10_000;
const HTTP_CLIENT_ERROR = 400;
const base = `http://127.0.0.1:${process.env.PORT ?? "3000"}`;
const expected = process.env.EXPECT_VERSION ?? "";

const get = (path) =>
  fetch(`${base}${path}`, { redirect: "manual", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

async function smoke() {
  const health = await get("/api/health");
  const state = await health.json();
  if (!health.ok || state.status !== "ok" || state.db !== "up") {
    return `health is ${health.status} status=${state.status} db=${state.db}`;
  }
  if (expected !== "" && state.version !== expected) {
    return `running version is ${state.version}, expected ${expected}`;
  }
  const home = await get("/");
  return home.status < HTTP_CLIENT_ERROR ? "" : `home page answered ${home.status}`;
}

const problem = await smoke().catch((error) => error.message);
if (problem === "") {
  process.stdout.write("smoke ok\n");
} else {
  process.stderr.write(`smoke FAILED: ${problem}\n`);
  process.exitCode = 1;
}
