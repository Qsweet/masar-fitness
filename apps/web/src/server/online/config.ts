import { isPreviewDatabase } from "../../config/preview-db";
import "server-only";
import { getEnv } from "../env";

export const ONLINE_PATH = "/online";
export const DEMO_SLUG = "be-strong-preview";

export function onlinePreview(): boolean {
  if (process.env.ONLINE_PREVIEW !== "yes") return false;
  const env = getEnv();
  const db = new URL(env.DATABASE_URL);
  if (
    !isPreviewDatabase(db) ||
    env.PAYMENTS.mode !== "off" ||
    process.env.SITE_INDEXABLE === "true" ||
    process.env.ONLINE_SALES_ENABLED === "yes"
  ) {
    throw new Error("Invalid isolated online preview configuration");
  }
  return true;
}

export function onlineEnabled(): boolean {
  return onlinePreview() || process.env.ONLINE_ENABLED === "yes";
}

export function onlineSalesOpen(): boolean {
  return (
    onlinePreview() ||
    (onlineEnabled() &&
      process.env.ONLINE_SALES_ENABLED === "yes" &&
      getEnv().PAYMENTS.mode !== "off" &&
      mailConfig() !== null)
  );
}

export function mailConfig() {
  const { ONLINE_MAIL_URL: url, ONLINE_MAIL_TOKEN: token } = process.env;
  return url && token && URL.canParse(url) && new URL(url).protocol === "https:"
    ? { url, token }
    : null;
}
