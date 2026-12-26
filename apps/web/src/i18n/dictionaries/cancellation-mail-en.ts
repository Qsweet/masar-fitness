import type { cancellationMailAr } from "./cancellation-mail-ar";
import type { Widen } from "./widen";

/** English cancellation email. Follows the Arabic reference shape. */
export const cancellationMailEn: Widen<typeof cancellationMailAr> = {
  sender: "Masar Al-Abtal",
  subject: "Your Masar Al-Abtal appointment was cancelled",
  greeting: "Hi {name},",
  session:
    "We're sorry: your “{package}” appointment on {day} at {time} Riyadh time was cancelled.",
  privateSession: "We're sorry: your appointment on {day} at {time} Riyadh time was cancelled.",
  returned: "The session is back in your package and was not counted.",
  extended: "We also extended your package until {date} Riyadh time.",
  button: "Choose another slot",
  reference: "Order number: {reference}",
};
