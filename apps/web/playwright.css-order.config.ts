import { defineConfig } from "@playwright/test";
import { ADMIN_ENV } from "./e2e/admin-env";
import { FAKE_PAYMENTS_ENV } from "./e2e/payments-env";

/** خادم واحد بكل الأبواب مفتوحة، فيرى الحارس أكبر قدر من الواجهة (docs/CSS_ORDER.md). */
const PORT = Number(process.env.CSS_ORDER_PORT ?? "3100");
const URL = `http://127.0.0.1:${String(PORT)}`;

export default defineConfig({
  testDir: "./css-order",
  reporter: "list",
  use: { baseURL: URL, viewport: { width: 1440, height: 900 } },
  webServer: {
    command: `pnpm exec next start --port ${String(PORT)} --hostname 127.0.0.1`,
    url: `${URL}/api/health`,
    env: {
      SITE_URL: URL,
      TRACKING_TRANSPORT: "fake",
      CHECKOUT_ENABLED: "true",
      ONLINE_ENABLED: "yes",
      ONLINE_DATA_KEY: "a".repeat(64),
      ...ADMIN_ENV,
      ...FAKE_PAYMENTS_ENV,
    },
  },
});
