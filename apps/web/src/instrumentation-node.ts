import { buildLogLine } from "./server/log-entry";
import { signInKeyMissing } from "./server/preview-signals";
import { InvalidEnvError, parseEnv } from "./server/env/parse-env";

const EXIT_INVALID_CONFIG = 1;

/**
 * إعداد خاطئ أو ناقص ينهي العملية فورًا برمز خطأ، ليراه مدير العمليات ويفشل النشر،
 * بدل خادم حي لا يخدم أو عطل يظهر عند أول عميل.
 */
export function assertEnvAtBoot(): void {
  try {
    if (signInKeyMissing(parseEnv(process.env))) {
      const fields = { variable: "ADMIN_SECRET_KEY", effect: "all sign-in is refused" };
      const line = buildLogLine("error", "auth.signing_key_missing", fields, new Date());
      process.stderr.write(`${line}\n`);
    }
  } catch (error) {
    if (!(error instanceof InvalidEnvError)) {
      throw error;
    }
    process.stderr.write(`${error.message}\n`);
    process.exit(EXIT_INVALID_CONFIG);
  }
}
