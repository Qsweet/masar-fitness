import "server-only";
import {
  ONLINE_PURCHASE_COOKIES,
  ONLINE_SESSION_COOKIES,
  ONLINE_TRIAL_COOKIES,
} from "@/config/brand-hosts";
import { getEnv } from "../env";

const SESSION_HOURS = 720;
const SECONDS_PER_HOUR = 3600;
const MS_PER_SECOND = 1000;
export const SESSION_SECONDS = SESSION_HOURS * SECONDS_PER_HOUR;
export const SESSION_MS = SESSION_SECONDS * MS_PER_SECOND;

function isSecureOrigin(): boolean {
  return getEnv().SITE_URL.startsWith("https:");
}

export function sessionCookieName(): string {
  return isSecureOrigin() ? ONLINE_SESSION_COOKIES.secure : ONLINE_SESSION_COOKIES.local;
}

export function purchaseCookieName(): string {
  return isSecureOrigin() ? ONLINE_PURCHASE_COOKIES.secure : ONLINE_PURCHASE_COOKIES.local;
}

export function trialCookieName(): string {
  return isSecureOrigin() ? ONLINE_TRIAL_COOKIES.secure : ONLINE_TRIAL_COOKIES.local;
}

export function cookieOptions(seconds: number) {
  return {
    httpOnly: true,
    secure: isSecureOrigin(),
    sameSite: "lax" as const,
    path: "/",
    maxAge: seconds,
  };
}
