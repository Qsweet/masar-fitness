import type { signInLimitsAr } from "./sign-in-ar";
import type { Widen } from "./widen";

export const signInLimitsEn: Widen<typeof signInLimitsAr> = {
  short: "Too many attempts. Wait an hour, then try again.",
  daily:
    "You have reached the daily sign-in limit. Wait up to 24 hours, or contact the club reception to unlock it.",
  unavailable:
    "This service is not available right now. Try again later, or contact the club reception.",
};
